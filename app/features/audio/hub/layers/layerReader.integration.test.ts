import { describe, expect, it, vi } from 'vitest';
import { HUB_BAND_COUNT } from '~/features/rhythm/rhythmConfig';
import type { RhythmTracker } from '~/features/rhythm/rhythmTracker';
import { createRhythmState, FEATURE_MESSAGE_VERSION, type FeatureBatch } from '~/features/rhythm/types';
import { AudioHub } from '../audioHub';
import { LayerReader } from './layerReader';
import { NO_DOMINANT_LAYER, type LayerSpectrumSource } from './types';

vi.mock('~/features/audio/devTelemetry', () => ({ registerTelemetryProbe: () => () => {} }));

const FPS = 60;
// The index of the kick in FEATURE_ONSET_BANDS.
const KICK_ONSET = 0;
const GATED_LAYERS = ['bassline', 'kick', 'snare', 'hats', 'low', 'mid', 'high', 'lead', 'percussive'] as const;

// Just the parts of RhythmTracker the hub and the reader touch; its render time and source are set by the spec.
class StubTracker {
    readonly state = createRhythmState();
    renderTime: number | undefined;
    source: AnalyserNode | undefined = {} as AnalyserNode;
    readonly updatePhase = vi.fn((_now?: number) => {});
    readonly addFeatureListener = vi.fn((_listener: unknown) => () => {});
    renderTimeNow(): number | undefined {
        return this.renderTime;
    }
    getSource(): AnalyserNode | undefined {
        return this.source;
    }
    asTracker(): RhythmTracker {
        return this as unknown as RhythmTracker;
    }
}

// A batch with silent frames up to `until` and one kick onset at `onsetTime`.
function kickBatch(onsetTime: number, until: number): FeatureBatch {
    const count = Math.max(1, Math.round(until * FPS));
    const frameTimes = new Float64Array(count);
    // A steady kick-band bed under the silence: with no low end at all the bass presence is 0 and, by design, a kick does
    // not show (S5).
    const bandEnergy = new Float32Array(count * HUB_BAND_COUNT);
    for (let i = 0; i < count; i++) {
        frameTimes[i] = i / FPS;
        bandEnergy[i * HUB_BAND_COUNT + 1] = 0.5;
    }
    return {
        version: FEATURE_MESSAGE_VERSION,
        time0: 0,
        count,
        frames: new Float32Array(0),
        frameTimes,
        bandEnergy,
        onsetCount: 1,
        onsetBand: Uint8Array.of(KICK_ONSET),
        onsetTime: Float64Array.of(onsetTime),
        onsetStrength: Float32Array.of(1),
    };
}

function setup() {
    const tracker = new StubTracker();
    const hub = new AudioHub({ gateBass: { level: () => 0, dispose() {} } });
    hub.start(tracker.asTracker());
    const spectra: { dispose: ReturnType<typeof vi.fn> }[] = [];
    const createSpectrumSource = vi.fn((): LayerSpectrumSource => {
        const source = { binCount: 4, binHz: 100, poll: () => undefined, dispose: vi.fn() };
        spectra.push(source);
        return source;
    });
    const reader = new LayerReader({ hub, createSpectrumSource });
    reader.acquire(tracker);
    return { tracker, hub, reader, createSpectrumSource, spectra };
}

type Rig = ReturnType<typeof setup>;

// Reads at `delay` seconds behind the audio clock, with no argument, as a render loop does.
function frameAt(rig: Rig, audio: number, delay: number): void {
    rig.tracker.renderTime = audio - delay;
    rig.reader.update();
}

// Plays frames until the kick layer is above `level`; returns the audio time of that frame.
function playToKick(rig: Rig, delay: number, level: number): number {
    for (let i = 0; i < 4 * FPS; i++) {
        const audio = i / FPS;
        frameAt(rig, audio, delay);
        if (rig.reader.layers.kick > level) return audio;
    }
    throw new Error('the kick layer never rose');
}

function risingRig(): Rig {
    const rig = setup();
    rig.hub.onBatch(kickBatch(2, 4));
    return rig;
}

describe('LayerReader with the real AudioHub', () => {
    it('follows the tracker render time, so a render time behind the audio delays the kick by that much', () => {
        const probe = setup();
        probe.tracker.renderTime = 1.25;
        probe.reader.update();
        expect(probe.hub.snapshot.time).toBe(1.25);

        const onTime = playToKick(risingRig(), 0, 0.5);
        const delayed = playToKick(risingRig(), 0.1, 0.5);

        expect(delayed - onTime).toBeGreaterThan(0.08);
        expect(delayed - onTime).toBeLessThan(0.12);
    });

    it('changes nothing on a second update at the same time', () => {
        const rig = risingRig();
        playToKick(rig, 0, 0.3);
        const before = { ...rig.reader.layers };
        const phaseCalls = rig.tracker.updatePhase.mock.calls.length;

        rig.reader.update();

        expect({ ...rig.reader.layers }).toEqual(before);
        expect(rig.tracker.updatePhase).toHaveBeenCalledTimes(phaseCalls);
    });

    it('rests with no source and restarts from 0 after a hub reset and a new source', () => {
        const rig = risingRig();
        const audio = playToKick(rig, 0, 0.3);

        rig.tracker.source = undefined;
        frameAt(rig, audio + 1 / FPS, 0);
        for (const key of GATED_LAYERS) {
            expect(rig.reader.layers[key]).toBe(0);
        }
        expect(rig.reader.layers.dominant).toBe(NO_DOMINANT_LAYER);

        // A new source while a kick is sounding: the first step only learns the inputs, so nothing flashes.
        rig.hub.onReset();
        rig.tracker.source = {} as AnalyserNode;
        const next = audio + 2 / FPS;
        rig.hub.onBatch(kickBatch(next, next));
        frameAt(rig, next + 1 / FPS, 0);
        for (const key of GATED_LAYERS) {
            expect(rig.reader.layers[key]).toBe(0);
        }
    });

    it('restarts the layers when the source object is swapped', () => {
        const rig = risingRig();
        const audio = playToKick(rig, 0, 0.3);
        expect(rig.createSpectrumSource).toHaveBeenCalledTimes(1);

        rig.tracker.source = {} as AnalyserNode;
        frameAt(rig, audio + 1 / FPS, 0);

        expect(rig.reader.layers.kick).toBe(0);
        expect(rig.createSpectrumSource).toHaveBeenCalledTimes(2);
        expect(rig.spectra[0].dispose).toHaveBeenCalledTimes(1);
    });
});
