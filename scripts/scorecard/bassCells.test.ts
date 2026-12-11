import { describe, expect, it } from 'vitest';
import { aggregateTrack, bassCells, type BassTrackMeasure } from './bassCells';
import { BASS_METRICS, BASS_PIPELINES } from './bassTargets';
import { buildScorecard } from './cells';
import { TARGETS_VERSION, directionOf, unitOf } from './targets';

const measure = (over: Partial<BassTrackMeasure> = {}): BassTrackMeasure => ({
    track: 'mix.wav',
    genre: 'house-techno',
    split: 'tuning',
    generated: true,
    figures: {
        hubKick: { 'bass.kickF': 0.95, 'bass.kickLeakPerBeat': 0.5, 'bass.lagMedianMs': 5, 'bass.lagP95Ms': null },
        hubBassline: { 'bass.noteF': 0.9, 'bass.bassLeakPerBeat': 0.05, 'bass.envCorr': null },
        bassBump: { 'bass.kickF': 0.4 },
        gateInput: {},
        'legacyNormalized.kick': { 'bass.kickF': 0.92, 'bass.kickLeakPerBeat': 0.04 },
        'legacyNormalized.bassline': { 'bass.noteF': 0.1, 'bass.bassLeakPerBeat': 0.03, 'bass.envCorr': 0.5 },
        'legacyNormalized.bump': { 'bass.kickF': 0.5 },
        'tracker.kick': { 'bass.kickF': 0.7, 'bass.kickLeakPerBeat': 0.02, 'bass.lagMedianMs': 30 },
        'tracker.bassline': { 'bass.noteF': 0.6, 'bass.bassLeakPerBeat': 0.01, 'bass.envCorr': 0.4 },
    },
    ...over,
});

const find = (cells: ReturnType<typeof bassCells>, metric: string, track: string, pipeline: string) =>
    cells.find((cell) => cell.metric === metric && cell.track === track && cell.visualizer === `bass:${pipeline}`);

describe('bassCells', () => {
    it('bumps the targets version and knows the bass metrics', () => {
        expect(TARGETS_VERSION).toBe(14);
        expect(directionOf('bass.kickF')).toBe('higher');
        expect(unitOf('bass.lagMedianMs')).toBe('ms');
    });

    it('scores the tracker pipelines by their roles', () => {
        const cells = bassCells([measure()]);
        expect(find(cells, 'bass.kickF', 'mix.wav', 'tracker.kick')).toMatchObject({
            blocking: true,
            status: 'fail',
            value: 0.7,
        });
        expect(find(cells, 'bass.envCorr', 'mix.wav', 'tracker.bassline')).toMatchObject({ value: 0.4 });
        expect(find(cells, 'bass.kickF', 'mix.wav', 'tracker.bassline')).toBeUndefined();
    });

    it('scores a generated track: blocking kick and leak cells, advisory the rest', () => {
        const cells = bassCells([measure()]);
        const kickF = find(cells, 'bass.kickF', 'mix.wav', 'hubKick');
        expect(kickF).toMatchObject({ class: 'synthetic', blocking: true, status: 'pass', value: 0.95, floor: 0.9 });
        // The normalized pipelines have cells of their own, judged by the rules of their kind.
        expect(find(cells, 'bass.kickLeakPerBeat', 'mix.wav', 'legacyNormalized.kick')).toMatchObject({
            blocking: true,
            status: 'pass',
        });
        expect(find(cells, 'bass.noteF', 'mix.wav', 'legacyNormalized.bassline')).toMatchObject({
            blocking: false,
            status: 'fail',
        });
        expect(find(cells, 'bass.kickF', 'mix.wav', 'legacyNormalized.bump')).toMatchObject({
            blocking: true,
            status: 'fail',
        });
        expect(find(cells, 'bass.kickLeakPerBeat', 'mix.wav', 'hubKick')).toMatchObject({
            blocking: true,
            status: 'fail',
        });
        expect(find(cells, 'bass.kickF', 'mix.wav', 'bassBump')).toMatchObject({ status: 'fail' });
        expect(find(cells, 'bass.noteF', 'mix.wav', 'hubBassline')).toMatchObject({ blocking: false, status: 'pass' });
        // No floor and no value: report-only, passes with a dash.
        expect(find(cells, 'bass.lagP95Ms', 'mix.wav', 'hubKick')).toMatchObject({ value: null, status: 'pass' });
        // A floored metric with nothing to score is n/a, not applicable.
        expect(find(cells, 'bass.envCorr', 'mix.wav', 'hubBassline')).toMatchObject({
            applicable: false,
            status: 'n/a',
        });
        // A metric that does not apply to a pipeline's role has no cell.
        expect(find(cells, 'bass.noteF', 'mix.wav', 'hubKick')).toBeUndefined();
    });

    it('marks tapped tracks advisory and averages the genre aggregates', () => {
        const tapped = measure({ track: 'set.wav', split: 'real', generated: false });
        const second = measure({
            track: 'two.wav',
            figures: { ...measure().figures, hubKick: { 'bass.kickF': 0.85 } },
        });
        const cells = bassCells([measure(), second, tapped]);
        expect(find(cells, 'bass.kickF', 'set.wav', 'hubKick')).toMatchObject({ class: 'tapped', blocking: false });
        const aggregate = find(cells, 'bass.kickF', aggregateTrack('house-techno', 'tuning'), 'hubKick');
        expect(aggregate?.value).toBeCloseTo(0.9, 9);
        expect(aggregate?.blocking).toBe(false);
    });

    it('leaves unavailable cells for the real split and for missing corpus mixes', () => {
        const cells = bassCells([measure()], ['gone.wav']);
        expect(find(cells, 'bass.kickF', aggregateTrack('drum-and-bass', 'real'), 'hubKick')).toMatchObject({
            status: 'unavailable',
            class: 'tapped',
        });
        expect(find(cells, 'bass.kickF', 'gone.wav', 'hubKick')).toMatchObject({
            status: 'unavailable',
            blocking: true,
        });
    });

    it('is part of the scorecard only when the input carries bass measures', () => {
        const input = { revision: 'r', created: 'c', measures: [], scenarios: [], sidecarHashes: {}, available: [] };
        expect(buildScorecard(input).cells.some((cell) => cell.metric.startsWith('bass.'))).toBe(false);
        const withBass = buildScorecard({ ...input, bass: { measures: [measure()], missing: [] } });
        const count = BASS_PIPELINES.length * BASS_METRICS.length;
        expect(withBass.cells.filter((cell) => cell.metric.startsWith('bass.')).length).toBeGreaterThan(count);
    });
});
