import { describe, expect, it } from 'vitest';
import { auroraCurtainConfig } from './auroraCurtainConfig';
import { AuroraTints, finiteOr } from './auroraTints';

describe('finiteOr', () => {
    it('keeps finite numbers and replaces the rest', () => {
        expect(finiteOr(2, 1)).toBe(2);
        expect(finiteOr(Number.NaN, 1)).toBe(1);
        expect(finiteOr(Infinity, 3)).toBe(3);
    });
});

describe('AuroraTints', () => {
    it('starts on the rest tint and ignores apply until a palette arrives', () => {
        const tints = new AuroraTints();
        tints.apply(0.5);
        for (const c of tints.shown) expect(c.r).toBeCloseTo(auroraCurtainConfig.restTint, 5);
    });

    it('desaturates by the vividness and puts the middle tint halfway', () => {
        const tints = new AuroraTints();
        tints.setPalette({ core: [1, 0, 0], edge: [0, 0, 1] });
        tints.apply(0);
        const keep = 1 - auroraCurtainConfig.desaturation;
        const luma = 0.2126;
        expect(tints.shown[0].r).toBeCloseTo(luma + (1 - luma) * keep, 5);
        expect(tints.shown[1].r).toBeCloseTo((tints.shown[0].r + tints.shown[2].r) / 2, 5);
        tints.apply(1);
        expect(tints.shown[0].r).toBeGreaterThan(luma + (1 - luma) * keep);
    });

    it('sanitizes palette values', () => {
        const tints = new AuroraTints();
        tints.setPalette({ core: [Number.NaN, -1, 2], edge: [0, 0, 0] });
        tints.apply(1);
        for (const c of tints.shown) {
            expect(Number.isFinite(c.r + c.g + c.b)).toBe(true);
            expect(c.g).toBeGreaterThanOrEqual(0);
        }
    });

    it('freezes the shown tints as the fade source when the mix falls', () => {
        const tints = new AuroraTints();
        tints.setPalette({ core: [1, 0, 0], edge: [0, 0, 1] });
        tints.apply(1);
        expect(tints.advance(1)).toBe(1);
        const before = tints.shown[0].clone();
        tints.setPalette({ core: [0, 1, 0], edge: [0, 1, 0] });
        tints.apply(1);
        expect(tints.advance(0)).toBe(0);
        expect(tints.previous[0].r).toBeCloseTo(before.r, 5);
        expect(tints.advance(Number.NaN)).toBe(1);
    });
});
