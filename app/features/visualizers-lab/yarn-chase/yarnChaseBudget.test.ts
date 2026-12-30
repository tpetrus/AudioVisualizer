import { describe, expect, it } from 'vitest';
import { yarnChaseBudgetFor } from './yarnChaseBudget';

describe('yarnChaseBudgetFor', () => {
    it('uses fewer segments and no shadow on the low tier', () => {
        const full = yarnChaseBudgetFor({ tier: 'full' });
        const low = yarnChaseBudgetFor({ tier: 'low' });
        expect(low.segments).toBeLessThan(full.segments);
        expect(full.shadow).toBe(true);
        expect(low.shadow).toBe(false);
    });
});
