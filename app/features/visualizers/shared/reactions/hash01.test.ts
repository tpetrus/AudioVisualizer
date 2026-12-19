import { describe, expect, it } from 'vitest';
import { hash01 } from './hash01';

describe('hash01', () => {
    it('is deterministic, in [0, 1) and varies with every argument', () => {
        expect(hash01(3, 4, 5)).toBe(hash01(3, 4, 5));
        const values = new Set([hash01(3, 4, 5), hash01(4, 4, 5), hash01(3, 5, 5), hash01(3, 4, 6)]);
        expect(values.size).toBe(4);
        for (let i = 0; i < 1000; i++) {
            const value = hash01(i, 1, 2);
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThan(1);
        }
    });

    it('is roughly uniform', () => {
        let sum = 0;
        for (let i = 0; i < 10000; i++) {
            sum += hash01(i, 1, 1);
        }
        expect(sum / 10000).toBeCloseTo(0.5, 1);
    });
});
