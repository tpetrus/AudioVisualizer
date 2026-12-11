import { registerTelemetryProbe } from '~/features/audio/devTelemetry';
import { presenceWeight } from '~/features/rhythm/bass/bassPresence';
import { BASS_PRESENCE_SUSTAIN_TAU_S } from '~/features/rhythm/bass/bassConfig';
import { HUB_BANDS } from '~/features/rhythm/rhythmConfig';
import { audioHub } from '../audioHub';
import type { AudioHubReader, HubOnset } from '../types';
import { LayerDescriptors, type DescriptorFrame } from './descriptors';
import { DominantLayer } from './dominantLayer';
import {
    DESCRIPTOR_RING_HOPS,
    FALLBACK_MIN_BAND_ENERGY,
    LAYER_GATES,
    LAYER_MAX_STEP_SECONDS,
    ONSET_DECAY_TAU,
    type GatedLayer,
} from './layerConfig';
import { SalienceGate } from './salienceGate';
import { AnalyserSpectrumSource } from './spectrumSource';
import {
    NO_DOMINANT_LAYER,
    type AudioHubLayersReader,
    type HubLayers,
    type LayerSpectrumSource,
    type LayerTracker,
} from './types';

const SUB = HUB_BANDS.indexOf('sub');
const KICK = HUB_BANDS.indexOf('kick');
const BASS = HUB_BANDS.indexOf('bass');
const LOW_MID = HUB_BANDS.indexOf('lowMid');
const MID = HUB_BANDS.indexOf('mid');
const HIGHS = HUB_BANDS.indexOf('highs');

// The probe's columns, in the order the reader writes them.
const PROBE_COLUMNS = [
    'bassline',
    'kick',
    'snare',
    'hats',
    'low',
    'mid',
    'high',
    'lead',
    'percussive',
    'brightness',
    'dominant',
] as const;

export interface LayerReaderOptions {
    // The hub the layers read; the app's singleton by default.
    hub?: AudioHubReader;
    // A fixed spectrum source, for offline specs and replays: it is used whatever the tracker's source, and the reader
    // never disposes it.
    spectrum?: LayerSpectrumSource;
    // Builds the live spectrum source for the tracker's analyser; a spec injects a fake here.
    createSpectrumSource?: (analyser: AnalyserNode) => LayerSpectrumSource;
    // Weights the kick and bassline layers' inputs by the hub's bass presence (default true; S5): a kick or a bass note
    // only stands out when the bass is really there, not when a loud non-bass passage makes the bands move. False is the
    // layers as they were, for the scorecard's legacy baseline.
    normalize?: boolean;
}

// A NaN or infinite presence counts as none.
const finiteOrZero = (value: number): number => (Number.isFinite(value) ? value : 0);

// The hub's strength of the newest onset of one kind, decayed by its age.
function decayedOnset(onset: Readonly<HubOnset>): number {
    return onset.strength * Math.exp(-onset.sinceSeconds / ONSET_DECAY_TAU);
}

// The layers that come straight from the hub's snapshot; the lead is gated inside the descriptors, per hop.
type SnapshotGatedLayer = Exclude<GatedLayer, 'lead'>;

// Turns the hub's snapshot and the analyser's hops into the contract's layers (C1): gated bands and onsets from the
// hub, and the descriptors read from a ring of hops at the hub's render time. Everything is preallocated (the spectrum
// buffers are rebuilt only when the source changes), and `update` allocates nothing.
export class LayerReader implements AudioHubLayersReader {
    public readonly layers: HubLayers;
    private readonly hub: AudioHubReader;
    private readonly fixedSpectrum: LayerSpectrumSource | undefined;
    private readonly createSpectrumSource: (analyser: AnalyserNode) => LayerSpectrumSource;
    private readonly normalize: boolean;
    private readonly gates: Record<SnapshotGatedLayer, SalienceGate>;
    private readonly gateList: SalienceGate[];
    private readonly dominant = new DominantLayer();

    // The source of the current hops, its descriptors and the buffer a poll writes into; none without a source.
    private spectrum: LayerSpectrumSource | undefined;
    private descriptors: LayerDescriptors | undefined;
    private power = new Float32Array(0);
    private readonly frame: DescriptorFrame = { lead: 0, percussive: 0, percussiveValid: false, brightness: 0 };
    // The newest hops' descriptors with the audio time of each, oldest overwritten first.
    private readonly ringTimes = new Float64Array(DESCRIPTOR_RING_HOPS);
    private readonly ringLead = new Float32Array(DESCRIPTOR_RING_HOPS);
    private readonly ringPercussive = new Float32Array(DESCRIPTOR_RING_HOPS);
    private readonly ringValid = new Uint8Array(DESCRIPTOR_RING_HOPS);
    private readonly ringBrightness = new Float32Array(DESCRIPTOR_RING_HOPS);
    private ringHead = 0;
    private ringCount = 0;

    private acquireCount = 0;
    private tracker: LayerTracker | undefined;
    // The tracker's source the live spectrum source was built for; a different object is a different source.
    private boundSource: AnalyserNode | undefined;
    // The tracker's source the reader last restarted for, so a failed build of its spectrum source restarts once and
    // not on every retry (a restart every frame would hold every layer at 0).
    private syncedSource: AnalyserNode | undefined;
    private warnedSpectrum = false;
    // Set by every update and cleared when the telemetry probe reads, so a row is only written for a reader that ran.
    private updatedSinceProbe = false;
    private liveSpectrum: LayerSpectrumSource | undefined;
    private unregisterProbe: (() => void) | undefined;
    // The hub time of the last step; undefined after a restart, so the next step only learns the inputs.
    private lastTime: number | undefined;
    // The hub's bass presence averaged over BASS_PRESENCE_SUSTAIN_TAU_S: what the bassline layer is weighted by.
    private sustainedPresence = 0;

    constructor(options: LayerReaderOptions = {}) {
        this.hub = options.hub ?? audioHub;
        this.fixedSpectrum = options.spectrum;
        this.normalize = options.normalize ?? true;
        this.createSpectrumSource =
            options.createSpectrumSource ?? ((analyser) => new AnalyserSpectrumSource(analyser));
        this.gates = {
            bassline: new SalienceGate(LAYER_GATES.bassline),
            kick: new SalienceGate(LAYER_GATES.kick),
            snare: new SalienceGate(LAYER_GATES.snare),
            hats: new SalienceGate(LAYER_GATES.hats),
            low: new SalienceGate(LAYER_GATES.low),
            mid: new SalienceGate(LAYER_GATES.mid),
            high: new SalienceGate(LAYER_GATES.high),
        };
        this.gateList = Object.values(this.gates);
        this.layers = {
            bassline: 0,
            kick: 0,
            snare: 0,
            hats: 0,
            low: 0,
            mid: 0,
            high: 0,
            lead: 0,
            percussive: 0,
            brightness: 0,
            dominant: NO_DOMINANT_LAYER,
            beat: this.hub.snapshot.beat,
        };
        if (this.fixedSpectrum) {
            this.setSpectrum(this.fixedSpectrum);
        }
    }

    // DEV scope contract C4 (docs/plans/dev-hub-scope): how many consumers hold the reader now. Read only; the scope
    // uses it to read a held reader passively instead of acquiring it, since an acquire restarts the gates.
    public get holders(): number {
        return this.acquireCount;
    }

    public update(now?: number): void {
        this.updatedSinceProbe = true;
        this.hub.update(now);
        if (!this.syncSource()) {
            // A tracker with no source: nothing is playing, so every layer is at rest until one comes back.
            this.restart();
            return;
        }
        const time = this.hub.snapshot.time;
        if (!Number.isFinite(time)) {
            // A NaN time would pass the step check below (every comparison with it is false) and poison the gates.
            this.restart();
            return;
        }
        if (time === this.lastTime) {
            return;
        }
        let dt = 0;
        if (this.lastTime !== undefined) {
            dt = time - this.lastTime;
            // A seek, a stall or a hub reset: what the gates learned no longer describes the music now.
            if (dt < 0 || dt > LAYER_MAX_STEP_SECONDS) {
                this.restart();
                dt = 0;
            }
        }
        // The first step after a restart only learns the inputs, and shows nothing.
        const first = this.lastTime === undefined;
        this.lastTime = time;
        this.step(dt, first);
    }

    public acquire(tracker?: LayerTracker): () => void {
        this.acquireCount++;
        // The first tracker to acquire wins while it is held; the app has one tracker, so a later one is ignored.
        this.tracker ??= tracker;
        // Each mount starts from rest, so a scene that mounts mid-song does not flash.
        this.restart();
        if (this.acquireCount === 1 && import.meta.env.DEV) {
            this.unregisterProbe = registerTelemetryProbe('layers', PROBE_COLUMNS, (out) => {
                // The layers keep their last values when the reader is not updated (a full-mode visualizer), and a
                // recording must not show those as if the music did it.
                if (!this.updatedSinceProbe) {
                    out.fill(0, 0, 10);
                    out[10] = NO_DOMINANT_LAYER;
                    return;
                }
                this.updatedSinceProbe = false;
                const layers = this.layers;
                out[0] = layers.bassline;
                out[1] = layers.kick;
                out[2] = layers.snare;
                out[3] = layers.hats;
                out[4] = layers.low;
                out[5] = layers.mid;
                out[6] = layers.high;
                out[7] = layers.lead;
                out[8] = layers.percussive;
                out[9] = layers.brightness;
                out[10] = layers.dominant;
            });
        }
        let released = false;
        return () => {
            if (released) return;
            released = true;
            this.release();
        };
    }

    private release(): void {
        this.acquireCount--;
        if (this.acquireCount > 0) return;
        this.unregisterProbe?.();
        this.unregisterProbe = undefined;
        this.releaseSpectrum();
        this.tracker = undefined;
        this.boundSource = undefined;
        this.syncedSource = undefined;
        this.restart();
    }

    // Follows the tracker's source: builds the live spectrum source for a new one and drops the old. Returns false when
    // a tracker is bound but has no source.
    private syncSource(): boolean {
        const tracker = this.tracker;
        if (!tracker) return true;
        const source = tracker.getSource();
        if (source !== this.syncedSource) {
            this.syncedSource = source;
            this.boundSource = undefined;
            this.releaseSpectrum();
            this.restart();
        }
        if (source !== this.boundSource) {
            if (source && !this.fixedSpectrum) {
                try {
                    this.liveSpectrum = this.createSpectrumSource(source);
                    this.setSpectrum(this.liveSpectrum);
                } catch (error) {
                    // The source counts as bound only once its spectrum source exists, so the next update retries. The
                    // hub's layers still follow meanwhile; only the descriptors wait for the analyser.
                    this.liveSpectrum = undefined;
                    if (import.meta.env.DEV && !this.warnedSpectrum) {
                        this.warnedSpectrum = true;
                        console.warn('LayerReader: the layer analyser could not be built, retrying', error);
                    }
                    return true;
                }
            }
            this.boundSource = source;
        }
        return source !== undefined;
    }

    // Drops the live spectrum source (the fixed one is the caller's to dispose) and its buffers.
    private releaseSpectrum(): void {
        this.liveSpectrum?.dispose();
        this.liveSpectrum = undefined;
        if (!this.fixedSpectrum) {
            this.setSpectrum(undefined);
        }
    }

    // Sizes the buffers for a source's bins; this is the only allocation after construction, once per source.
    private setSpectrum(source: LayerSpectrumSource | undefined): void {
        this.spectrum = source;
        this.descriptors = source ? new LayerDescriptors(source.binCount, source.binHz) : undefined;
        this.power = new Float32Array(source?.binCount ?? 0);
        this.ringCount = 0;
    }

    // Every layer back to 0 with the gates forgetting their history: the next step learns the inputs and outputs 0.
    private restart(): void {
        this.lastTime = undefined;
        this.sustainedPresence = 0;
        for (const gate of this.gateList) {
            gate.reset();
        }
        const layers = this.layers;
        layers.bassline = 0;
        layers.kick = 0;
        layers.snare = 0;
        layers.hats = 0;
        layers.low = 0;
        layers.mid = 0;
        layers.high = 0;
        layers.lead = 0;
        layers.percussive = 0;
        layers.brightness = 0;
        layers.dominant = NO_DOMINANT_LAYER;
        this.descriptors?.reset();
        this.dominant.reset();
        this.ringCount = 0;
    }

    // Takes the analyser's next hop, if one is due, and keeps its descriptors with its audio time.
    private pollSpectrum(): void {
        const spectrum = this.spectrum;
        const descriptors = this.descriptors;
        if (!spectrum || !descriptors) return;
        const hopTime = spectrum.poll(this.power);
        if (hopTime === undefined) return;
        const frame = this.frame;
        descriptors.process(hopTime, this.power, frame);
        // A hop that is not newer than the ring's newest starts a new run (a clock that went back).
        const newest = (this.ringHead - 1 + DESCRIPTOR_RING_HOPS) % DESCRIPTOR_RING_HOPS;
        if (this.ringCount > 0 && hopTime <= this.ringTimes[newest]) {
            this.ringCount = 0;
        }
        const slot = this.ringHead;
        this.ringTimes[slot] = hopTime;
        this.ringLead[slot] = frame.lead;
        this.ringPercussive[slot] = frame.percussive;
        this.ringValid[slot] = frame.percussiveValid ? 1 : 0;
        this.ringBrightness[slot] = frame.brightness;
        this.ringHead = (slot + 1) % DESCRIPTOR_RING_HOPS;
        this.ringCount = Math.min(this.ringCount + 1, DESCRIPTOR_RING_HOPS);
    }

    // The hub's own measure of how percussive the moment is, for when the analyser has too few hops to split: the
    // strongest onset (decayed) over the mean band energy.
    private percussiveFromHub(): number {
        const snapshot = this.hub.snapshot;
        const bands = snapshot.bands;
        let energy = 0;
        for (let b = 0; b < bands.length; b++) {
            energy += bands[b];
        }
        energy /= bands.length;
        if (energy < FALLBACK_MIN_BAND_ENERGY) return 0;
        const onsets = snapshot.onsets;
        const strongest = Math.max(decayedOnset(onsets.kick), decayedOnset(onsets.snare), decayedOnset(onsets.highs));
        return Math.min(1, strongest / energy);
    }

    // Writes the descriptors of the newest hop at or before the hub's render time; 0 when there is none yet.
    private readDescriptors(time: number, first: boolean): void {
        const layers = this.layers;
        let found = -1;
        for (let i = 0; i < this.ringCount; i++) {
            const slot = (this.ringHead - 1 - i + DESCRIPTOR_RING_HOPS) % DESCRIPTOR_RING_HOPS;
            if (this.ringTimes[slot] <= time) {
                found = slot;
                break;
            }
        }
        if (found < 0) {
            layers.lead = 0;
            layers.brightness = 0;
            layers.percussive = first ? 0 : this.percussiveFromHub();
            return;
        }
        layers.lead = this.ringLead[found];
        layers.brightness = this.ringBrightness[found];
        layers.percussive = this.ringValid[found] === 1 ? this.ringPercussive[found] : this.percussiveFromHub();
    }

    private step(dt: number, first: boolean): void {
        const snapshot = this.hub.snapshot;
        const bands = snapshot.bands;
        const onsets = snapshot.onsets;
        const gates = this.gates;
        const layers = this.layers;
        // The bassline is the sub and bass bands, not the unshifted `gateBass.pulse`, so it lines up with the other layers.
        // The weight is the hub's bass presence at this render time; the hub's own bands and onsets stay as they are for the
        // tracker and the other layers.
        // A kick is weighted by the presence now; a bass note by the presence averaged over a good part of a second, so the
        // low end of drums alone (short bursts) weighs less than a held bass.
        const presence = finiteOrZero(snapshot.bassPresence);
        this.sustainedPresence = first
            ? presence
            : this.sustainedPresence +
              (presence - this.sustainedPresence) * (1 - Math.exp(-dt / BASS_PRESENCE_SUSTAIN_TAU_S));
        const kickWeight = this.normalize ? presenceWeight(presence) : 1;
        const basslineWeight = this.normalize ? presenceWeight(this.sustainedPresence) : 1;
        layers.bassline = gates.bassline.step(Math.max(bands[SUB], bands[BASS]) * basslineWeight, dt);
        layers.kick = gates.kick.step(decayedOnset(onsets.kick) * kickWeight, dt);
        layers.snare = gates.snare.step(decayedOnset(onsets.snare), dt);
        layers.hats = gates.hats.step(decayedOnset(onsets.highs), dt);
        layers.low = gates.low.step(Math.max(bands[SUB], bands[KICK], bands[BASS]), dt);
        layers.mid = gates.mid.step(Math.max(bands[LOW_MID], bands[MID]), dt);
        layers.high = gates.high.step(bands[HIGHS], dt);
        this.pollSpectrum();
        this.readDescriptors(snapshot.time, first);
        layers.dominant = this.dominant.step(
            Math.max(layers.kick, layers.snare, layers.hats),
            layers.bassline,
            layers.lead,
            dt,
        );
    }
}

export const audioHubLayers = new LayerReader();
