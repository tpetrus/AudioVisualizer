import { describe, expect, it } from 'vitest';
import { resolveTier, spinningVortexBudgetFor, stepDownTier, spinningVortexTargetSize } from './spinningVortexBudget';

describe('spinningVortexBudgetFor', () => {
    it('marches at half scale with about 96 steps on the full tier', () => {
        expect(spinningVortexBudgetFor('full')).toEqual({ renderScale: 0.5, steps: 96 });
    });

    it('marches at 0.42 with 72 steps on the medium tier', () => {
        expect(spinningVortexBudgetFor('medium')).toEqual({ renderScale: 0.42, steps: 72 });
    });

    it('marches at a third with about 40 steps on the low tier', () => {
        expect(spinningVortexBudgetFor('low')).toEqual({ renderScale: 0.33, steps: 40 });
    });
});

describe('resolveTier', () => {
    it('follows the device on auto', () => {
        expect(resolveTier('auto', true)).toBe('low');
        expect(resolveTier('auto', false)).toBe('full');
    });

    it('forces the tier with low and high, whatever the device', () => {
        expect(resolveTier('low', false)).toBe('low');
        expect(resolveTier('high', true)).toBe('full');
    });

    it('treats an unknown value as auto', () => {
        expect(resolveTier('nonsense', true)).toBe('low');
        expect(resolveTier('nonsense', false)).toBe('full');
    });
});

describe('spinningVortexTargetSize', () => {
    it('floors width and height times the pixel ratio times the scale', () => {
        const out = { width: 0, height: 0 };
        expect(spinningVortexTargetSize(801, 601, 2, 0.5, out)).toBe(out);
        expect(out).toEqual({ width: 801, height: 601 });
        spinningVortexTargetSize(800, 600, 1, 0.33, out);
        expect(out).toEqual({ width: 264, height: 198 });
    });

    it('is never smaller than one pixel', () => {
        const out = { width: 0, height: 0 };
        spinningVortexTargetSize(0, 1, 1, 0.33, out);
        expect(out).toEqual({ width: 1, height: 1 });
    });
});

describe('stepDownTier', () => {
    it('steps full down to medium and leaves the others', () => {
        expect(stepDownTier('full')).toBe('medium');
        expect(stepDownTier('medium')).toBe('medium');
        expect(stepDownTier('low')).toBe('low');
    });

    it('is never reached by resolveTier, which does not return medium', () => {
        for (const quality of ['auto', 'low', 'high', 'x']) {
            for (const software of [true, false]) expect(resolveTier(quality, software)).not.toBe('medium');
        }
    });
});
