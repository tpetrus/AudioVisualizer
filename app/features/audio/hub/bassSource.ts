import { bassReadTime, TimeRing, type TimingSettings } from '~/features/audio/timingModel';
import type { RhythmTracker } from '~/features/rhythm/rhythmTracker';
import { audioHub } from './audioHub';
import { hubLowEnd } from './bassBump';
import {
    BASS_READERS,
    createBassFrame,
    type BassFrame,
    type BassReaderId,
    type BassSourceKind,
    type BassSourceReader,
} from './bassTypes';
import { audioHubLayers } from './layers/layerReader';
import type { AudioHubLayersReader } from './layers/types';
import type { AudioHubReader } from './types';

// Contract C5 over the legacy signals only (slice S1): the hub's kick onsets, the layers' kick and bassline, the hub's
// bass presence (S5; it was the layers' low until then), the hub's sub and kick bands and the gate-input bass. No reader uses it yet; it exists so readers can move to one seam
// before any new analysis is built behind it.

// The part of the rhythm tracker BassSource needs.
export type BassTracker = Pick<RhythmTracker, 'audioNow' | 'fillTiming' | 'getSource'>;

// What the hook needs from the source: one stable view per reader, and the hold that binds it to the tracker.
export interface BassSourceProvider {
    reader(id: BassReaderId): BassSourceReader;
    // Binds the tracker for as long as at least one consumer holds it; returns the release. Calls nest.
    acquire(tracker?: BassTracker): () => void;
}

// 0.2 s of sync offset at up to 240 fps is 48 pairs; the rest is slack for a slow frame and a display delay.
export const BASS_GATE_RING_CAPACITY = 128;

// The backing 'tracker' asks for exists from S8; until then a request for it is served by the legacy backing.
const TRACKER_AVAILABLE = false;

// A selection of the DEV switch: one kind for every reader, or a kind per reader.
export type BassSourceSelection = BassSourceKind | Readonly<Partial<Record<BassReaderId, BassSourceKind>>>;

const isKind = (value: string): value is BassSourceKind => value === 'legacy' || value === 'tracker';
const isReader = (value: string): value is BassReaderId => (BASS_READERS as readonly string[]).includes(value);

// `legacy` or `tracker` for every reader, or a comma list of `<reader>:<kind>` pairs. Anything not understood is left
// out, so a typo in a DEV switch never breaks the page.
export function parseBassSelection(text: string | null | undefined): BassSourceSelection | undefined {
    const value = text?.trim();
    if (!value) {
        return undefined;
    }
    if (isKind(value)) {
        return value;
    }
    const picked: Partial<Record<BassReaderId, BassSourceKind>> = {};
    let any = false;
    for (const pair of value.split(',')) {
        const [reader, kind] = pair.split(':').map((part) => part.trim());
        if (reader && kind && isReader(reader) && isKind(kind)) {
            picked[reader] = kind;
            any = true;
        }
    }
    return any ? picked : undefined;
}

// The kind asked for `id` by the selection, 'legacy' when it says nothing.
export function requestedKind(selection: BassSourceSelection | undefined, id: BassReaderId): BassSourceKind {
    if (selection === undefined) {
        return 'legacy';
    }
    return typeof selection === 'string' ? selection : (selection[id] ?? 'legacy');
}

// The DEV switch (D16): the `bass` query parameter, else the local-storage key. The key strings live only inside the
// DEV branch, so the production build drops them with it (an e2e check reads the built files).
export function readDevBassSelection(): BassSourceSelection | undefined {
    if (import.meta.env.DEV) {
        try {
            const fromQuery = new URLSearchParams(window.location.search).get('bass');
            return parseBassSelection(fromQuery ?? window.localStorage.getItem('av.dev.bassSource'));
        } catch {
            // Storage can be blocked; the switch is a convenience, not a requirement.
            return undefined;
        }
    }
    return undefined;
}

// The BassFrame a reader sees with no source.
function setRest(frame: BassFrame): void {
    frame.kickOnset = 0;
    frame.kickStrength = 0;
    frame.bassEnv = 0;
    frame.presence = 0;
    frame.lowEnd = 0;
    frame.gateInput = 0;
}

function copyFrame(from: BassFrame, to: BassFrame): void {
    to.kickOnset = from.kickOnset;
    to.kickStrength = from.kickStrength;
    to.bassEnv = from.bassEnv;
    to.presence = from.presence;
    to.lowEnd = from.lowEnd;
    to.gateInput = from.gateInput;
}

class BassSourceView implements BassSourceReader {
    public constructor(
        private readonly source: BassSource,
        public readonly activeKind: BassSourceKind,
    ) {}

    public read(target: BassFrame, audioNow?: number): void {
        this.source.fill(target, audioNow);
    }
}

// The one shared bass source. It computes the legacy frame once per render time and hands copies to its readers, so
// any number of readers may read each frame and all see the same values.
export class BassSource implements BassSourceProvider {
    private readonly frame = createBassFrame();
    private readonly timing: TimingSettings = { displayDelayMs: 0, userSyncOffsetMs: 0 };
    private readonly gateRing = new TimeRing(BASS_GATE_RING_CAPACITY);
    private readonly views = new Map<BassReaderId, BassSourceView>();

    private tracker: BassTracker | undefined;
    private held = 0;
    private boundSource: AnalyserNode | undefined;
    // The audio time and render time the held frame was computed at; NaN before the first and after a reset.
    private frameAudioNow = Number.NaN;
    private frameRenderTime = Number.NaN;
    // The hub's kick count at the previous distinct render time; undefined until one has been seen, so the first read
    // after a reset reports no onset for the kicks that came before it.
    private lastKickCount: number | undefined;

    public constructor(
        private readonly hub: AudioHubReader = audioHub,
        private readonly layerReader: AudioHubLayersReader = audioHubLayers,
        private readonly selection: BassSourceSelection | undefined = readDevBassSelection(),
    ) {}

    public reader(id: BassReaderId): BassSourceReader {
        let view = this.views.get(id);
        if (!view) {
            const wanted = requestedKind(this.selection, id);
            view = new BassSourceView(this, wanted === 'tracker' && !TRACKER_AVAILABLE ? 'legacy' : wanted);
            this.views.set(id, view);
        }
        return view;
    }

    public acquire(tracker?: BassTracker): () => void {
        this.held++;
        // The first tracker to acquire wins while it is held; the app has one tracker.
        this.tracker ??= tracker;
        this.reset();
        let released = false;
        return () => {
            if (released) return;
            released = true;
            this.held--;
            if (this.held === 0) {
                this.tracker = undefined;
                this.reset();
            }
        };
    }

    // Fills `target` with the frame at the render time of `audioNow`, or of the tracker's clock without it.
    public fill(target: BassFrame, audioNow?: number): void {
        const tracker = this.tracker;
        const now = audioNow ?? tracker?.audioNow();
        if (!tracker || now === undefined) {
            this.reset();
            setRest(target);
            return;
        }
        const source = tracker.getSource();
        if (source !== this.boundSource) {
            this.reset();
            this.boundSource = source;
        }
        if (!source) {
            setRest(target);
            return;
        }
        tracker.fillTiming(this.timing);
        // Every field below is read at this one time.
        const time = bassReadTime(now, this.timing);
        if (now !== this.frameAudioNow || time !== this.frameRenderTime) {
            this.compute(now, time);
        }
        copyFrame(this.frame, target);
    }

    // Forgets the old source: nothing recorded on its clock may leak into the next one.
    private reset(): void {
        this.gateRing.clear();
        this.frameAudioNow = Number.NaN;
        this.frameRenderTime = Number.NaN;
        this.lastKickCount = undefined;
        this.boundSource = undefined;
        setRest(this.frame);
    }

    private compute(audioNow: number, time: number): void {
        // The layers update the hub at the render time first, so the snapshot, the layers and the onset counts all
        // describe `time`.
        this.layerReader.update(time);
        const snapshot = this.hub.snapshot;
        const layers = this.layerReader.layers;
        const frame = this.frame;

        const count = snapshot.onsets.kick.count;
        frame.kickOnset = this.lastKickCount !== undefined && count > this.lastKickCount ? 1 : 0;
        this.lastKickCount = count;

        frame.kickStrength = layers.kick;
        frame.bassEnv = layers.bassline;
        frame.presence = snapshot.bassPresence;
        frame.lowEnd = hubLowEnd(snapshot.bands);

        // The hub read the pulse just now, as new as the audio: record it under the audio clock, then read it back at
        // the render time like the hub reads its frames.
        this.gateRing.push(audioNow, snapshot.gateBass.pulse);
        frame.gateInput = this.gateRing.readAt(time);

        this.frameAudioNow = audioNow;
        this.frameRenderTime = time;
    }
}

export const bassSource = new BassSource();
