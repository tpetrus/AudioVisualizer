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

    it('does not fire on faint noise after silence, and judges a value against the peak before it', () => {
        // 0.005 is a full-strength rise against silence but under the absolute floor; 0.5 then fires once.
        expect(envelopeEvents([0, 0, 0.005, 0, 0.5, 0.5, 0.5], 10)).toEqual([0.4]);
        // A tick equal to half of the peak before it fires; one just under does not.
        expect(envelopeEvents([1, 0.2, 0.49], 10)).toEqual([0]);
        expect(envelopeEvents([1, 0.2, 0.5], 10)).toEqual([0, 0.2]);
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

// FU2: a constant delay between the events and the labels must come out as that lag, and a shift smaller than the
// tolerance must not change F, so a stage's F cannot hang on a tuned time shift.
describe('measureBassPipeline with a known delay', () => {
    const kicks = Array.from({ length: 40 }, (_, n) => 1 + n * 0.5);
    const toleranceMs = 50;

    it('reports the injected delay as the median lag and the P95 lag', () => {
        for (const delayMs of [-40, -10, 0, 25, 45]) {
            const events = kicks.map((t) => t + delayMs / 1000);
            const figures = measureBassPipeline('hubKick', { events, hz: 60 }, label({ kicks }));
            expect(figures['bass.lagMedianMs']).toBeCloseTo(delayMs, 6);
            expect(figures['bass.lagP95Ms']).toBeCloseTo(delayMs, 6);
        }
    });

    it('keeps kickF at 1 for every constant shift under the tolerance and drops it only beyond', () => {
        for (let shiftMs = -toleranceMs + 1; shiftMs < toleranceMs; shiftMs += 7) {
            const events = kicks.map((t) => t + shiftMs / 1000);
            expect(measureBassPipeline('hubKick', { events, hz: 60 }, label({ kicks }))['bass.kickF']).toBe(1);
        }
        const beyond = kicks.map((t) => t + (toleranceMs + 5) / 1000);
        expect(measureBassPipeline('hubKick', { events: beyond, hz: 60 }, label({ kicks }))['bass.kickF']).toBe(0);
    });

    it('biases the lag toward zero when events fall outside the tolerance, so a lag alone cannot tune a shift', () => {
        // Half the events are 20 ms late, half 80 ms late: only the first half matches, so the median lag says 20.
        const events = kicks.map((t, n) => t + (n % 2 === 0 ? 0.02 : 0.08));
        const figures = measureBassPipeline('hubKick', { events, hz: 60 }, label({ kicks }));
        expect(figures['bass.lagMedianMs']).toBeCloseTo(20, 6);
        expect(figures['bass.kickF']).toBeLessThan(0.7);
    });
});
