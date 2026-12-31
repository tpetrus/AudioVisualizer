import { describe, expect, it } from 'vitest';
import type { TelemetryTable } from '../../app/features/audio/devTelemetrySummary';
import { compareReactions, formatReactionReport, insertBeforeVerdict } from './reactionReport';

interface RunShape {
    prefix?: string;
    fps?: number;
    start?: number;
    seconds?: number;
    shift?: number; // seconds the signals are delayed by
}

const signals: Record<string, (t: number) => number> = {
    swell: (t) => 0.5 + 0.5 * Math.sin(t * 3),
    coreGate: (t) => (t % 2 < 1 ? 1 : 0),
    kicks: (t) => Math.floor(t + 0.5),
};

function makeRun(shape: RunShape = {}, names: readonly string[] = Object.keys(signals)): TelemetryTable {
    const { prefix = 'bass-ink.', fps = 100, start = 0, seconds = 10, shift = 0 } = shape;
    const rows: number[][] = [];
    for (let i = 0; i <= seconds * fps; i++) {
        const t = start + i / fps;
        rows.push([t, ...names.map((name) => signals[name](t - shift))]);
    }
    return { columns: ['t', ...names.map((name) => prefix + name)], rows };
}

function columnOf(tables: TelemetryTable[], name: string) {
    const column = compareReactions(tables).columns.find((c) => c.name === name);
    if (!column) throw new Error(`no ${name}`);
    return column;
}

const table = (columns: string[], rows: number[][]): TelemetryTable => ({ columns, rows });

describe('compareReactions', () => {
    it('gives identical runs no spread and every event matched', () => {
        const tables = [makeRun(), makeRun()];
        const swell = columnOf(tables, 'swell');
        expect(swell.binSpread).toEqual({ median: 0, p95: 0 });
        expect(swell.meanSpread).toBe(0);
        const kicks = columnOf(tables, 'kicks');
        expect(kicks.events[0]).toHaveLength(10);
        expect(kicks.countSpread).toBe(0);
        expect(kicks.matches).toEqual([{ run: 2, matchedShare: 1, medianOffsetMs: 0 }]);
    });

    it('measures a delayed counter as an offset', () => {
        const [match] = columnOf([makeRun(), makeRun({ shift: 0.04 })], 'kicks').matches;
        expect(match.matchedShare).toBe(1);
        expect(match.medianOffsetMs).toBeCloseTo(40, 6);
    });

    it('weighs by time, so the frame rate does not move the means', () => {
        const swell = columnOf([makeRun({ fps: 144 }), makeRun({ fps: 45 })], 'swell');
        expect(swell.stats[0].mean).toBeCloseTo(swell.stats[1].mean, 1);
        expect(swell.meanSpread).toBeLessThan(0.02);
        expect(swell.binSpread.p95).toBeLessThan(0.05);
    });

    it('holds each value until the next row and ignores non-finite cells', () => {
        const run = table(
            ['t', 'lab.swell'],
            [
                [0, 1],
                [3, 0],
                [3, 0],
                [3.5, NaN],
                [4, 0],
            ],
        );
        const [stats] = columnOf([run, run], 'swell').stats;
        // 1 for 3 s and 0 for 0.5 s; the NaN's half second is left out.
        expect(stats.mean).toBeCloseTo(3 / 3.5, 9);
        expect(stats.activeShare).toBeCloseTo(3 / 3.5, 9);
        expect(stats.max).toBe(1);
    });

    it('counts a state by time not 0 and by its changes', () => {
        const [stats] = columnOf([makeRun(), makeRun()], 'coreGate').stats;
        expect(stats.activeShare).toBeCloseTo(0.5, 2);
        expect(stats.changes).toBe(10);
    });

    it('compares only the track time every run covers', () => {
        const comparison = compareReactions([makeRun(), makeRun({ start: 4, seconds: 20 })]);
        expect(comparison.range).toEqual({ start: 4, end: 10 });
    });

    it('matches columns across the bass-ink and lab prefixes, preferring bass-ink within a table', () => {
        const both = makeRun();
        both.columns.push('lab.swell');
        for (const row of both.rows) row.push(100);
        const swell = columnOf([both, makeRun({ prefix: 'lab.' })], 'swell');
        expect(swell.stats[0].max).toBeLessThanOrEqual(1);
        expect(swell.meanSpread).toBe(0);
    });

    it('names the columns that only some runs have', () => {
        const comparison = compareReactions([makeRun(), makeRun({}, ['swell'])]);
        expect(comparison.columns.map((c) => c.name)).toEqual(['swell']);
        expect(comparison.skipped).toEqual(['coreGate', 'kicks']);
        expect(formatReactionReport(comparison).at(-1)).toBe('skipped (not in every recording): coreGate, kicks');
    });

    it('counts a step of n as n events and a fall as a reset', () => {
        const run = table(
            ['t', 'lab.kicks'],
            [
                [0, 5],
                [1, 7],
                [2, NaN],
                [3, 0],
                [4, 1],
            ],
        );
        expect(columnOf([run, run], 'kicks').events[0]).toEqual([1, 1, 4]);
    });

    it('pairs events one to one, nearest first, within 150 ms', () => {
        const counter = (times: number[]) =>
            table(['t', 'lab.kicks'], [[0, 0], ...times.map((t, i) => [t, i + 1]), [9, times.length]]);
        const [match] = columnOf([counter([1, 1.1, 5]), counter([1.09, 6])], 'kicks').matches;
        expect(match.matchedShare).toBeCloseTo(1 / 3, 9);
        expect(match.medianOffsetMs).toBeCloseTo(10, 6);
    });

    it('takes the value at the instant of a single-row recording', () => {
        const single = table(['t', 'lab.swell', 'lab.kicks'], [[2, 0.4, 3]]);
        const comparison = compareReactions([single, makeRun({}, ['swell', 'kicks'])]);
        const [swell, kicks] = comparison.columns;
        expect(swell.stats[0]).toMatchObject({ mean: 0.4, max: 0.4, activeShare: 1 });
        expect(kicks.events[0]).toEqual([]);
        expect(formatReactionReport(comparison).join('\n')).not.toContain('NaN');
    });
});

describe('formatReactionReport', () => {
    it('says in one line that runs do not overlap', () => {
        const lines = formatReactionReport(compareReactions([makeRun(), makeRun({ start: 100 })]));
        expect(lines).toEqual(['Reactions: the recordings share no track time, so there is nothing to compare.']);
    });

    it('says in one line that no column is shared, even for tables without t or rows', () => {
        const none = ['Reactions: no reaction column is shared by all the recordings.'];
        const bare = table(['bpm'], [[120]]);
        expect(formatReactionReport(compareReactions([bare, makeRun()]))).toEqual(none);
        expect(formatReactionReport(compareReactions([table(['t'], []), table(['t'], [])]))).toEqual(none);
    });

    it('prints a dash for what an empty column cannot tell', () => {
        const run = table(
            ['t', 'lab.swell', 'lab.kicks'],
            [
                [0, NaN, 0],
                [1, NaN, 0],
            ],
        );
        const text = formatReactionReport(compareReactions([run, run])).join('\n');
        expect(text).toContain('run 1: mean -, max -, active -');
        expect(text).toContain('- matched within 150 ms, median offset -');
        expect(text).not.toContain('NaN');
    });

    it('lists only the first events and keeps lines within 120 columns', () => {
        const run = makeRun({ seconds: 600, fps: 10 });
        const lines = formatReactionReport(compareReactions([run, run]));
        expect(lines.join('\n')).toContain('(+588 more)');
        expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(120);
    });
});

describe('insertBeforeVerdict', () => {
    it('keeps the verdict last', () => {
        expect(insertBeforeVerdict(['a', 'REPEAT VERDICT: PASS'], ['b', 'c'])).toEqual([
            'a',
            'b',
            'c',
            'REPEAT VERDICT: PASS',
        ]);
    });

    it('appends when there is no verdict', () => {
        expect(insertBeforeVerdict(['a'], ['b'])).toEqual(['a', 'b']);
    });
});
