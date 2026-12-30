import { describe, expect, it } from 'vitest';
import { createPinGrid } from './pinWallField';
import { PIN_WALL_SHAPE_COUNT, shapeField, shapeHeight, shockwaveConfig, writeShockwave } from './pinWallShapes';

const grid = createPinGrid(41, 25);
const field = (index: number, blend: number, turn: number) =>
    Float32Array.from({ length: grid.count }, (_, i) => shapeField(index, blend, turn, grid, i));
const largestStep = (a: Float32Array, b: Float32Array) =>
    a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0);

describe('shapeHeight', () => {
    it.each([0, 1, 2, 3])('shape %s stays in 0..1, uses the range and lies flat at the apex', (shape) => {
        const heights = Array.from({ length: grid.count }, (_, i) => shapeHeight(shape, grid, i, 0.3));
        expect(Math.min(...heights)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...heights)).toBeLessThanOrEqual(1);
        expect(Math.max(...heights)).toBeGreaterThan(0.6);
        expect(heights[(grid.count - 1) / 2]).toBe(0);
    });

    it('gives four different sculptures', () => {
        for (let a = 0; a < PIN_WALL_SHAPE_COUNT; a++) {
            for (let b = a + 1; b < PIN_WALL_SHAPE_COUNT; b++) {
                expect(largestStep(field(a, 0, 0), field(b, 0, 0))).toBeGreaterThan(0.5);
            }
        }
    });

    it('comes back to itself after a whole turn and moves smoothly on the way', () => {
        for (let shape = 0; shape < PIN_WALL_SHAPE_COUNT; shape++) {
            expect(largestStep(field(shape, 0, 0.2), field(shape, 0, 1.2))).toBeLessThan(1e-4);
            // More than the pace covers in one frame at its fastest (0.3 cycles a second).
            expect(largestStep(field(shape, 0, 0.2), field(shape, 0, 0.205))).toBeLessThan(0.05);
        }
    });
});

describe('shapeField (AC6)', () => {
    it('turns one shape into the next with no step at either end', () => {
        for (let index = 0; index < PIN_WALL_SHAPE_COUNT; index++) {
            const next = (index + 1) % PIN_WALL_SHAPE_COUNT;
            expect(field(index, 1, 0.4)).toEqual(field(next, 0, 0.4));
            expect(largestStep(field(index, 0, 0.4), field(index, 0.02, 0.4))).toBeLessThanOrEqual(0.021);
        }
    });
});

describe('writeShockwave', () => {
    const size = 129;
    const at = (age: number, strength = 1) => {
        const profile = new Float32Array(size);
        return { live: writeShockwave(profile, age, strength), profile };
    };
    const crest = (profile: Float32Array) => profile.indexOf(Math.max(...profile)) / (size - 1);

    it('runs from the apex to the rim in about a second, then is gone', () => {
        const { speed, lead } = shockwaveConfig;
        const first = crest(at(0.35).profile);
        const later = crest(at(0.7).profile);
        expect(first).toBeLessThan(0.3);
        expect(later - first).toBeCloseTo(0.35 * speed, 1);
        expect(crest(at((1 + lead) / speed).profile)).toBeCloseTo(1, 1);
        expect((1 + lead) / speed).toBeLessThan(1.1);
        expect(at(2).live).toBe(false);
        expect(at(1000).live).toBe(false);
    });

    it('rises out of the apex instead of jumping, and scales with its strength', () => {
        expect(Math.max(...at(0).profile)).toBeLessThan(0.03);
        expect(Math.max(...at(0.6, 0.35).profile)).toBeCloseTo(Math.max(...at(0.6).profile) * 0.35, 5);
        expect(Math.min(...at(0.8).profile)).toBeLessThan(-0.2);
    });

    it('is not there without a strength or before it starts', () => {
        expect(at(0.5, 0).live).toBe(false);
        expect(at(-1).live).toBe(false);
    });
});
