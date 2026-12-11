import { describe, expect, it } from 'vitest';
import { estimateHz, lowBandOnsets, lowPass, MAX_SNAP_SECONDS, snapTaps, snapWindowSeconds } from './lowBand';

const RATE = 8000;

// A 60 Hz kick-like burst at each time, silence elsewhere.
function kickTrack(times: number[], seconds: number): Float32Array {
    const samples = new Float32Array(Math.floor(seconds * RATE));
    for (const time of times) {
        const start = Math.floor(time * RATE);
        for (let i = 0; i < 0.12 * RATE && start + i < samples.length; i++) {
            samples[start + i] = Math.sin((2 * Math.PI * 60 * i) / RATE) * Math.exp(-i / (0.04 * RATE));
        }
    }
    return samples;
}

describe('lowBandOnsets', () => {
    it('finds the onset of each low burst within a few milliseconds', () => {
        const onsets = lowBandOnsets(kickTrack([0.5, 1.0, 1.5, 2.0], 2.5), RATE);
        for (const expected of [0.5, 1.0, 1.5, 2.0]) {
            expect(onsets.some((onset) => Math.abs(onset - expected) < 0.015)).toBe(true);
        }
    });

    it('finds nothing in silence or in a too-short signal', () => {
        expect(lowBandOnsets(new Float32Array(RATE), RATE)).toEqual([]);
        expect(lowBandOnsets(new Float32Array(10), RATE)).toEqual([]);
    });
});

describe('snapping', () => {
    it('moves taps within the window, leaves others, and counts the moves', () => {
        const result = snapTaps([0.51, 1.2, 1.52], [0.5, 1.5], 0.04);
        expect(result.times).toEqual([0.5, 1.2, 1.5]);
        expect(result.snapped).toBe(3 - 1);
    });

    it('merges two taps that land on one onset', () => {
        expect(snapTaps([0.49, 0.51], [0.5], 0.04).times).toEqual([0.5]);
    });

    it('bounds the window by the noise floor between 20 and 60 ms', () => {
        expect(snapWindowSeconds(2)).toBe(0.02);
        expect(snapWindowSeconds(10)).toBeCloseTo(0.03);
        expect(snapWindowSeconds(500)).toBe(MAX_SNAP_SECONDS);
    });
});

describe('estimateHz', () => {
    const tone = (hz: number, seconds: number) => {
        const samples = new Float32Array(Math.floor(seconds * RATE));
        for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((2 * Math.PI * hz * i) / RATE);
        return samples;
    };

    it('estimates a steady bass tone to within a few percent', () => {
        const low = lowPass(tone(55, 1.5), RATE, 150);
        const hz = estimateHz(low, RATE, 0.2);
        expect(hz).toBeGreaterThan(55 * 0.96);
        expect(hz).toBeLessThan(55 * 1.04);
    });

    it('gives up on silence, on noise and near the end of the audio', () => {
        expect(estimateHz(new Float32Array(2 * RATE), RATE, 0.2)).toBeUndefined();
        let seed = 1;
        const noise = new Float32Array(2 * RATE).map(() => {
            seed = (seed * 1664525 + 1013904223) % 4294967296;
            return seed / 4294967296 - 0.5;
        });
        expect(estimateHz(noise, RATE, 0.2)).toBeUndefined();
        expect(estimateHz(tone(55, 1), RATE, 0.95)).toBeUndefined();
    });
});
