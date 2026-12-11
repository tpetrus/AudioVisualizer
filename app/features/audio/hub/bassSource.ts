import { registerTelemetryProbe } from '~/features/audio/devTelemetry';
import { bassReadTime, TimeRing, type TimingSettings } from '~/features/audio/timingModel';
import type { RhythmTracker } from '~/features/rhythm/rhythmTracker';
import { audioHub } from './audioHub';
import { hubLowEnd } from './bassBump';
import { createBassFrame, type BassFrame, type BassReaderId, type BassSourceReader } from './bassTypes';
import { audioHubLayers } from './layers/layerReader';
import type { AudioHubLayersReader } from './layers/types';
import type { AudioHubReader } from './types';

// Contract C5: the one seam for bass readers. The kick, its strength and the bass level come from the BassTracker the
// worklet runs (S8, the default since S9; the legacy kick and bassline backing was retired in S10); presence, low end and
// the gate input from the hub's own signals (its bass presence, its sub and kick bands and the gate-input bass).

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

// One reader's view. The kick onset is per view: each keeps the tracker's cumulative kick count it last saw, so a reader
// that skips frames or reads at its own time still sees one onset per kick.
class BassSourceView implements BassSourceReader {
    private epoch = -1;
    private seq = -1;
    private lastCount: number | undefined;
    private onset = 0;

    public constructor(private readonly source: BassSource) {}

    public read(target: BassFrame, audioNow?: number): void {
        const source = this.source;
        if (!source.fill(target, audioNow)) {
            // At rest: the next read starts a new run.
            this.epoch = -1;
            target.kickOnset = 0;
            return;
        }
        if (this.epoch !== source.epoch) {
            this.epoch = source.epoch;
            this.lastCount = undefined;
            this.seq = -1;
        }
        if (this.seq !== source.frameSeq) {
            const count = source.kickCount;
            this.onset = this.lastCount !== undefined && count > this.lastCount ? 1 : 0;
            // The count the view keeps never goes down: when the render time steps back over a kick (a larger sync offset)
            // the revealed count drops, and taking it would report that kick again once the time moves on.
            if (this.lastCount === undefined || count > this.lastCount) this.lastCount = count;
            this.seq = source.frameSeq;
        }
        target.kickOnset = this.onset;
    }
}

// The one shared bass source. It computes the frame once per render time and hands copies to its readers, so
// any number of readers may read each frame and all see the same values.
export class BassSource implements BassSourceProvider {
    private readonly frame = createBassFrame();
    private readonly timing: TimingSettings = { displayDelayMs: 0, userSyncOffsetMs: 0 };
    private readonly gateRing = new TimeRing(BASS_GATE_RING_CAPACITY);
    private readonly views = new Map<BassReaderId, BassSourceView>();

    private tracker: BassTracker | undefined;
    private held = 0;
    private unregisterProbe: (() => void) | undefined;
    private boundSource: AnalyserNode | undefined;
    // The audio time and render time the held frame was computed at; NaN before the first and after a reset.
    private frameAudioNow = Number.NaN;
    private frameRenderTime = Number.NaN;
    // What the views compare: which computed frame this is, which run since a reset, and the BassTracker's cumulative kick
    // count then (the hub's `trackerBass`). A view's first read after a reset reports no onset for the kicks before it.
    public frameSeq = 0;
    public epoch = 0;
    public kickCount = 0;

    public constructor(
        private readonly hub: AudioHubReader = audioHub,
        private readonly layerReader: AudioHubLayersReader = audioHubLayers,
    ) {}

    // DEV scope contract C4 (docs/plans/dev-hub-scope): how many consumers hold the source now, and the frame it last
    // computed for its readers (kickOnset is per view, so 0 here). Read only, nothing is computed: the scope reads a held
    // source this way so it never moves the hub to a time of its own.
    public get holders(): number {
        return this.held;
    }

    public get current(): Readonly<BassFrame> {
        return this.frame;
    }

    public reader(id: BassReaderId): BassSourceReader {
        let view = this.views.get(id);
        if (!view) {
            view = new BassSourceView(this);
            this.views.set(id, view);
        }
        return view;
    }

    public acquire(tracker?: BassTracker): () => void {
        this.held++;
        // The first tracker to acquire wins while it is held; the app has one tracker.
        this.tracker ??= tracker;
        // Only the first holder starts from rest; a reader mounting mid-play must not clear what the others recorded.
        if (this.held === 1) {
            this.reset();
            this.registerProbe();
        }
        let released = false;
        return () => {
            if (released) return;
            released = true;
            this.held--;
            if (this.held === 0) {
                this.unregisterProbe?.();
                this.unregisterProbe = undefined;
                this.tracker = undefined;
                this.reset();
            }
        };
    }

    // DEV: one row of the held frame for debug:viz, while anyone holds the source.
    private registerProbe(): void {
        if (!import.meta.env.DEV) return;
        this.unregisterProbe = registerTelemetryProbe(
            'bass',
            ['presence', 'gateInput', 'kickStrength', 'bassEnv', 'lowEnd', 'kicks'],
            (out) => {
                const frame = this.frame;
                out[0] = frame.presence;
                out[1] = frame.gateInput;
                out[2] = frame.kickStrength;
                out[3] = frame.bassEnv;
                out[4] = frame.lowEnd;
                out[5] = this.kickCount;
            },
        );
    }

    // Fills `target` (the kick onset is left to each view) with the frame at the render time of `audioNow`, or of the
    // tracker's clock without it. False when there is no source, so the frame is at rest.
    public fill(target: BassFrame, audioNow?: number): boolean {
        const tracker = this.tracker;
        const now = audioNow ?? tracker?.audioNow();
        if (!tracker || now === undefined) {
            this.reset();
            setRest(target);
            return false;
        }
        const source = tracker.getSource();
        if (source !== this.boundSource) {
            this.reset();
            this.boundSource = source;
        }
        if (!source) {
            setRest(target);
            return false;
        }
        tracker.fillTiming(this.timing);
        // Every field below is read at this one time.
        const time = bassReadTime(now, this.timing);
        if (now !== this.frameAudioNow || time !== this.frameRenderTime) {
            this.compute(now, time);
        }
        copyFrame(this.frame, target);
        return true;
    }

    // Forgets the old source: nothing recorded on its clock may leak into the next one.
    private reset(): void {
        this.gateRing.clear();
        this.frameAudioNow = Number.NaN;
        this.frameRenderTime = Number.NaN;
        this.epoch++;
        this.boundSource = undefined;
        setRest(this.frame);
    }

    private compute(audioNow: number, time: number): void {
        // The layers update the hub at the render time first (other readers of the layers share that update), so the
        // snapshot describes `time`.
        this.layerReader.update(time);
        const snapshot = this.hub.snapshot;
        const frame = this.frame;

        this.kickCount = snapshot.trackerBass.kickCount;
        this.frameSeq++;
        frame.kickOnset = 0;

        // The value at the revealed frame is enough: a kick's strength decays with a 0.12 s time constant, so a render tick
        // that skipped frames still sees most of its peak.
        frame.kickStrength = snapshot.trackerBass.kickStrength;
        frame.bassEnv = snapshot.trackerBass.bassEnv;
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
