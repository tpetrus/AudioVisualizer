import { describe, expect, it } from 'vitest';
import { mercuryFoundryBudgetFor } from './mercuryFoundryBudget';

describe('mercuryFoundryBudgetFor', () => {
    it('uses a dense sphere on the full tier', () => {
        expect(mercuryFoundryBudgetFor({ tier: 'full' }).detail).toBe(48);
    });

    it('uses a light sphere and fewer glint cells on the low tier', () => {
        const low = mercuryFoundryBudgetFor({ tier: 'low' });
        const full = mercuryFoundryBudgetFor({ tier: 'full' });
        expect(low.detail).toBe(12);
        expect(low.glintCells).toBeLessThan(full.glintCells);
    });
});
