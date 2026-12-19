import { describe, expect, it } from 'vitest';
import { COLUMNS_PATTERN, PatternBlend } from './patternBlend';

const DT = 1 / 60;
const sum = (values: Float32Array) => values.reduce((total, value) => total + value, 0);

describe('PatternBlend', () => {
    it('starts as plain columns, settled', () => {
        const blend = new PatternBlend();
        expect(Array.from(blend.weights)).toEqual([1, 0, 0, 0]);
        expect(blend.settled).toBe(true);
        expect(blend.leading).toBe(COLUMNS_PATTERN);
        blend.step(DT);
        expect(Array.from(blend.weights)).toEqual([1, 0, 0, 0]);
    });

    it('moves to the target in the given time and lands on exactly it', () => {
        const blend = new PatternBlend();
        blend.to(2, 2);
        expect(blend.headsTo(2)).toBe(true);
        for (let i = 0; i < 60; i++) blend.step(DT);
        expect(blend.weights[2]).toBeCloseTo(0.5, 5);
        expect(blend.settled).toBe(false);
        for (let i = 0; i < 62; i++) blend.step(DT);
        expect(Array.from(blend.weights)).toEqual([0, 0, 1, 0]);
        expect(blend.leading).toBe(2);
        expect(blend.settled).toBe(true);
    });

    it('never jumps, also when a new target arrives in the middle, and always sums to 1', () => {
        const blend = new PatternBlend();
        const before = new Float32Array(4);
        blend.to(1, 2);
        for (let i = 0; i < 300; i++) {
            if (i === 50) blend.to(3, 2);
            if (i === 90) blend.to(0, 2);
            before.set(blend.weights);
            blend.step(DT);
            blend.weights.forEach((weight, p) =>
                expect(Math.abs(weight - before[p])).toBeLessThanOrEqual(DT / 2 + 1e-6),
            );
            expect(sum(blend.weights)).toBeCloseTo(1, 5);
        }
        expect(Array.from(blend.weights)).toEqual([1, 0, 0, 0]);
    });

    it('takes a blend of no length as done on the next step', () => {
        const blend = new PatternBlend();
        blend.to(1, 0);
        blend.step(DT);
        expect(Array.from(blend.weights)).toEqual([0, 1, 0, 0]);
    });
});
