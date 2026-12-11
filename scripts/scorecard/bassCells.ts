// Builds the bass cells of contract C3 (bass isolation plan) from the figures the engine measured: one cell per applicable
// pipeline and metric on every labeled track, a per-genre aggregate per split (`genre:<genre>:<split>`, the mean of the
// split's tracks), and unavailable cells for what the run did not find (a missing corpus, no tapped real set yet).
// Nothing here reads files or audio.

import { BASS_GENRES, BASS_SPLITS, type BassGenre, type BassSidecar } from '../ground-truth/bassSidecarTypes';
import {
    BASS_METRICS,
    BASS_PIPELINES,
    BASS_PIPELINE_ROLE,
    bassVisualizer,
    type BassMetricTarget,
    type BassPipeline,
} from './bassTargets';
import { measureBassPipeline, envelopeEvents, type BassFigures } from './engine/bassMeasures';
import type { BassRecording } from './engine/replay';
import { RENDER_HZ } from './engine/replay';
import { meetsFloor } from './targets';
import type { ScorecardCell, TrackClass } from './types';

// The figures of every pipeline on one labeled track.
export interface BassTrackMeasure {
    // Audio file name with its extension.
    track: string;
    genre: BassGenre;
    split: BassSidecar['split'];
    // Generated labels are exact; anything else is what a tapper or a model reported, so it is advisory.
    generated: boolean;
    figures: Record<BassPipeline, BassFigures>;
}

// Scores the replay's recording of the legacy pipelines against one label.
export function measureBassTrack(track: string, label: BassSidecar, recording: BassRecording): BassTrackMeasure {
    const signals: Record<BassPipeline, Parameters<typeof measureBassPipeline>[1]> = {
        // The hub's own onsets, so no detector of ours stands between the hub and the label.
        hubKick: { events: recording.hubKick, hz: RENDER_HZ },
        hubBassline: {
            events: envelopeEvents(recording.hubBassline, RENDER_HZ),
            envelope: recording.hubBassline,
            hz: RENDER_HZ,
        },
        bassBump: {
            events: envelopeEvents(recording.bassBump, RENDER_HZ),
            envelope: recording.bassBump,
            hz: RENDER_HZ,
        },
        gateInput: {
            events: envelopeEvents(recording.gateInput, RENDER_HZ),
            envelope: recording.gateInput,
            hz: RENDER_HZ,
        },
        // The normalized pipelines (S5) are envelopes of the layers and the bump, so the one envelope rule finds their events.
        'legacyNormalized.kick': {
            events: envelopeEvents(recording.normalized.kick, RENDER_HZ),
            envelope: recording.normalized.kick,
            hz: RENDER_HZ,
        },
        'legacyNormalized.bassline': {
            events: envelopeEvents(recording.normalized.bassline, RENDER_HZ),
            envelope: recording.normalized.bassline,
            hz: RENDER_HZ,
        },
        'legacyNormalized.bump': {
            events: envelopeEvents(recording.normalized.bump, RENDER_HZ),
            envelope: recording.normalized.bump,
            hz: RENDER_HZ,
        },
        // The tracker's events are stamped at the frame that reports them, never back-dated (contract C1).
        'tracker.kick': { events: recording.tracker.kickReports, hz: recording.tracker.hz },
        'tracker.bassline': {
            events: envelopeEvents(recording.tracker.env, recording.tracker.hz),
            envelope: recording.tracker.env,
            hz: recording.tracker.hz,
        },
    };
    const figures = {} as Record<BassPipeline, BassFigures>;
    for (const pipeline of BASS_PIPELINES) figures[pipeline] = measureBassPipeline(pipeline, signals[pipeline], label);
    return { track, genre: label.genre, split: label.split, generated: label.source === 'generated', figures };
}

type CellBase = Pick<ScorecardCell, 'metric' | 'track' | 'visualizer' | 'class' | 'floor' | 'stretch' | 'blocking'>;

function cell(
    base: CellBase,
    applicable: boolean,
    value: number | null,
    status: ScorecardCell['status'],
    pass: boolean,
): ScorecardCell {
    return { ...base, applicable, prehub: null, value, spread: 0, runs: 1, source: 'offline', pass, status };
}

// The cell of one metric on one pipeline. A value of null on a metric with a floor means the label has nothing to score
// (no kicks, no absent span, no envelope): n/a. A report-only metric with no value (no matched events, so no lag) passes
// with a dash, as the other report-only cells do.
function valueCell(base: CellBase, metric: BassMetricTarget, value: number | null | undefined): ScorecardCell {
    if (value === null || value === undefined) {
        if (metric.floor === null) return cell(base, true, null, 'pass', true);
        return cell(base, false, null, 'n/a', false);
    }
    const pass = meetsFloor(metric.direction, value, metric.floor);
    return cell(base, true, value, pass ? 'pass' : 'fail', pass);
}

function baseFor(
    metric: BassMetricTarget,
    pipeline: BassPipeline,
    track: string,
    trackClass: TrackClass,
    blocking: boolean,
): CellBase {
    return {
        metric: metric.id,
        track,
        visualizer: bassVisualizer(pipeline),
        class: trackClass,
        floor: metric.floor,
        stretch: metric.stretch,
        blocking,
    };
}

const appliesTo = (metric: BassMetricTarget, pipeline: BassPipeline): boolean =>
    metric.roles.includes(BASS_PIPELINE_ROLE[pipeline]);

const classOf = (generated: boolean): TrackClass => (generated ? 'synthetic' : 'tapped');

export const aggregateTrack = (genre: BassGenre, split: string): string => `genre:${genre}:${split}`;

function mean(values: readonly number[]): number | null {
    return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
}

// `missingTracks` names mixes the run expected and did not find, which get unavailable cells.
export function bassCells(
    measures: readonly BassTrackMeasure[],
    missingTracks: readonly string[] = [],
): ScorecardCell[] {
    const cells: ScorecardCell[] = [];

    for (const measure of measures) {
        for (const pipeline of BASS_PIPELINES) {
            for (const metric of BASS_METRICS) {
                if (!appliesTo(metric, pipeline)) continue;
                const base = baseFor(
                    metric,
                    pipeline,
                    measure.track,
                    classOf(measure.generated),
                    metric.blockingOnGenerated && measure.generated,
                );
                cells.push(valueCell(base, metric, measure.figures[pipeline][metric.id]));
            }
        }
    }

    for (const track of missingTracks) {
        for (const pipeline of BASS_PIPELINES) {
            for (const metric of BASS_METRICS) {
                if (!appliesTo(metric, pipeline)) continue;
                const base = baseFor(metric, pipeline, track, 'synthetic', metric.blockingOnGenerated);
                cells.push(cell(base, true, null, 'unavailable', false));
            }
        }
    }

    // Aggregates: every genre in every split, so a split with no tracks yet (the tapped real set) shows as unavailable
    // rather than vanishing.
    for (const genre of BASS_GENRES) {
        for (const split of BASS_SPLITS) {
            const group = measures.filter((measure) => measure.genre === genre && measure.split === split);
            const generated = split !== 'real';
            for (const pipeline of BASS_PIPELINES) {
                for (const metric of BASS_METRICS) {
                    if (!appliesTo(metric, pipeline)) continue;
                    const base = baseFor(metric, pipeline, aggregateTrack(genre, split), classOf(generated), false);
                    if (group.length === 0) {
                        cells.push(cell(base, true, null, 'unavailable', false));
                        continue;
                    }
                    const values = group
                        .map((measure) => measure.figures[pipeline][metric.id])
                        .filter((value): value is number => typeof value === 'number');
                    cells.push(valueCell(base, metric, mean(values)));
                }
            }
        }
    }
    return cells;
}
