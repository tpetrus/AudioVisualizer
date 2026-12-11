import { describe, expect, it } from 'vitest';
import { pinWallBudgetFor } from './pinWallBudget';

describe('pinWallBudgetFor', () => {
    it('gives the full tier about 6000 pins', () => {
        const b = pinWallBudgetFor({ tier: 'full', halfFloat: true, float: true });
        expect(b.cols * b.rows).toBe(6144);
    });
    it('gives the low tier about 2500 pins and thinner geometry', () => {
        const low = pinWallBudgetFor({ tier: 'low', halfFloat: false, float: false });
        const full = pinWallBudgetFor({ tier: 'full', halfFloat: true, float: true });
        expect(low.cols * low.rows).toBe(2560);
        expect(low.radialSegments).toBeLessThan(full.radialSegments);
    });
});
