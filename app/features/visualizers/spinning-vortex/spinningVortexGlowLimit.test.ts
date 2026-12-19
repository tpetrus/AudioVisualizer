import { describe, expect, it } from 'vitest';
import { KICK_GLOW_MAX } from './spinningVortexConfig';
import { limitEffectSum, limitFlash, limitKickGlow } from './spinningVortexGlowLimit';

describe('limitKickGlow', () => {
    it('keeps the kick glow within 0..0.12', () => {
        expect(KICK_GLOW_MAX).toBe(0.12);
        expect(limitKickGlow(0.05)).toBe(0.05);
        expect(limitKickGlow(5)).toBe(0.12);
        expect(limitKickGlow(-1)).toBe(0);
    });

    it('reads a non-finite value as 0', () => {
        expect(limitKickGlow(Number.NaN)).toBe(0);
        expect(limitKickGlow(Number.POSITIVE_INFINITY)).toBe(0);
    });
});

describe('limitFlash', () => {
    it('moves toward next by at most cap per call', () => {
        expect(limitFlash(0, 1, 0.25)).toBe(0.25);
        expect(limitFlash(1, 0, 0.25)).toBe(0.75);
        expect(limitFlash(0.5, 0.6, 0.25)).toBeCloseTo(0.6);
    });

    it('leaves a value unchanged when the cap covers its whole range', () => {
        for (const [prev, next] of [
            [0, 1],
            [1, 0],
            [0.3, 0.9],
        ]) {
            expect(limitFlash(prev, next, 1)).toBe(next);
        }
    });

    it('never goes below 0 and holds prev for a non-finite next', () => {
        expect(limitFlash(0.1, -3, 1)).toBe(0);
        expect(limitFlash(0.4, Number.NaN, 1)).toBe(0.4);
        expect(limitFlash(Number.NaN, 1, 0.5)).toBe(0.5);
        expect(limitFlash(0, 1, Number.NaN)).toBe(0);
    });

    it('bounds the change over a worst-case alternating sequence', () => {
        let value = 0;
        for (let i = 0; i < 120; i++) {
            const next = limitFlash(value, i % 2 === 0 ? 10 : -10, 0.2);
            expect(Math.abs(next - value)).toBeLessThanOrEqual(0.2 + 1e-12);
            value = next;
        }
    });
});

describe('limitEffectSum', () => {
    it('leaves parts that fit alone and returns 1', () => {
        const parts = [0.1, 0.2, 0.3];
        expect(limitEffectSum(parts, 1)).toBe(1);
        expect(parts).toEqual([0.1, 0.2, 0.3]);
    });

    it('scales parts in place to the cap, keeping their proportions', () => {
        const parts = new Float64Array([1, 2, 1]);
        expect(limitEffectSum(parts, 2)).toBe(0.5);
        expect(Array.from(parts)).toEqual([0.5, 1, 0.5]);
    });

    it('zeroes negative and non-finite parts before summing', () => {
        const parts = [Number.NaN, -1, 3, Number.POSITIVE_INFINITY];
        limitEffectSum(parts, 1.5);
        expect(parts).toEqual([0, 0, 1.5, 0]);
    });

    it('holds worst-case sums to the cap', () => {
        const parts = new Float32Array(4);
        for (let trial = 0; trial < 50; trial++) {
            for (let i = 0; i < parts.length; i++) parts[i] = ((trial * 7 + i * 13) % 11) * 0.9;
            limitEffectSum(parts, 0.75);
            const sum = parts.reduce((a, b) => a + b, 0);
            expect(sum).toBeLessThanOrEqual(0.75 + 1e-5);
        }
    });

    it('treats a negative or non-finite cap as 0', () => {
        const parts = [1, 1];
        expect(limitEffectSum(parts, -1)).toBe(0);
        expect(parts).toEqual([0, 0]);
    });
});
