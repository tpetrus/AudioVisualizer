import { describe, expect, it, vi } from 'vitest';
import { bassLevelOf, PinWallLevelReader } from './pinWallLevels';

function fakeAnalyser(fill: (bin: number, hz: number) => number, fftSize = 2048): AnalyserNode {
    const sampleRate = 48_000;
    return {
        fftSize,
        frequencyBinCount: fftSize / 2,
        context: { sampleRate },
        getByteFrequencyData: vi.fn((out: Uint8Array) => {
            for (let i = 0; i < out.length; i++) out[i] = fill(i, (i * sampleRate) / fftSize);
        }),
    } as unknown as AnalyserNode;
}

describe('bassLevelOf', () => {
    it('averages the bins from 1 to the cutoff and ignores the DC bin', () => {
        // 23.4 Hz bins: 1 to 5 are under 120 Hz.
        const spectrum = new Uint8Array([255, 51, 51, 51, 51, 51, 255]);
        expect(bassLevelOf(spectrum, 48_000 / 2048)).toBeCloseTo(0.2, 6);
    });

    it('reads 0 for an empty spectrum or a bad bin width', () => {
        expect(bassLevelOf(new Uint8Array(0), 20)).toBe(0);
        expect(bassLevelOf(new Uint8Array([9, 9, 9]), 0)).toBe(0);
    });
});

describe('PinWallLevelReader', () => {
    it('has no levels without an analyser', () => {
        expect(new PinWallLevelReader().read(undefined)).toBeUndefined();
    });

    it('splits a spectrum into absolute bass, mid and high levels', () => {
        const reader = new PinWallLevelReader();
        expect(reader.read(fakeAnalyser((_bin, hz) => (hz < 130 ? 255 : 0)))!.bass).toBe(1);
        const highs = reader.read(fakeAnalyser((_bin, hz) => (hz > 5000 ? 204 : 0)))!;
        // Most of the band is above 5 kHz; its blurred lower end is not.
        expect(highs.high).toBeGreaterThan(0.6);
        expect(highs.bass).toBe(0);
        expect(highs.mid).toBeLessThan(0.1);
    });

    it('reuses one result and one buffer until the analyser changes size', () => {
        const reader = new PinWallLevelReader();
        const node = fakeAnalyser(() => 100);
        const first = reader.read(node);
        expect(reader.read(node)).toBe(first);
        const read = vi.mocked(node.getByteFrequencyData);
        expect(read.mock.calls[1][0]).toBe(read.mock.calls[0][0]);
        const small = fakeAnalyser(() => 100, 512);
        reader.read(small);
        expect(vi.mocked(small.getByteFrequencyData).mock.calls[0][0]).toHaveLength(256);
    });
});
