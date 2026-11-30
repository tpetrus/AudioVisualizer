import { registerTelemetryProbe } from '~/features/audio/devTelemetry';
import { HUB_BANDS } from '~/features/rhythm/rhythmConfig';
import { audioHub } from '../audioHub';
import type { AudioHubReader, HubOnset } from '../types';
import { LAYER_GATES, LAYER_MAX_STEP_SECONDS, ONSET_DECAY_TAU, type GatedLayer } from './layerConfig';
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
}

// The hub's strength of the newest onset of one kind, decayed by its age.
function decayedOnset(onset: Readonly<HubOnset>): number {
    return onset.strength * Math.exp(-onset.sinceSeconds / ONSET_DECAY_TAU);
}

// Turns the hub's snapshot into the contract's layers (C1): gated bands and onsets. Everything is preallocated, and
// `update` allocates nothing.
export class LayerReader implements AudioHubLayersReader {
    public readonly layers: HubLayers;
    private readonly hub: AudioHubReader;
    private readonly fixedSpectrum: LayerSpectrumSource | undefined;
    private readonly createSpectrumSource: (analyser: AnalyserNode) => LayerSpectrumSource;
    private readonly gates: Record<GatedLayer, SalienceGate>;
    private readonly gateList: SalienceGate[];

    private acquireCount = 0;
    private tracker: LayerTracker | undefined;
    // The tracker's source the live spectrum source was built for; a different object is a different source.
    private boundSource: AnalyserNode | undefined;
    private liveSpectrum: LayerSpectrumSource | undefined;
    private unregisterProbe: (() => void) | undefined;
    // The hub time of the last step; undefined after a restart, so the next step only learns the inputs.
    private lastTime: number | undefined;

    constructor(options: LayerReaderOptions = {}) {
        this.hub = options.hub ?? audioHub;
        this.fixedSpectrum = options.spectrum;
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
            lead: new SalienceGate(LAYER_GATES.lead),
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
    }

    public update(now?: number): void {
        this.hub.update(now);
        if (!this.syncSource()) {
            // A tracker with no source: nothing is playing, so every layer is at rest until one comes back.
            this.restart();
            return;
        }
        const time = this.hub.snapshot.time;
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
        this.lastTime = time;
        this.step(dt);
    }

    public acquire(tracker?: LayerTracker): () => void {
        this.acquireCount++;
        this.tracker ??= tracker;
        // Each mount starts from rest, so a scene that mounts mid-song does not flash.
        this.restart();
        if (this.acquireCount === 1 && import.meta.env.DEV) {
            this.unregisterProbe = registerTelemetryProbe('layers', PROBE_COLUMNS, (out) => {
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
        this.restart();
    }

    // Follows the tracker's source: builds the live spectrum source for a new one and drops the old. Returns false when
    // a tracker is bound but has no source.
    private syncSource(): boolean {
        const tracker = this.tracker;
        if (!tracker) return true;
        const source = tracker.getSource();
        if (source !== this.boundSource) {
            this.boundSource = source;
            this.releaseSpectrum();
            this.restart();
            if (source && !this.fixedSpectrum) {
                this.liveSpectrum = this.createSpectrumSource(source);
            }
        }
        return source !== undefined;
    }

    private releaseSpectrum(): void {
        this.liveSpectrum?.dispose();
        this.liveSpectrum = undefined;
    }

    // Every layer back to 0 with the gates forgetting their history: the next step learns the inputs and outputs 0.
    private restart(): void {
        this.lastTime = undefined;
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
    }

    private step(dt: number): void {
        const snapshot = this.hub.snapshot;
        const bands = snapshot.bands;
        const onsets = snapshot.onsets;
        const gates = this.gates;
        const layers = this.layers;
        // The bassline is the sub and bass bands, not the unshifted `gateBass.pulse`, so it lines up with the other layers.
        layers.bassline = gates.bassline.step(Math.max(bands[SUB], bands[BASS]), dt);
        layers.kick = gates.kick.step(decayedOnset(onsets.kick), dt);
        layers.snare = gates.snare.step(decayedOnset(onsets.snare), dt);
        layers.hats = gates.hats.step(decayedOnset(onsets.highs), dt);
        layers.low = gates.low.step(Math.max(bands[SUB], bands[KICK], bands[BASS]), dt);
        layers.mid = gates.mid.step(Math.max(bands[LOW_MID], bands[MID]), dt);
        layers.high = gates.high.step(bands[HIGHS], dt);
    }
}

export const audioHubLayers = new LayerReader();
