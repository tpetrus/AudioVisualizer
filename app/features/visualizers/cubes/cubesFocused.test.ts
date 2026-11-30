import { describe, expect, it } from 'vitest';
import {
    CUBES_ACCENT_TINTS,
    createAccentTintState,
    stepAccentTint,
    stepCubesFocused,
    type FocusedResponse,
} from './cubesFocused';

const RESPONSE: FocusedResponse = { sensitivity: 0.6, smoothing: 0.85 };
const REST = { bassline: 0, kick: 0, snare: 0, hats: 0 };

function settle(layers: typeof REST, response = RESPONSE, columns = 20): Float32Array {
    const levels = new Float32Array(columns);
    for (let i = 0; i < 60; i++) stepCubesFocused(levels, layers, response);
    return levels;
}

describe('stepCubesFocused', () => {
    it('leaves every column at 0 at rest', () => {
        expect(Array.from(settle(REST))).toEqual(new Array(20).fill(0));
    });

    it('snaps a falling level to exactly 0 rather than decaying forever', () => {
        const levels = settle({ ...REST, bassline: 1 });
        for (let i = 0; i < 400; i++) stepCubesFocused(levels, REST, RESPONSE);
        expect(Array.from(levels)).toEqual(new Array(20).fill(0));
    });

    it('gives each layer its own run of columns, low to high', () => {
        const cases = [
            ['bassline', 0, 5],
            ['kick', 6, 10],
            ['snare', 11, 15],
            ['hats', 16, 19],
        ] as const;
        for (const [layer, first, last] of cases) {
            const levels = settle({ ...REST, [layer]: 1 });
            // The bassline, a kick or a snare also lifts the other columns; the hats stay in their own.
            const elsewhere = layer === 'bassline' ? 0.6 : layer === 'hats' ? 0 : 0.5;
            for (let column = 0; column < 20; column++) {
                // A group's edge may sit at the spread; its middle rises above it.
                if (column >= first && column <= last) expect(levels[column]).toBeGreaterThanOrEqual(elsewhere - 1e-6);
                else expect(levels[column]).toBeCloseTo(elsewhere, 5);
            }
            expect(levels[Math.round((first + last) / 2)]).toBeGreaterThan(elsewhere);
        }
    });

    it('lifts every column by a share of the louder drum hit, and the group above it', () => {
        const levels = settle({ ...REST, kick: 0.5 });
        expect(levels[0]).toBeCloseTo(0.25, 5);
        expect(levels[19]).toBeCloseTo(0.25, 5);
        expect(levels[8]).toBeGreaterThan(0.25);
        expect(settle({ ...REST, hats: 1 })[0]).toBe(0);
    });

    it('lifts the whole skyline with the bassline, more than with a drum hit, without adding the two', () => {
        const bass = settle({ ...REST, bassline: 1 });
        expect(bass[19]).toBeCloseTo(0.6, 5);
        expect(bass[2]).toBeGreaterThan(bass[19]);
        expect(settle({ ...REST, bassline: 1, kick: 1 })[19]).toBeCloseTo(0.6, 5);
        expect(settle({ ...REST, bassline: 0.5, kick: 1 })[19]).toBeCloseTo(0.5, 5);
    });

    it('shapes a group as a hill, not a flat block', () => {
        const levels = settle({ ...REST, snare: 1 });
        // Columns 11..15: the middle one is the highest, the edges lower.
        expect(levels[13]).toBeGreaterThan(levels[11]);
        expect(levels[13]).toBeGreaterThan(levels[15]);
    });

    it('scales with Sensitivity and clamps at 1', () => {
        const low = settle({ ...REST, bassline: 0.5 }, { ...RESPONSE, sensitivity: 0.3 });
        const high = settle({ ...REST, bassline: 0.5 }, { ...RESPONSE, sensitivity: 1.2 });
        expect(high[2]).toBeGreaterThan(low[2]);
        const loud = settle({ ...REST, bassline: 1 }, { ...RESPONSE, sensitivity: 2 });
        expect(Math.max(...loud)).toBeLessThanOrEqual(1);
    });

    it('rises fast and falls by Smoothing, scaled down because the layers already fall on their own', () => {
        const levels = new Float32Array(20);
        stepCubesFocused(levels, { ...REST, bassline: 1 }, RESPONSE);
        const risen = levels[2];
        // 60% of the way up in one frame.
        expect(risen).toBeGreaterThan(0.3);
        stepCubesFocused(levels, REST, RESPONSE);
        // RESPONSE's Smoothing 0.85 times the focused scale 0.6.
        expect(levels[2]).toBeCloseTo(risen * 0.85 * 0.6, 5);
        const slow = new Float32Array(20).fill(0.8);
        const quick = new Float32Array(20).fill(0.8);
        stepCubesFocused(slow, REST, { ...RESPONSE, smoothing: 0.95 });
        stepCubesFocused(quick, REST, { ...RESPONSE, smoothing: 0.5 });
        expect(slow[0]).toBeGreaterThan(quick[0]);
    });

    it('works in place on the levels it is given', () => {
        const levels = new Float32Array(20);
        const before = levels.buffer;
        stepCubesFocused(levels, { ...REST, kick: 1 }, RESPONSE);
        expect(levels.buffer).toBe(before);
    });

    it('does not read lead, brightness or the dominant layer: extra fields change no height', () => {
        const base = { ...REST, bassline: 0.7, kick: 0.4 };
        const a = settle(base);
        const b = settle({ ...base, lead: 1, brightness: 1, dominant: 2 } as typeof base);
        expect(Array.from(b)).toEqual(Array.from(a));
    });

    it('treats a NaN or infinite layer as 0 and stays within 0..1', () => {
        const levels = settle({ bassline: Number.NaN, kick: Number.POSITIVE_INFINITY, snare: -1, hats: 0.5 });
        for (const level of levels) {
            expect(Number.isFinite(level)).toBe(true);
            expect(level).toBeGreaterThanOrEqual(0);
            expect(level).toBeLessThanOrEqual(1);
        }
    });
});

describe('stepAccentTint', () => {
    it('starts with no tint and keeps none while nothing is dominant', () => {
        const state = createAccentTintState();
        stepAccentTint(state, -1, 0.016);
        expect(state.mix).toBe(0);
    });

    it('treats a step that is not finite as no time, so the mix never becomes NaN', () => {
        const state = createAccentTintState();
        stepAccentTint(state, 1, 0.016);
        const mix = state.mix;
        stepAccentTint(state, 1, Number.NaN);
        stepAccentTint(state, 1, Infinity);
        expect(state.mix).toBe(mix);
        stepAccentTint(state, -1, Number.NaN);
        expect(Number.isNaN(state.mix)).toBe(false);
    });

    it('eases a dominant layer in, up to a cap, in its own style', () => {
        const state = createAccentTintState();
        stepAccentTint(state, 1, 0.016);
        expect(state.index).toBe(1);
        expect(state.mix).toBeGreaterThan(0);
        for (let i = 0; i < 600; i++) stepAccentTint(state, 1, 0.016);
        expect(state.mix).toBeCloseTo(0.4, 5);
    });

    it('fades the old tint out before another layer takes over', () => {
        const state = createAccentTintState();
        for (let i = 0; i < 600; i++) stepAccentTint(state, 0, 0.016);
        stepAccentTint(state, 2, 0.016);
        expect(state.index).toBe(0);
        expect(state.mix).toBeLessThan(0.4);
        for (let i = 0; i < 600; i++) stepAccentTint(state, 2, 0.016);
        expect(state.index).toBe(2);
        expect(state.mix).toBeCloseTo(0.4, 5);
    });

    it('fades out when nothing is dominant and ignores an index with no style', () => {
        const state = createAccentTintState();
        for (let i = 0; i < 600; i++) stepAccentTint(state, 0, 0.016);
        for (let i = 0; i < 600; i++) stepAccentTint(state, -1, 0.016);
        expect(state.mix).toBe(0);
        stepAccentTint(state, CUBES_ACCENT_TINTS.length, 0.016);
        expect(state.mix).toBe(0);
    });

    it('clamps a long frame so the color cannot jump', () => {
        const state = createAccentTintState();
        stepAccentTint(state, 0, 5);
        expect(state.mix).toBeCloseTo(0.08, 5);
    });
});
