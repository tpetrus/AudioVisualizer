import { describe, expect, it, vi } from 'vitest';
import { AudioHub } from '~/features/audio/hub/audioHub';
import { BassSource } from '~/features/audio/hub/bassSource';
import { createBassFrame } from '~/features/audio/hub/bassTypes';
import { LayerReader } from '~/features/audio/hub/layers/layerReader';
import type { LayerSpectrumSource } from '~/features/audio/hub/layers/types';
import { HUB_BAND_COUNT } from '~/features/rhythm/rhythmConfig';
import type { RhythmTracker } from '~/features/rhythm/rhythmTracker';
import { createRhythmState, FEATURE_MESSAGE_VERSION, type FeatureBatch } from '~/features/rhythm/types';
import type { TimingSettings } from '~/features/audio/timingModel';
import { ScopeSampler } from './scopeSampler';
import type { SignalDef } from './scopeTypes';

vi.mock('~/features/audio/devTelemetry', () => ({ registerTelemetryProbe: () => () => {} }));

const FPS = 60;
const FRAMES = 40;
const START = 1;

// Just what the hub, the layer reader and the bass source touch of a tracker.
class FakeTracker {
    readonly state = createRhythmState();
    readonly source = {} as AnalyserNode;
    readonly updatePhase = vi.fn((_now?: number) => {});
    readonly addFeatureListener = vi.fn((_listener: unknown) => () => {});
    renderTimeNow(): number | undefined {
        return undefined;
    }
    getSource(): AnalyserNode | undefined {
        return this.source;
    }
    audioNow(): number {
        return START;
    }
    fillTiming(out: TimingSettings): void {
        out.displayDelayMs = 0;
        out.userSyncOffsetMs = 0;
    }
    asTracker(): RhythmTracker {
        return this as unknown as RhythmTracker;
    }
}

// Varying band energy and a kick every 0.5 s, so the layers and the bands move from frame to frame.
function batch(): FeatureBatch {
    const count = 4 * FPS;
    const frameTimes = new Float64Array(count);
    const bandEnergy = new Float32Array(count * HUB_BAND_COUNT);
    for (let i = 0; i < count; i++) {
        frameTimes[i] = i / FPS;
        for (let b = 0; b < HUB_BAND_COUNT; b++) {
            bandEnergy[i * HUB_BAND_COUNT + b] = 0.5 + 0.5 * Math.sin(i * 0.3 + b);
        }
    }
    const kicks = [0.5, 1, 1.5, 2, 2.5, 3];
    return {
        version: FEATURE_MESSAGE_VERSION,
        time0: 0,
        count,
        frames: new Float32Array(0),
        frameTimes,
        bandEnergy,
        onsetCount: kicks.length,
        onsetBand: Uint8Array.from(kicks, () => 0),
        onsetTime: Float64Array.from(kicks),
        onsetStrength: Float32Array.from(kicks, () => 1),
    };
}

function rig() {
    const tracker = new FakeTracker();
    const hub = new AudioHub({ gateBass: { level: () => 0.3, dispose() {} } });
    hub.start(tracker.asTracker());
    hub.onBatch(batch());
    const layers = new LayerReader({
        hub,
        createSpectrumSource: (): LayerSpectrumSource => ({
            binCount: 4,
            binHz: 100,
            poll: () => undefined,
            dispose() {},
        }),
    });
    const bass = new BassSource(hub, layers);
    const update = vi.spyOn(hub, 'update');
    const releaseLayers = layers.acquire(tracker);
    const releaseBass = bass.acquire(tracker);
    const frame = createBassFrame();
    // What a visualizer does once per animation frame.
    const drive = (i: number) => {
        const t = START + i / FPS;
        layers.update(t);
        bass.fill(frame, t);
    };
    const def = (id: string, source: SignalDef['source'], read: SignalDef['read']): SignalDef => ({
        id,
        group: 'Bands',
        label: id,
        kind: 'level',
        range: [0, 1],
        source,
        clock: 'render',
        read,
    });
    const table = new Map<string, SignalDef>([
        ['hub.band0', def('hub.band0', 'hub', (c) => c.hub.bands[0])],
        ['layers.bassline', def('layers.bassline', 'layers', (c) => c.layers.bassline)],
        ['bass.env', def('bass.env', 'bass', (c) => c.bass.bassEnv)],
    ]);
    let nowMs = 0;
    const makeSampler = () =>
        new ScopeSampler({
            hub,
            layers,
            bass,
            tracker,
            telemetry: () => undefined,
            resolve: (id) => table.get(id),
            now: () => (nowMs += 16),
        });
    const snapshotOf = () => [
        hub.snapshot.time,
        ...Array.from(hub.snapshot.bands),
        layers.layers.bassline,
        layers.layers.kick,
        layers.layers.low,
        layers.layers.mid,
        layers.layers.high,
        layers.layers.dominant,
    ];
    return { hub, layers, bass, update, drive, makeSampler, snapshotOf, releaseLayers, releaseBass };
}

describe('ScopeSampler with the real hub, layer reader and bass source', () => {
    it('reads passively beside a visualizer and leaves its layers unchanged', () => {
        const control = rig();
        const controlFrames: number[][] = [];
        for (let i = 0; i < FRAMES; i++) {
            control.drive(i);
            controlFrames.push(control.snapshotOf());
        }

        const t = rig();
        t.drive(0);
        const sampler = t.makeSampler();
        sampler.setEnabled(['hub.band0', 'layers.bassline', 'bass.env']);
        // The visualizer holds both readers, so the scope never acquires them.
        expect(t.layers.holders).toBe(1);
        expect(t.bass.holders).toBe(1);
        const frames: number[][] = [t.snapshotOf()];
        for (let i = 1; i < FRAMES; i++) {
            t.drive(i);
            const calls = t.update.mock.calls.length;
            sampler.tick();
            expect(t.update.mock.calls.length).toBe(calls);
            expect(t.layers.holders).toBe(1);
            expect(t.bass.holders).toBe(1);
            frames.push(t.snapshotOf());
        }
        expect(frames).toEqual(controlFrames);
        // The run is not flat, so the comparison means something.
        expect(new Set(frames.map((f) => f[1])).size).toBeGreaterThan(5);
        const band = sampler.view('hub.band0')!;
        expect(band.data[(band.head - 1 + band.data.length) % band.data.length]).toBe(t.hub.snapshot.bands[0]);

        sampler.dispose();
        expect(t.layers.holders).toBe(1);
        expect(t.bass.holders).toBe(1);
        t.releaseLayers();
        t.releaseBass();
        expect(t.layers.holders).toBe(0);
        expect(t.bass.holders).toBe(0);
    });

    it('releases what it acquired when it is the only holder', () => {
        const t = rig();
        t.releaseLayers();
        t.releaseBass();
        const sampler = t.makeSampler();
        sampler.setEnabled(['layers.bassline', 'bass.env']);
        expect(t.layers.holders).toBe(1);
        expect(t.bass.holders).toBe(1);
        sampler.tick();
        sampler.dispose();
        expect(t.layers.holders).toBe(0);
        expect(t.bass.holders).toBe(0);
    });
});
