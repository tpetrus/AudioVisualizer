import { describe, expect, it } from 'vitest';
import { createVariantBlend, pickVariants } from './spinningVortexVariants';

describe('pickVariants', () => {
    it('shows variant count % 3 once the blend is over', () => {
        const out = createVariantBlend();
        pickVariants(4, 5, out);
        expect(out).toEqual({ from: 1, to: 1, mix: 0 });
        pickVariants(3, 1e3, out);
        expect(out).toEqual({ from: 0, to: 0, mix: 0 });
    });

    it('blends from the previous variant to the next over one second', () => {
        const out = createVariantBlend();
        pickVariants(2, 0, out);
        expect(out).toEqual({ from: 1, to: 2, mix: 0 });
        pickVariants(2, 0.5, out);
        expect(out.mix).toBeCloseTo(0.5);
        pickVariants(2, 0.99, out);
        expect(out.mix).toBeGreaterThan(0.99);
        pickVariants(2, 1, out);
        expect(out).toEqual({ from: 2, to: 2, mix: 0 });
    });

    it('wraps below zero, clamps a negative age and survives a bad count', () => {
        const out = createVariantBlend();
        pickVariants(0, 0, out);
        expect(out).toEqual({ from: 2, to: 0, mix: 0 });
        pickVariants(1, -3, out);
        expect(out.mix).toBe(0);
        pickVariants(Number.NaN, 0.2, out);
        expect(out.to).toBe(0);
    });
});
