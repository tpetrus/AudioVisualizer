import { describe, expect, it } from 'vitest';
import { cathedralBudgetFor, cathedralTargetSize } from './cathedralBudget';

describe('cathedralBudgetFor', () => {
    it('marches at half scale with about 96 steps on the full tier', () => {
        expect(cathedralBudgetFor({ tier: 'full' })).toEqual({ renderScale: 0.5, steps: 96 });
    });

    it('marches at a third with about 40 steps on the low tier', () => {
        expect(cathedralBudgetFor({ tier: 'low' })).toEqual({ renderScale: 0.33, steps: 40 });
    });
});

describe('cathedralTargetSize', () => {
    it('floors width and height times the pixel ratio times the scale', () => {
        const out = { width: 0, height: 0 };
        expect(cathedralTargetSize(801, 601, 2, 0.5, out)).toBe(out);
        expect(out).toEqual({ width: 801, height: 601 });
        cathedralTargetSize(800, 600, 1, 0.33, out);
        expect(out).toEqual({ width: 264, height: 198 });
    });

    it('is never smaller than one pixel', () => {
        const out = { width: 0, height: 0 };
        cathedralTargetSize(0, 1, 1, 0.33, out);
        expect(out).toEqual({ width: 1, height: 1 });
    });
});
