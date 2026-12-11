import { describe, expect, it } from 'vitest';
import { coverScale } from './tidepoolLoomView';

describe('coverScale', () => {
    it('shows a horizontal band of the pool on a wide canvas', () => {
        const out = { x: 0, y: 0 };
        expect(coverScale(800, 400, out)).toBe(out);
        expect(out).toEqual({ x: 1, y: 0.5 });
    });

    it('shows a vertical band on a tall canvas', () => {
        const out = { x: 0, y: 0 };
        coverScale(300, 600, out);
        expect(out).toEqual({ x: 0.5, y: 1 });
    });

    it('shows the whole pool on a square or empty canvas', () => {
        const out = { x: 0, y: 0 };
        coverScale(500, 500, out);
        expect(out).toEqual({ x: 1, y: 1 });
        coverScale(0, 0, out);
        expect(out).toEqual({ x: 1, y: 1 });
    });
});
