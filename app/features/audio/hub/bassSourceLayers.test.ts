import { describe, expect, it, vi } from 'vitest';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { telemetryProbeCount } from '~/features/audio/devTelemetry';
import type { TimingSettings } from '~/features/audio/timingModel';
import { BassSource, type BassTracker } from './bassSource';
import { createBassFrame } from './bassTypes';
import { LayerReader } from './layers/layerReader';

// A source whose context counts the analysers asked of it, so a spec can tell whether the layer analyser was built.
function countingSource() {
    const createAnalyser = vi.fn(() => ({
        fftSize: 0,
        smoothingTimeConstant: 0,
        frequencyBinCount: 1024,
        getFloatFrequencyData: () => undefined,
        connect: vi.fn(),
        disconnect: vi.fn(),
    }));
    const context = { currentTime: 0, sampleRate: 48000, createAnalyser };
    const source = { context, connect: vi.fn(), disconnect: vi.fn() } as unknown as AnalyserNode;
    return { source, createAnalyser };
}

function bassTracker(source: AnalyserNode): BassTracker {
    return {
        audioNow: () => 5,
        getSource: () => source,
        fillTiming: (out: TimingSettings) => {
            out.displayDelayMs = 0;
            out.userSyncOffsetMs = 0;
        },
    };
}

describe('BassSource without and with the layers', () => {
    it('builds no layer analyser and registers no layers probe while only the bass source is held', () => {
        const { source, createAnalyser } = countingSource();
        const hub = new FakeAudioHub();
        const layerReader = new LayerReader({ hub });
        const bass = new BassSource(hub, layerReader, undefined);
        const release = bass.acquire(bassTracker(source));
        const frame = createBassFrame();
        for (let i = 0; i < 30; i++) {
            bass.reader('cubes').read(frame, 5 + i / 60);
        }
        expect(createAnalyser).not.toHaveBeenCalled();
        // The bass source's own probe and no layers probe.
        expect(telemetryProbeCount()).toBe(1);
        release();
    });

    it('reads the same kick and bassline as the layers when a consumer also holds them', () => {
        const { source, createAnalyser } = countingSource();
        const hub = new FakeAudioHub();
        const layerReader = new LayerReader({ hub });
        const releaseLayers = layerReader.acquire({ getSource: () => source });
        const bass = new BassSource(hub, layerReader, undefined);
        const release = bass.acquire(bassTracker(source));
        const frame = createBassFrame();
        let seen = 0;
        for (let i = 0; i < 120; i++) {
            const t = 5 + i / 60;
            hub.setBands([0.2 + 0.6 * (i % 20 === 0 ? 1 : 0), 0.5, 0.4, 0, 0, 0]);
            if (i % 20 === 0) hub.fireOnset('kick', { time: t, strength: 1 });
            hub.snapshot.onsets.kick.sinceSeconds = (i % 20) / 60;
            bass.reader('cubes').read(frame, t);
            expect(frame.kickStrength).toBe(layerReader.layers.kick);
            expect(frame.bassEnv).toBe(layerReader.layers.bassline);
            seen = Math.max(seen, frame.kickStrength);
        }
        expect(createAnalyser).toHaveBeenCalled();
        expect(seen).toBeGreaterThan(0);
        release();
        releaseLayers();
    });
});
