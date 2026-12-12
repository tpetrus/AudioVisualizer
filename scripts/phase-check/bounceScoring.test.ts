import { describe, expect, it } from 'vitest';
import { bounceFailures, findPeaks, nearestErrorsMs, quantile, scoreBounce, type BounceSeries } from './bounceScoring';

function series(seconds: number, hz: number, fill: (i: number, t: number) => { v: number; m: number; l: number }) {
    const n = Math.round(seconds * hz);
    const s: BounceSeries = {
        time: new Float64Array(n),
        value: new Float32Array(n),
        mode: new Uint8Array(n),
        locked: new Uint8Array(n),
    };
    for (let i = 0; i < n; i++) {
        const t = i / hz;
        const f = fill(i, t);
        s.time[i] = t;
        s.value[i] = f.v;
        s.mode[i] = f.m;
        s.locked[i] = f.l;
    }
    return s;
}

describe('quantile, findPeaks and nearestErrorsMs', () => {
    it('interpolates quantiles and returns null for nothing', () => {
        expect(quantile([], 0.5)).toBeNull();
        expect(quantile([3, 1, 2], 0.5)).toBe(2);
        expect(quantile([0, 10], 0.9)).toBeCloseTo(9, 9);
        expect(quantile([1, 2], 5)).toBe(2);
    });

    it('finds each rise-and-fall once, above the threshold, where kept', () => {
        const v = [0, 0.2, 0.9, 0.9, 0.1, 0.3, 1, 0];
        expect(findPeaks(v, 0.5, () => true)).toEqual([2, 6]);
        expect(findPeaks(v, 0.5, (i) => i > 3)).toEqual([6]);
    });

    it('measures the distance to the nearest label in ms', () => {
        expect(nearestErrorsMs([1.01, 2.5], [1, 2, 3])).toEqual([expect.closeTo(10, 6), expect.closeTo(500, 6)]);
        expect(nearestErrorsMs([1], [])).toEqual([]);
    });
});

describe('scoreBounce', () => {
    const hz = 60;
    // A beat every 0.5 s with a one-tick peak, in the beats mode after a 2 s lock.
    const beatSeries = (modeFor: (t: number) => number) =>
        series(30, hz, (i, t) => ({
            v: i % 30 === 0 ? 1 : i % 30 === 29 ? 0.2 : 0.1,
            m: modeFor(t),
            l: t >= 2 ? 1 : 0,
        }));
    const labels = Array.from({ length: 60 }, (_, k) => k * 0.5 + 0.005);

    it('scores a locked, steady beat series', () => {
        const score = scoreBounce(
            beatSeries((t) => (t >= 2 ? 0 : 2)),
            labels,
        );
        expect(score.medianErrorMs).toBeLessThan(10);
        expect(score.p90ErrorMs).toBeLessThan(10);
        expect(score.beatsCoverage).toBe(1);
        expect(score.modeChangesPerMinute).toBeLessThan(2.1);
        expect(bounceFailures('t', score, false)).toEqual([]);
    });

    it('fails a track whose mode flaps, whose peaks are late or that never locks', () => {
        const flap = scoreBounce(
            beatSeries((t) => (Math.floor(t) % 2 ? 0 : 1)),
            labels,
        );
        expect(flap.modeChangesPerMinute).toBeGreaterThan(2);
        expect(bounceFailures('t', flap, false).length).toBeGreaterThan(0);
        const late = scoreBounce(
            beatSeries(() => 0),
            labels.map((l) => l + 0.2),
        );
        expect(late.medianErrorMs).toBeGreaterThan(100);
        const none = scoreBounce(
            series(5, hz, () => ({ v: 0, m: 2, l: 0 })),
            labels,
        );
        expect(none.beatsCoverage).toBeNull();
        expect(none.medianErrorMs).toBeNull();
        expect(bounceFailures('t', none, false).length).toBe(4);
    });

    it('requires a beatless track to never enter the beats mode', () => {
        const never = scoreBounce(
            series(5, hz, () => ({ v: 0, m: 2, l: 0 })),
            [],
        );
        expect(bounceFailures('b', never, true)).toEqual([]);
        const entered = scoreBounce(
            series(5, hz, () => ({ v: 0, m: 0, l: 1 })),
            [],
        );
        expect(bounceFailures('b', entered, true)).toHaveLength(1);
    });
});
