import { describe, expect, it } from 'vitest';
import { tidepoolLoomBudget } from './tidepoolLoomBudget';

describe('tidepoolLoomBudget', () => {
    it('maps the full tier to 256 cells and 20 iterations', () => {
        expect(tidepoolLoomBudget({ tier: 'full', halfFloat: true, float: true }, false)).toEqual({
            grid: 256,
            jacobi: 20,
            useFloat: false,
        });
    });

    it('maps the low tier to 128 cells and 8 iterations', () => {
        expect(tidepoolLoomBudget({ tier: 'low', halfFloat: true, float: false }, true)).toEqual({
            grid: 128,
            jacobi: 8,
            useFloat: false,
        });
    });

    it('uses float targets only when drawable and linearly filterable', () => {
        expect(tidepoolLoomBudget({ tier: 'full', halfFloat: true, float: true }, true).useFloat).toBe(true);
        expect(tidepoolLoomBudget({ tier: 'full', halfFloat: true, float: true }, false).useFloat).toBe(false);
    });
});
