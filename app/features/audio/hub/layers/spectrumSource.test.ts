import { describe, expect, it, vi } from 'vitest';
import { LAYER_FFT_SIZE } from './layerConfig';
import { AnalyserSpectrumSource } from './spectrumSource';

const SAMPLE_RATE = 48000;
const HOP_SECONDS = LAYER_FFT_SIZE / 2 / SAMPLE_RATE;

function makeSource(decibels: number[] = [-20, -Infinity, -10, NaN]) {
    const context = {
        currentTime: 0,
        sampleRate: SAMPLE_RATE,
        createAnalyser: vi.fn(() => analyser),
    };
    const analyser = {
        fftSize: 0,
        smoothingTimeConstant: 0.8,
        get frequencyBinCount() {
            return this.fftSize / 2;
        },
        getFloatFrequencyData: vi.fn((target: Float32Array) => {
            target.fill(-Infinity);
            decibels.forEach((value, i) => (target[i] = value));
        }),
        disconnect: vi.fn(),
    };
    const source = { context, connect: vi.fn(), disconnect: vi.fn() };
    const tap = new AnalyserSpectrumSource(source as unknown as AnalyserNode);
    return { tap, context, analyser, source };
}

describe('AnalyserSpectrumSource', () => {
    it('taps the source with an unsmoothed analyser of the layer window', () => {
        const { tap, analyser, source } = makeSource();
        expect(source.connect).toHaveBeenCalledWith(analyser);
        expect(analyser.fftSize).toBe(LAYER_FFT_SIZE);
        expect(analyser.smoothingTimeConstant).toBe(0);
        expect(tap.binCount).toBe(LAYER_FFT_SIZE / 2);
        expect(tap.binHz).toBe(SAMPLE_RATE / LAYER_FFT_SIZE);
    });

    it('converts decibels to linear power and silence to 0, and returns the hop time', () => {
        const { tap, context } = makeSource();
        const out = new Float32Array(tap.binCount);
        context.currentTime = 1.5;
        expect(tap.poll(out)).toBe(1.5);
        expect(out[0]).toBeCloseTo(0.01, 6);
        expect(out[1]).toBe(0);
        expect(out[2]).toBeCloseTo(0.1, 6);
        expect(out[3]).toBe(0);
        expect(out[4]).toBe(0);
    });

    it('takes a new hop only after half a window of audio time and leaves the output alone otherwise', () => {
        const { tap, context, analyser } = makeSource();
        const out = new Float32Array(tap.binCount);
        context.currentTime = 1;
        expect(tap.poll(out)).toBe(1);
        out.fill(7);
        context.currentTime = 1 + HOP_SECONDS * 0.9;
        expect(tap.poll(out)).toBeUndefined();
        expect(out[0]).toBe(7);
        expect(analyser.getFloatFrequencyData).toHaveBeenCalledTimes(1);
        context.currentTime = 1 + HOP_SECONDS;
        expect(tap.poll(out)).toBe(context.currentTime);
        expect(analyser.getFloatFrequencyData).toHaveBeenCalledTimes(2);
    });

    it('starts a new run of hops when the clock goes backwards', () => {
        const { tap, context } = makeSource();
        const out = new Float32Array(tap.binCount);
        context.currentTime = 5;
        tap.poll(out);
        context.currentTime = 0.5;
        expect(tap.poll(out)).toBe(0.5);
    });

    it('disconnects only its own analyser on dispose, and tolerates a closed context', () => {
        const { tap, analyser, source } = makeSource();
        tap.dispose();
        expect(source.disconnect).toHaveBeenCalledWith(analyser);
        expect(source.disconnect).toHaveBeenCalledTimes(1);
        expect(analyser.disconnect).toHaveBeenCalled();

        const closed = makeSource();
        closed.source.disconnect.mockImplementation(() => {
            throw new Error('closed');
        });
        expect(() => closed.tap.dispose()).not.toThrow();
        expect(closed.analyser.disconnect).toHaveBeenCalled();
    });
});
