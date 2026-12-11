import { describe, expect, it } from 'vitest';
import { lissajous } from './tidepoolLoomPath';

describe('lissajous', () => {
    it('writes into and returns the given object', () => {
        const out = { x: 0, y: 0 };
        expect(lissajous(1, out)).toBe(out);
    });

    it('stays inside the pool with a margin for every t', () => {
        const out = { x: 0, y: 0 };
        for (let t = 0; t < 60; t += 0.01) {
            lissajous(t, out);
            expect(out.x).toBeGreaterThan(0.1);
            expect(out.x).toBeLessThan(0.9);
            expect(out.y).toBeGreaterThan(0.1);
            expect(out.y).toBeLessThan(0.9);
        }
    });

    it('starts at the known point and moves', () => {
        const a = { x: 0, y: 0 };
        const b = { x: 0, y: 0 };
        lissajous(0, a);
        expect(a.y).toBeCloseTo(0.5);
        expect(a.x).toBeCloseTo(0.5 + 0.36 * Math.sin(0.5));
        lissajous(0.5, b);
        expect(b.x === a.x && b.y === a.y).toBe(false);
    });

    it('is periodic with period 2 pi', () => {
        const a = { x: 0, y: 0 };
        const b = { x: 0, y: 0 };
        lissajous(0.7, a);
        lissajous(0.7 + 2 * Math.PI, b);
        expect(b.x).toBeCloseTo(a.x);
        expect(b.y).toBeCloseTo(a.y);
    });
});
