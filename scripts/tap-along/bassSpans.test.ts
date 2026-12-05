import { describe, expect, it } from 'vitest';
import {
    inRange,
    normalizeSpans,
    replaceKicksInRange,
    replaceNotesInRange,
    replaceSectionsInRange,
    replaceSpansInRange,
    sectionsFromStarts,
    spansFromToggles,
} from './bassSpans';

const range = { from: 10, to: 50 };

describe('normalizeSpans', () => {
    it('clips, drops empty, sorts and merges overlapping and touching spans', () => {
        expect(
            normalizeSpans(
                [
                    [30, 35],
                    [5, 12],
                    [12, 15],
                    [14, 20],
                    [60, 70],
                    [40, 40],
                ],
                range,
            ),
        ).toEqual([
            [10, 20],
            [30, 35],
        ]);
    });
});

describe('spansFromToggles', () => {
    it('pairs presses and closes an open span at the end of the excerpt', () => {
        expect(spansFromToggles([30, 12, 20, 40, 45], range)).toEqual([
            [12, 20],
            [30, 40],
            [45, 50],
        ]);
    });

    it('ignores presses after the excerpt and gives nothing without presses', () => {
        expect(spansFromToggles([55], range)).toEqual([]);
        expect(spansFromToggles([], range)).toEqual([]);
    });
});

describe('sectionsFromStarts', () => {
    it('ends each section where the next starts and the last at the excerpt end', () => {
        expect(
            sectionsFromStarts(
                [
                    { t: 30, kind: 'drop' },
                    { t: 12, kind: 'groove' },
                    { t: 30, kind: 'build' },
                    { t: 99, kind: 'drop' },
                ],
                range,
            ),
        ).toEqual([
            { start: 12, end: 30, kind: 'groove' },
            // Two presses at 30 s: the first is empty, so the later one wins.
            { start: 30, end: 50, kind: 'build' },
        ]);
    });

    it('clips a press before the excerpt to its start', () => {
        expect(sectionsFromStarts([{ t: 2, kind: 'build' }], range)).toEqual([{ start: 10, end: 50, kind: 'build' }]);
    });
});

describe('replacing within the range', () => {
    it('keeps the outside parts of spans, replaces inside, and merges', () => {
        expect(
            replaceSpansInRange(
                [
                    [0, 15],
                    [20, 30],
                    [45, 70],
                ],
                [[12, 14]],
                range,
            ),
        ).toEqual([
            [0, 10],
            [12, 14],
            [50, 70],
        ]);
    });

    it('does the same for sections without merging them', () => {
        expect(
            replaceSectionsInRange(
                [
                    { start: 0, end: 15, kind: 'groove' },
                    { start: 20, end: 30, kind: 'drop' },
                    { start: 45, end: 70, kind: 'build' },
                ],
                [{ start: 10, end: 50, kind: 'drop' }],
                range,
            ),
        ).toEqual([
            { start: 0, end: 10, kind: 'groove' },
            { start: 10, end: 50, kind: 'drop' },
            { start: 50, end: 70, kind: 'build' },
        ]);
    });

    it('replaces kicks and notes inside the range only', () => {
        expect(replaceKicksInRange([1, 11, 49, 60], [20, 15], range)).toEqual([1, 15, 20, 60]);
        expect(
            replaceNotesInRange(
                [
                    { t: 1, hz: 50 },
                    { t: 20, hz: 60 },
                ],
                [{ t: 12, hz: 55 }],
                range,
            ),
        ).toEqual([
            { t: 1, hz: 50 },
            { t: 12, hz: 55 },
        ]);
    });

    it('tests range membership inclusively', () => {
        expect(inRange(10, range)).toBe(true);
        expect(inRange(50.1, range)).toBe(false);
    });
});

describe('re-running a pass over a saved file', () => {
    // The saved end is the track end rounded to microseconds; a re-run's end can be a hair below it.
    const range = { from: 0, to: 87.0156455 };

    it('drops a sub-microsecond leftover span instead of writing it empty', () => {
        expect(replaceSpansInRange([[57.62, 87.015646]], [[10, 20]], range)).toEqual([[10, 20]]);
    });

    it('drops a sub-microsecond leftover section the same way', () => {
        const saved = [{ start: 57.6, end: 87.015646, kind: 'drop' as const }];
        expect(replaceSectionsInRange(saved, [], range)).toEqual([]);
    });
});
