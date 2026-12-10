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
        const bass = new BassSource(hub, layerReader);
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
});
