import { describe, expect, it } from 'vitest';
import type { TrackerSeries } from './evaluate';
import type { PhaseSpan } from './labels';
import { acceptanceFailures, median, pct, scoreTrack, studySpans, summarize, type Summary } from './scoring';

// A series at 10 Hz whose phase at tick k is read from `phases` (one entry per second).
function series(phases: number[]): TrackerSeries {
    const hz = 10;
    const count = phases.length * hz;
    const out: TrackerSeries = {
        hz,
        count,
        phase: new Uint8Array(count),
        level: new Float32Array(count).fill(0.5),
        trend: new Float32Array(count).fill(0.1),
        highTrend: new Float32Array(count).fill(0.2),
        onsetRate: new Float32Array(count).fill(4),
    };
    for (let k = 0; k < count; k++) out.phase[k] = phases[Math.floor(k / hz)];
    return out;
}

const spans: PhaseSpan[] = [
    { start: 0, end: 4, phase: 0 },
    { start: 4, end: 8, phase: 2 },
];

describe('scoreTrack', () => {
    it('scores agreement over the labelled time only', () => {
        // Labelled 0-8 s; the tracker is wrong for seconds 3 and 7; seconds 8-9 are unlabelled.
        const score = scoreTrack('t', series([0, 0, 0, 1, 2, 2, 2, 3, 2, 2]), spans, []);
        expect(score.labelledTicks).toBe(80);
        expect(score.matchedTicks).toBe(60);
        expect(score.agreement).toBe(0.75);
        expect(score.perPhase.labelled).toEqual([40, 0, 40, 0]);
        expect(score.perPhase.matched).toEqual([30, 0, 30, 0]);
    });

    it('measures the latency to the first tick reporting the label, or the span length when it never does', () => {
        const score = scoreTrack('t', series([3, 3, 0, 0, 3, 3, 3, 3]), spans, []);
        expect(score.startLatencies[0]).toEqual({ start: 0, phase: 0, seconds: 2, detected: true });
        expect(score.startLatencies[1]).toEqual({ start: 4, phase: 2, seconds: 4, detected: false });
    });

    it('reads a phase already reported at the start as latency 0', () => {
        const score = scoreTrack('t', series([0, 0, 0, 0, 2, 2, 2, 2]), spans, []);
        expect(score.startLatencies.map((l) => l.seconds)).toEqual([0, 0]);
    });

    it('reports the drop latency, and null when no peak follows', () => {
        const hit = scoreTrack('t', series([0, 0, 0, 0, 0, 0, 2, 2]), spans, [4]);
        expect(hit.dropLatencies).toEqual([{ start: 4, seconds: 2 }]);
        const miss = scoreTrack('t', series([0, 0, 0, 0, 0, 0, 0, 0]), spans, [4]);
        expect(miss.dropLatencies).toEqual([{ start: 4, seconds: null }]);
    });

    it('scores an empty label set as 0', () => {
        expect(scoreTrack('t', series([0, 0]), [], []).agreement).toBe(0);
    });
});

describe('median', () => {
    it('takes the middle of an odd list, the mean of the middle two of an even one, and 0 of none', () => {
        expect(median([3, 1, 2])).toBe(2);
        expect(median([4, 1, 2, 3])).toBe(2.5);
        expect(median([])).toBe(0);
    });
});

describe('summarize and acceptanceFailures', () => {
    it('adds the tracks up and checks every AC2 floor', () => {
        const good = scoreTrack('a', series([0, 0, 0, 0, 2, 2, 2, 2]), spans, [4]);
        const summary = summarize([good]);
        expect(summary.overall).toBe(1);
        expect(summary.recall[0]).toBe(1);
        expect(summary.recall[1]).toBeNaN();
        expect(summary.worstDropLatency).toBe(0);
        // No build-up in these labels, so recall is NaN and counts as a miss.
        expect(acceptanceFailures(summary)).toEqual(['build-up recall n/a < 50%']);
    });

    it('lists each failed floor', () => {
        const bad: Summary = {
            overall: 0.5,
            perTrack: [{ track: 'x', agreement: 0.4 }],
            recall: [0, 0.1, 0, 0],
            medianStartLatency: 6,
            worstDropLatency: Infinity,
        };
        expect(acceptanceFailures(bad)).toHaveLength(5);
    });

    it('reads no tracks as an empty summary', () => {
        const summary = summarize([]);
        expect(summary.overall).toBe(0);
        expect(summary.worstDropLatency).toBe(0);
    });

    it('formats percentages', () => {
        expect(pct(0.7123)).toBe('71.2%');
        expect(pct(Number.NaN)).toBe('n/a');
    });
});

describe('studySpans', () => {
    it('averages the series over each labelled span', () => {
        const s = series([0, 0, 0, 0, 2, 2, 2, 2]);
        const presence = new Float32Array(s.count).fill(0.3);
        const high = new Float32Array(s.count).fill(0.4);
        const study = studySpans(spans, s, presence, high);
        expect(study).toHaveLength(2);
        expect(study[0].phase).toBe(0);
        expect(study[0].level).toBeCloseTo(0.5);
        expect(study[0].onsetRate).toBeCloseTo(4);
        expect(study[0].presence).toBeCloseTo(0.3);
        expect(study[0].high).toBeCloseTo(0.4);
        expect(study[0].trend).toBeCloseTo(0.1);
        expect(study[0].highTrend).toBeCloseTo(0.2);
    });
});
