import { describe, expect, it } from 'vitest';
import { nightEyesBudgetFor } from './nightEyesBudget';

describe('nightEyesBudgetFor', () => {
    it('caps the crowd lower on a software rasterizer', () => {
        expect(nightEyesBudgetFor({ tier: 'full' }).maxCats).toBe(48);
        expect(nightEyesBudgetFor({ tier: 'low' }).maxCats).toBeLessThan(48);
    });
});
