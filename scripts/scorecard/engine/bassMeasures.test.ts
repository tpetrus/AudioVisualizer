import { describe, expect, it } from 'vitest';
import type { BassSidecar } from '../../ground-truth/bassSidecarTypes';
import {
    envelopeEvents,
    fScore,
    leakPerBeat,
    matchEvents,
    measureBassPipeline,
    median,
    pearson,
    percentile,
    resampleEnvelope,
} from './bassMeasures';

const label = (over: Partial<BassSidecar> = {}): BassSidecar => ({
    version: 1,
    source: 'generated',
    split: 'tuning',
    genre: 'house-techno',
    bpm: 120,
    kicks: [1, 2, 3],
    notes: [{ t: 1.5, hz: 55 }],
    envelope: { hopS: 0.5, values: [0, 1, 0, 1] },
    kickAbsentSpans: [[4, 6]],
    bassAbsentSpans: [[0, 1]],
    sectionSpans: [],
    ...over,
});

describe('envelopeEvents', () => {
    it('fires on a rise through half the running peak and re-arms below 0.3 of it', () => {
        const values = [0, 0, 1, 0.9, 0.4, 0.2, 0.6, 1, 0.1, 0];
        // Tick 2 rises to the peak; 0.4 is not below 0.3 so 0.6 does not re-fire; 0.2 re-arms; 0.6 (>= half of 1) fires.
        expect(envelopeEvents(values, 10)).toEqual([0.2, 0.6]);
    });

    it('never fires under the minimum peak and forgets a peak older than the window', () => {
        expect(envelopeEvents([0, 0.0005, 0.0009, 0], 10)).toEqual([]);
        const long = new Array(40).fill(0);
        long[0] = 1;
        long[35] = 0.2;
        // The loud sample at 0 is out of the 3 s window by tick 35, so 0.2 is a full-strength rise there.
        expect(envelopeEvents(long, 10)).toEqual([0, 3.5]);
    });
});

describe('matching and scores', () => {
    it('pairs one event with one label and counts the rest', () => {
        const matching = matchEvents([1.01, 1.02, 2.5], [1, 2], 0.05);
        expect(matching.lags).toEqual([expect.closeTo(0.01, 6)]);
        expect(matching).toMatchObject({ truePositives: 1, falsePositives: 2, falseNegatives: 1 });
        expect(fScore(matching, 2)).toBeCloseTo(2 / 5, 6);
        expect(fScore(matchEvents([], [], 0.05), 0)).toBeNull();
    });

    it('computes median, percentile and Pearson', () => {
        expect(median([])).toBeNull();
        expect(median([3, 1, 2])).toBe(2);
        expect(median([1, 2, 3, 4])).toBe(2.5);
        expect(percentile([], 0.95)).toBeNull();
        expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.95)).toBe(10);
        expect(pearson([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 9);
        expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull();
        expect(pearson([1], [1])).toBeNull();
    });

    it('resamples an envelope at the label hop and counts leaks per beat', () => {
        expect(Array.from(resampleEnvelope([0, 1, 2], 2, 0.25, 4))).toEqual([0, 0.5, 1, 1.5]);
        // 2 s of span at 120 bpm is 4 beats; one event inside it.
        expect(leakPerBeat([1.5, 3], [[1, 3]], 120)).toBeCloseTo(0.25, 9);
        expect(leakPerBeat([1], [], 120)).toBeNull();
    });
});

describe('measureBassPipeline', () => {
    it('scores a kick pipeline against the kicks and the kick-absent spans', () => {
        const figures = measureBassPipeline('hubKick', { events: [1.01, 2.02, 5], hz: 60 }, label());
        expect(figures['bass.kickF']).toBeCloseTo(2 / 3, 6);
        expect(figures['bass.lagMedianMs']).toBeCloseTo(15, 6);
        expect(figures['bass.kickLeakPerBeat']).toBeCloseTo(1 / 4, 9);
        expect(figures['bass.noteF']).toBeUndefined();
    });

    it('scores the bassline pipeline against the notes, the envelope and the bass-absent spans', () => {
        const envelope = [0, 1, 0, 1];
        const figures = measureBassPipeline('hubBassline', { events: [0.5, 1.5], envelope, hz: 2 }, label());
        expect(figures['bass.noteF']).toBeCloseTo(2 / 3, 6);
        expect(figures['bass.bassLeakPerBeat']).toBeCloseTo(1 / 2, 9);
        expect(figures['bass.envCorr']).toBeCloseTo(1, 6);
        const none = measureBassPipeline('hubBassline', { events: [], hz: 2 }, label({ envelope: undefined }));
        expect(none['bass.envCorr']).toBeNull();
        expect(none['bass.lagMedianMs']).toBeNull();
    });

    it('uses the wider tolerance on a tapped label', () => {
        const events = [1.06];
        expect(measureBassPipeline('hubKick', { events, hz: 60 }, label())['bass.kickF']).toBe(0);
        const tapped = measureBassPipeline('hubKick', { events, hz: 60 }, label({ source: 'tapped' }));
        expect(tapped['bass.kickF']).toBeGreaterThan(0);
    });
});
