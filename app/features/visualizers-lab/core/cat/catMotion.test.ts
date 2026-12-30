import { describe, expect, it } from 'vitest';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { beatFraction, beatJiggle, clamp01, fitDistance, idleSway, smooth01, transitionEnvelope } from './catMotion';

const BAD = [NaN, Infinity, -Infinity];

describe('transitionEnvelope', () => {
    const at = (age: number) => transitionEnvelope(age, 0.5, 1, 2);

    it('rises, holds and falls', () => {
        expect(at(0)).toBe(0);
        expect(at(0.25)).toBeCloseTo(0.5);
        expect(at(0.5)).toBe(1);
        expect(at(1.4)).toBe(1);
        expect(at(2.5)).toBeCloseTo(0.5);
        expect(at(3.5)).toBe(0);
    });

    it('is 0 before the first transition', () => {
        expect(at(SIGNAL_NEVER)).toBe(0);
        expect(at(-1)).toBe(0);
    });

    it('jumps straight to the hold without an attack', () => {
        expect(transitionEnvelope(0, 0, 1, 1)).toBe(1);
    });

    it('stays finite for bad input', () => {
        for (const bad of BAD) {
            expect(at(bad)).toBe(0);
            expect(Number.isFinite(transitionEnvelope(0.1, bad, bad, bad))).toBe(true);
        }
    });
});

describe('beatJiggle', () => {
    it('is 0 on the beat, moves within it and scales with the amount', () => {
        expect(beatJiggle(12, 1)).toBeCloseTo(0);
        expect(beatJiggle(12.1, 1)).toBeGreaterThan(0.3);
        expect(beatJiggle(12.1, 2)).toBeCloseTo(2 * beatJiggle(12.1, 1));
        expect(beatJiggle(12.1, 0)).toBe(0);
    });

    it('does not jump across a beat, even far into a song', () => {
        expect(Math.abs(beatJiggle(9999.999, 1) - beatJiggle(10000.001, 1))).toBeLessThan(0.03);
    });

    it('stays finite for bad input', () => {
        for (const bad of BAD) {
            expect(Number.isFinite(beatJiggle(bad, 1))).toBe(true);
            expect(Number.isFinite(beatJiggle(0.3, bad))).toBe(true);
        }
    });
});

describe('idleSway', () => {
    it('stays in -1..1, moves slowly and differs by seed', () => {
        for (let t = 0; t < 120; t += 0.1) {
            expect(Math.abs(idleSway(t, 3))).toBeLessThanOrEqual(1);
            expect(Math.abs(idleSway(t + 1 / 60, 3) - idleSway(t, 3))).toBeLessThan(0.03);
        }
        expect(idleSway(5, 1)).not.toBeCloseTo(idleSway(5, 2));
    });

    it('stays finite for bad input', () => {
        for (const bad of BAD) {
            expect(Number.isFinite(idleSway(bad, 1))).toBe(true);
            expect(Number.isFinite(idleSway(1, bad))).toBe(true);
        }
    });
});

describe('fitDistance', () => {
    it('fits the height on a wide canvas and the width on a narrow one', () => {
        expect(fitDistance(2, 2, 90, 2)).toBeCloseTo(1);
        expect(fitDistance(2, 2, 90, 0.5)).toBeCloseTo(2);
    });

    it('stays finite and positive for bad input', () => {
        for (const bad of [...BAD, 0]) {
            for (const distance of [
                fitDistance(2, 2, bad, 1),
                fitDistance(2, 2, 50, bad),
                fitDistance(bad, 2, 50, 1),
                fitDistance(2, bad, 50, 1),
            ]) {
                expect(Number.isFinite(distance)).toBe(true);
                expect(distance).toBeGreaterThan(0);
            }
        }
    });
});

describe('small helpers', () => {
    it('clamp, smooth and wrap', () => {
        expect(clamp01(2)).toBe(1);
        expect(clamp01(NaN)).toBe(0);
        expect(smooth01(0.5)).toBe(0.5);
        expect(beatFraction(7.25)).toBe(0.25);
        expect(beatFraction(NaN)).toBe(0);
    });
});
