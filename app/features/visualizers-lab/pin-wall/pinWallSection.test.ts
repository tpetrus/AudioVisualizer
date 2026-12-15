import { describe, expect, it } from 'vitest';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { beatSecondsFor, patternForSection, sectionState, type SectionState } from './pinWallSection';

describe('patternForSection', () => {
    it('cycles ridge, spiral, tiles, rings by count modulo 4', () => {
        expect([0, 1, 2, 3, 4, 5].map(patternForSection)).toEqual([0, 1, 2, 3, 0, 1]);
        expect(patternForSection(-1)).toBe(3);
    });
});

describe('beatSecondsFor', () => {
    it('uses half a second without a tempo and clamps absurd tempos', () => {
        expect(beatSecondsFor(0)).toBe(0.5);
        expect(beatSecondsFor(120)).toBeCloseTo(0.5);
        expect(beatSecondsFor(400)).toBe(0.3);
        expect(beatSecondsFor(20)).toBe(1.2);
    });
});

describe('sectionState', () => {
    const out: SectionState = { pattern: 0, amount: 0 };
    it('shows the current pattern fully raised before any change', () => {
        sectionState(2, SIGNAL_NEVER, 0.5, out);
        expect(out).toEqual({ pattern: 2, amount: 1 });
    });
    it('retracts the old pattern during the first beat', () => {
        sectionState(2, 0, 0.5, out);
        expect(out.pattern).toBe(1);
        expect(out.amount).toBe(1);
        sectionState(2, 0.25, 0.5, out);
        expect(out.pattern).toBe(1);
        expect(out.amount).toBeCloseTo(0.5);
    });
    it('raises the new pattern during the second beat and holds it', () => {
        sectionState(2, 0.5, 0.5, out);
        expect(out).toEqual({ pattern: 2, amount: 0 });
        sectionState(2, 0.75, 0.5, out);
        expect(out.amount).toBeCloseTo(0.5);
        sectionState(2, 5, 0.5, out);
        expect(out.amount).toBe(1);
    });
});
