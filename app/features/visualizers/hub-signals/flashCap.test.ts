import { describe, expect, it } from 'vitest';
import { FlashCap } from './flashCap';

describe('FlashCap', () => {
    it('grants at most maxPerSecond flashes in any one-second window', () => {
        const cap = new FlashCap(3);

        expect([0, 0.1, 0.2, 0.3].map((t) => cap.request(1, t))).toEqual([1, 1, 1, 0]);
        // The first grant leaves the window exactly one second later.
        expect(cap.request(1, 0.99)).toBe(0);
        expect(cap.request(0.5, 1)).toBe(0.5);
    });

    it('clamps the strength and spends no slot on a zero or invalid request', () => {
        const cap = new FlashCap(1);

        expect(cap.request(0, 0)).toBe(0);
        expect(cap.request(Number.NaN, 0)).toBe(0);
        expect(cap.request(1, Number.POSITIVE_INFINITY)).toBe(0);
        expect(cap.request(-1, 0)).toBe(0);
        expect(cap.request(4, 0)).toBe(1);
        expect(cap.remaining(0.5)).toBe(0);
    });

    it('reports the grants left and forgets them on reset', () => {
        const cap = new FlashCap(3);
        cap.request(1, 0);
        cap.request(1, 0.5);

        expect(cap.remaining(0.6)).toBe(1);
        expect(cap.remaining(1.2)).toBe(2);
        expect(cap.remaining(Number.NaN)).toBe(2);
        cap.reset();
        expect(cap.remaining(1.2)).toBe(3);
    });

    it('allows at least one flash per second', () => {
        const cap = new FlashCap(0);

        expect(cap.request(1, 0)).toBe(1);
        expect(cap.request(1, 0.5)).toBe(0);
    });
});
