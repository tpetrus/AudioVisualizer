import { describe, expect, it } from 'vitest';
import { layoutNightEyes, nightEyesCovers, nightEyesFrame } from './nightEyesLayout';

describe('nightEyesFrame', () => {
    it('keeps the area and follows the aspect ratio within limits', () => {
        expect(nightEyesFrame(16 / 9)).toEqual({ width: 16, height: 9 });
        for (const aspect of [0.2, 0.5625, 1, 21 / 9, 5, 0, NaN, Infinity]) {
            const { width, height } = nightEyesFrame(aspect);
            expect(width * height).toBeCloseTo(144, 6);
            expect(width / height).toBeGreaterThanOrEqual(0.45 - 1e-9);
            expect(width / height).toBeLessThanOrEqual(2.4 + 1e-9);
        }
    });
});

describe('layoutNightEyes', () => {
    it.each([0.45, 0.56, 1, 4 / 3, 16 / 9, 21 / 9])('hides nobody behind a nearer head at aspect %f', (aspect) => {
        const cats = layoutNightEyes(aspect, 48);
        const { width, height } = nightEyesFrame(aspect);
        expect(cats).toHaveLength(48);
        for (const [i, a] of cats.entries()) {
            expect(Math.abs(a.x)).toBeLessThan(width / 2);
            expect(Math.abs(a.y)).toBeLessThan(height / 2);
            for (const b of cats.slice(i + 1)) {
                const [near, far] = a.depth > b.depth ? [a, b] : [b, a];
                expect(nightEyesCovers(near, far)).toBe(false);
            }
        }
    });

    it('is the same every time, and a smaller crowd is its prefix', () => {
        const all = layoutNightEyes(1.6, 48);
        expect(layoutNightEyes(1.6, 48)).toEqual(all);
        expect(layoutNightEyes(1.6, 20)).toEqual(all.slice(0, 20));
    });

    it('puts the large cats near, with the late cat largest and one odd-eyed cat', () => {
        const cats = layoutNightEyes(16 / 9, 48);
        const bySize = [...cats].sort((a, b) => b.size - a.size);
        expect(bySize[0]).toBe(cats[0]);
        expect(bySize[0].depth).toBeGreaterThan(bySize[47].depth);
        expect(cats.filter((cat) => cat.eyes === 3)).toHaveLength(1);
        expect(cats.filter((cat) => cat.size < 0.6).length).toBeGreaterThan(24);
    });

    it('spreads a small crowd over both halves of the frame', () => {
        const cats = layoutNightEyes(16 / 9, 12);
        for (const [sx, sy] of [
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
        ]) {
            expect(cats.some((cat) => cat.x * sx > 0 && cat.y * sy > 0)).toBe(true);
        }
    });
});
