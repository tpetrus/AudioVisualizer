// Contract C3 of docs/plans/bass-isolation-r3: the targets of the bass cells, in one table like targets.ts's METRICS. The
// signals are the replay's bass pipelines, named as the `bass:<pipeline>` of a cell's `visualizer` field: the legacy ones,
// then (S5) the same three shared signals normalized by BassPresence; a later slice adds tracker. Not part of the app bundle.

import type { MetricDirection, MetricUnit } from './targets';

export const BASS_PIPELINES = [
    'hubKick',
    'hubBassline',
    'bassBump',
    'gateInput',
    'legacyNormalized.kick',
    'legacyNormalized.bassline',
    'legacyNormalized.bump',
    // The BassTracker (S8a): its kick events and its bass notes and envelope, each at the frame that reports it.
    'tracker.kick',
    'tracker.bassline',
] as const;
export type BassPipeline = (typeof BASS_PIPELINES)[number];

// Which label a pipeline is measured against, which decides the metrics that apply to it (a combination that is not
// listed is n/a and gets no cell): a kick-role pipeline is a reaction to the kick, so it is scored against the kicks and
// leaks where the kick is absent; the bassline pipeline is scored against the bass notes and the bass stem's envelope
// and leaks where the bassline is absent. The cubes' and bass-ink's bump and the dancer's gate input are kick reactions
// (they must pulse on the kick and stay quiet when only the bassline plays), so they are kick-role.
export type BassRole = 'kick' | 'bassline';
export const BASS_PIPELINE_ROLE: Readonly<Record<BassPipeline, BassRole>> = {
    hubKick: 'kick',
    hubBassline: 'bassline',
    bassBump: 'kick',
    gateInput: 'kick',
    // The kick layer, the bassline layer and the bump envelope with the bass presence weighting their inputs (S5), judged
    // by the same rules as the legacy pipeline of their kind.
    'legacyNormalized.kick': 'kick',
    'legacyNormalized.bassline': 'bassline',
    'legacyNormalized.bump': 'kick',
    'tracker.kick': 'kick',
    'tracker.bassline': 'bassline',
};

// How far from a label an event may be to count as its match, in ms: exact generated labels, then tapped ones, which
// carry the tapper's own timing error.
export const BASS_TOLERANCE_MS = { generated: 50, tapped: 70 } as const;

export type BassMetricId =
    | 'bass.kickF'
    | 'bass.noteF'
    | 'bass.envCorr'
    | 'bass.lagMedianMs'
    | 'bass.lagP95Ms'
    | 'bass.kickLeakPerBeat'
    | 'bass.bassLeakPerBeat';

export interface BassMetricTarget {
    id: BassMetricId;
    description: string;
    direction: MetricDirection;
    unit: MetricUnit;
    floor: number | null;
    stretch: number | null;
    // Whether the cell blocks on a generated track (exact labels). On tapped, stems and silver labels every bass cell is
    // advisory, and so are the per-genre aggregates (their tracks' own cells carry the block).
    blockingOnGenerated: boolean;
    // The roles of the pipelines the metric applies to.
    roles: readonly BassRole[];
}

export const BASS_METRICS: readonly BassMetricTarget[] = [
    {
        id: 'bass.kickF',
        description: 'F-score of the pipeline events against the labeled kicks (50 ms generated, 70 ms tapped)',
        direction: 'higher',
        unit: 'fraction',
        floor: 0.9,
        stretch: null,
        blockingOnGenerated: true,
        roles: ['kick'],
    },
    {
        id: 'bass.noteF',
        description: 'F-score of the pipeline events against the labeled bass notes (50 ms generated, 70 ms tapped)',
        direction: 'higher',
        unit: 'fraction',
        floor: 0.85,
        stretch: null,
        blockingOnGenerated: false,
        roles: ['bassline'],
    },
    {
        id: 'bass.envCorr',
        description: 'Pearson correlation of the pipeline envelope with the bass stem envelope',
        direction: 'higher',
        unit: 'fraction',
        floor: 0.8,
        stretch: null,
        blockingOnGenerated: false,
        roles: ['bassline'],
    },
    {
        id: 'bass.lagMedianMs',
        description: 'Median of matched event time minus label time (kicks for kick pipelines, notes for the bassline)',
        direction: 'lower',
        unit: 'ms',
        floor: null,
        stretch: null,
        blockingOnGenerated: false,
        roles: ['kick', 'bassline'],
    },
    {
        id: 'bass.lagP95Ms',
        description: 'The 95th percentile (nearest rank) of the matched lags, the late tail',
        direction: 'lower',
        unit: 'ms',
        floor: null,
        stretch: null,
        blockingOnGenerated: false,
        roles: ['kick', 'bassline'],
    },
    {
        id: 'bass.kickLeakPerBeat',
        description: 'Events inside the spans with no kick, per beat of those spans',
        direction: 'lower',
        unit: 'fraction',
        floor: 0.1,
        stretch: null,
        blockingOnGenerated: true,
        roles: ['kick'],
    },
    {
        id: 'bass.bassLeakPerBeat',
        description: 'Events inside the spans with no bassline, per beat of those spans',
        direction: 'lower',
        unit: 'fraction',
        floor: 0.1,
        stretch: null,
        blockingOnGenerated: true,
        roles: ['bassline'],
    },
];

export const bassVisualizer = (pipeline: BassPipeline): string => `bass:${pipeline}`;
