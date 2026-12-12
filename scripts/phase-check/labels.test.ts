import { describe, expect, it } from 'vitest';
import type { SectionSpan } from '../ground-truth/bassSidecarTypes';
import { dropStarts, mapSections, phaseAt } from './labels';

const span = (start: number, end: number, kind: SectionSpan['kind']): SectionSpan => ({ start, end, kind });

describe('mapSections (D10)', () => {
    it('maps build, drop and groove, and splits breakdowns by whether a peak came before', () => {
        const mapped = mapSections([
            span(0, 5, 'breakdown'),
            span(5, 10, 'build'),
            span(10, 20, 'drop'),
            span(20, 25, 'breakdown'),
            span(25, 30, 'groove'),
        ]);
        expect(mapped.map((m) => m.phase)).toEqual([0, 1, 2, 3, 2]);
    });

    it('merges adjacent spans of one phase and sorts its input', () => {
        const mapped = mapSections([span(12, 20, 'drop'), span(10, 12, 'drop'), span(0, 10, 'groove')]);
        expect(mapped).toEqual([{ start: 0, end: 20, phase: 2 }]);
    });

    it('keeps a gap between spans of one phase apart', () => {
        const mapped = mapSections([span(0, 5, 'groove'), span(8, 10, 'groove')]);
        expect(mapped).toHaveLength(2);
    });

    it('reads a breakdown with a build before any peak as warm-up', () => {
        expect(mapSections([span(0, 4, 'build'), span(4, 8, 'breakdown')]).map((m) => m.phase)).toEqual([1, 0]);
    });
});

describe('phaseAt', () => {
    const spans = mapSections([span(1, 5, 'groove'), span(5, 9, 'breakdown')]);
    it('reads the label at a time, or -1 outside the labelled time', () => {
        expect(phaseAt(spans, 0.5)).toBe(-1);
        expect(phaseAt(spans, 1)).toBe(2);
        expect(phaseAt(spans, 5)).toBe(3);
        expect(phaseAt(spans, 9)).toBe(-1);
    });
});

describe('dropStarts', () => {
    it('lists a drop once, at the first span of a run', () => {
        expect(
            dropStarts([span(0, 5, 'build'), span(5, 5.2, 'drop'), span(5.2, 10, 'drop'), span(10, 20, 'groove')]),
        ).toEqual([5]);
    });

    it('does not count a drop that follows a groove with no gap, but does after a breakdown', () => {
        expect(
            dropStarts([span(0, 5, 'groove'), span(5, 8, 'drop'), span(8, 9, 'breakdown'), span(9, 12, 'drop')]),
        ).toEqual([9]);
    });

    it('counts a drop that follows a groove with a gap', () => {
        expect(dropStarts([span(0, 5, 'groove'), span(7, 9, 'drop')])).toEqual([7]);
    });

    it('sorts its input and is empty without drops', () => {
        expect(dropStarts([span(5, 6, 'drop'), span(0, 5, 'build')])).toEqual([5]);
        expect(dropStarts([span(0, 5, 'groove')])).toEqual([]);
    });
});
