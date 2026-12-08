import { describe, expect, it } from 'vitest';
import { applyDuck, crossfadeGains, glueCompress, incomingLowCutHz, limit, outgoingLowCutHz, sweepFilter } from './dsp';

const RATE = 44100;

function sine(hz: number, seconds: number, amplitude = 1): Float32Array {
    const out = new Float32Array(Math.round(seconds * RATE));
    for (let i = 0; i < out.length; i++) out[i] = amplitude * Math.sin((2 * Math.PI * hz * i) / RATE);
    return out;
}

// Peak of the second half of the signal, once a filter has settled.
function settledPeak(signal: Float32Array): number {
    let peak = 0;
    for (let i = Math.floor(signal.length / 2); i < signal.length; i++) peak = Math.max(peak, Math.abs(signal[i]));
    return peak;
}

describe('sweepFilter', () => {
    it('a low-pass keeps a low tone and removes a high one', () => {
        const low = sine(100, 0.5);
        const high = sine(8000, 0.5);
        sweepFilter(low, 'lowpass', () => 1000, 0.707, RATE);
        sweepFilter(high, 'lowpass', () => 1000, 0.707, RATE);
        expect(settledPeak(low)).toBeGreaterThan(0.95);
        expect(settledPeak(high)).toBeLessThan(0.02);
    });

    it('a high-pass removes a low tone and keeps a high one', () => {
        const low = sine(40, 0.5);
        const high = sine(4000, 0.5);
        sweepFilter(low, 'highpass', () => 400, 0.707, RATE);
        sweepFilter(high, 'highpass', () => 400, 0.707, RATE);
        expect(settledPeak(low)).toBeLessThan(0.02);
        expect(settledPeak(high)).toBeGreaterThan(0.95);
    });

    it('a band-pass favors the tone at its center', () => {
        const centered = sine(1000, 0.5);
        const away = sine(100, 0.5);
        sweepFilter(centered, 'bandpass', () => 1000, 4, RATE);
        sweepFilter(away, 'bandpass', () => 1000, 4, RATE);
        expect(settledPeak(centered)).toBeGreaterThan(0.9);
        expect(settledPeak(away)).toBeLessThan(0.2);
    });

    it('follows a moving cutoff and leaves samples outside its range alone', () => {
        const signal = sine(2000, 1);
        const before = signal.slice();
        // The cutoff starts above the tone and ends far below it, so the tone fades out over the sweep.
        sweepFilter(signal, 'lowpass', (time) => 8000 * 0.02 ** time, 0.707, RATE, 1000, 40000);
        expect(Array.from(signal.subarray(0, 1000))).toEqual(Array.from(before.subarray(0, 1000)));
        expect(Array.from(signal.subarray(40000))).toEqual(Array.from(before.subarray(40000)));
        let early = 0;
        let late = 0;
        for (let i = 2000; i < 6000; i++) early = Math.max(early, Math.abs(signal[i]));
        for (let i = 34000; i < 40000; i++) late = Math.max(late, Math.abs(signal[i]));
        expect(early).toBeGreaterThan(0.8);
        expect(late).toBeLessThan(early / 4);
    });

    it('is deterministic', () => {
        const a = sine(300, 0.2);
        const b = sine(300, 0.2);
        sweepFilter(a, 'lowpass', (time) => 500 + 4000 * time, 3, RATE);
        sweepFilter(b, 'lowpass', (time) => 500 + 4000 * time, 3, RATE);
        expect(Array.from(a)).toEqual(Array.from(b));
    });
});

describe('the DJ crossfade', () => {
    it('hands over with equal power', () => {
        for (const time of [10, 11, 12.5, 14, 15.9, 16]) {
            const { outgoing, incoming } = crossfadeGains(time, 10, 16);
            expect(outgoing ** 2 + incoming ** 2).toBeCloseTo(1, 10);
        }
        expect(crossfadeGains(9, 10, 16)).toEqual({ outgoing: 1, incoming: 0 });
        expect(crossfadeGains(17, 10, 16).outgoing).toBeCloseTo(0, 10);
        expect(crossfadeGains(17, 10, 16).incoming).toBe(1);
    });

    it('cuts the outgoing deck lows early and brings the incoming deck lows in after the middle', () => {
        expect(outgoingLowCutHz(9, 10, 16)).toBe(0);
        expect(outgoingLowCutHz(12, 10, 16)).toBeGreaterThan(200);
        expect(outgoingLowCutHz(16, 10, 16)).toBe(320);
        expect(incomingLowCutHz(16, 10, 16)).toBe(0);
        // Held at the full cut until the middle, so the two basses never sound together.
        expect(incomingLowCutHz(10, 10, 16)).toBe(320);
        expect(incomingLowCutHz(13, 10, 16)).toBe(320);
        expect(incomingLowCutHz(15, 10, 16)).toBeLessThan(320);
        expect(incomingLowCutHz(15, 10, 16)).toBeGreaterThan(0);
    });
});

describe('applyDuck', () => {
    it('drops the gain at each onset and recovers it before the next', () => {
        const signal = new Float32Array(RATE).fill(1);
        applyDuck(signal, [0.1, 0.6], 0.6, 0.05, RATE);
        expect(signal[Math.round(0.05 * RATE)]).toBe(1);
        // 3 ms after the onset the ramp is complete and the gain is at its lowest.
        expect(signal[Math.round(0.103 * RATE)]).toBeCloseTo(0.4 + 0.6 * (1 - Math.exp(-0.003 / 0.05)), 2);
        expect(signal[Math.round(0.103 * RATE)]).toBeLessThan(0.5);
        expect(signal[Math.round(0.5 * RATE)]).toBeGreaterThan(0.99);
        expect(signal[Math.round(0.603 * RATE)]).toBeLessThan(0.5);
    });

    it('stays inside the signal', () => {
        const signal = new Float32Array(100).fill(1);
        applyDuck(signal, [0, 50, 99, 10000], 0.5, 1, RATE);
        expect(signal.length).toBe(100);
    });
});

describe('the mastering chain', () => {
    it('the glue compressor lowers a loud tone and leaves a quiet one near its level', () => {
        const config = { thresholdDb: -20, ratio: 4, attackS: 0.005, releaseS: 0.1, makeupDb: 0 };
        const loud = sine(200, 1, 0.9);
        const quiet = sine(200, 1, 0.05);
        glueCompress(loud, config, RATE);
        glueCompress(quiet, config, RATE);
        expect(settledPeak(loud)).toBeLessThan(0.5);
        expect(settledPeak(quiet)).toBeGreaterThan(0.045);
    });

    it('the limiter never lets a sample past the ceiling', () => {
        const signal = sine(80, 1, 3);
        signal[500] = 10;
        signal[501] = -10;
        limit(signal, 0.9, 0.05, RATE);
        let peak = 0;
        for (const sample of signal) peak = Math.max(peak, Math.abs(sample));
        expect(peak).toBeLessThanOrEqual(0.9);
        expect(peak).toBeGreaterThan(0.5);
    });

    it('the limiter leaves a signal under the ceiling as it is', () => {
        const signal = sine(80, 0.2, 0.5);
        const before = signal.slice();
        limit(signal, 0.9, 0.05, RATE);
        expect(Array.from(signal)).toEqual(Array.from(before));
    });
});
