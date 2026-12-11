import { describe, expect, it } from 'vitest';
import { bassInkConfig } from './bassInkConfig';
import { createPresenceShaper } from './presenceShaper';

const DT = 1 / 60;

// A seeded random source, so the jitter is the same on every run.
function random(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 2 ** 32;
    };
}

// Presence like the hub's on a track with bass entries: 1 s troughs and 0.6 s bass notes, each frame jittered by
// +-0.05. Returns the raw values and the frames that are trough and peak.
function jitteryPresence(): { raw: number[]; trough: boolean[]; peakStarts: number[] } {
    const next = random(7);
    const raw: number[] = [];
    const trough: boolean[] = [];
    const peakStarts: number[] = [];
    for (let note = 0; note < 8; note++) {
        for (let i = 0; i < 60; i++) {
            raw.push(Math.max(0, 0.02 + (next() - 0.5) * 0.04));
            trough.push(true);
        }
        peakStarts.push(raw.length);
        for (let i = 0; i < 36; i++) {
            raw.push(0.6 + (next() - 0.5) * 0.1);
            trough.push(false);
        }
    }
    return { raw, trough, peakStarts };
}

const variation = (values: number[]): number => {
    let sum = 0;
    for (let i = 1; i < values.length; i++) sum += Math.abs(values[i] - values[i - 1]);
    return sum;
};

describe('createPresenceShaper', () => {
    it('keeps troughs flat at exactly 0, keeps each peak and cuts the frame-to-frame jitter by more than half', () => {
        const { raw, trough, peakStarts } = jitteryPresence();
        const shaper = createPresenceShaper();
        const shaped = raw.map((value) => shaper.step(value, DT));
        // Troughs: once the hold and the release have run out (0.7 s into a trough), exactly 0 every frame.
        for (let i = 0; i < shaped.length; i++) {
            const settled = i >= 42 && trough.slice(i - 42, i + 1).every(Boolean);
            if (settled) expect(shaped[i]).toBe(0);
        }
        // Peaks: within 0.1 s of a bass entry the shell sees at least 90% of the raw height.
        for (const start of peakStarts) {
            const rawPeak = Math.max(...raw.slice(start, start + 36));
            expect(Math.max(...shaped.slice(start, start + 6))).toBeGreaterThanOrEqual(0.9 * 0.6);
            expect(Math.max(...shaped.slice(start, start + 36))).toBeLessThanOrEqual(rawPeak + 1e-9);
        }
        expect(variation(shaped)).toBeLessThan(0.5 * variation(raw));
    });

    it('holds the top briefly and then falls along a smooth curve', () => {
        const shaper = createPresenceShaper();
        for (let i = 0; i < 30; i++) shaper.step(0.5, DT);
        const top = shaper.value;
        // Inside the hold a dip does not show.
        shaper.step(0.3, DT);
        expect(shaper.value).toBe(top);
        let previous = top;
        let previousDrop = Infinity;
        for (let i = 0; i < 20; i++) {
            const value = shaper.step(0.3, DT);
            expect(value).toBeLessThanOrEqual(previous);
            const drop = previous - value;
            // After the hold each fall is no bigger than the one before (no ripple).
            if (drop > 0 && previousDrop !== Infinity) expect(drop).toBeLessThanOrEqual(previousDrop + 1e-12);
            if (drop > 0) previousDrop = drop;
            previous = value;
        }
        expect(previous).toBeLessThan(top);
    });

    it('reads bad input as 0, ignores a bad dt, takes 0 time constants as instant and resets', () => {
        const shaper = createPresenceShaper();
        expect(shaper.step(Number.NaN, DT)).toBe(0);
        expect(shaper.step(0.5, Number.NaN)).toBe(0);
        expect(shaper.step(0.5, -1)).toBe(0);
        expect(shaper.step(2, DT)).toBeGreaterThan(0);
        expect(shaper.value).toBeLessThanOrEqual(1);
        shaper.reset();
        expect(shaper.value).toBe(0);
        const instant = createPresenceShaper({
            ...bassInkConfig.presenceShaper,
            attackSeconds: 0,
            holdSeconds: 0,
            releaseSeconds: 0,
        });
        expect(instant.step(0.5, DT)).toBe(0.5);
        expect(instant.step(0.3, DT)).toBe(0.3);
        expect(instant.step(0.01, DT)).toBe(0);
        // A presence under the floor with the default release still lands on exactly 0, never below.
        const falling = createPresenceShaper();
        for (let i = 0; i < 10; i++) falling.step(0.4, DT);
        let last = falling.value;
        for (let i = 0; i < 60; i++) last = falling.step(0.03, DT);
        expect(last).toBe(0);
    });
});
