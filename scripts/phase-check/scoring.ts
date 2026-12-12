import type { PhaseCode, PhaseSpan } from './labels';
import type { TrackerSeries } from './evaluate';

export const PHASE_NAMES = ['warm-up', 'build-up', 'peak', 'cool-down'] as const;

// The acceptance floors of AC2.
export const AGREEMENT_OVERALL_MIN = 0.7;
export const AGREEMENT_PER_TRACK_MIN = 0.6;
export const BUILD_RECALL_MIN = 0.5;
export const START_LATENCY_MEDIAN_MAX = 4;
export const DROP_PEAK_WITHIN = 2;

// One labelled span's measured start: seconds from the label's start to the first tick that reports its phase, or the
// span's length when it never does.
export interface StartLatency {
    start: number;
    phase: PhaseCode;
    seconds: number;
    detected: boolean;
}

export interface DropLatency {
    start: number;
    // Seconds from the labelled drop to the first peak at or after it, or null when none follows.
    seconds: number | null;
}

export interface TrackScore {
    track: string;
    labelledTicks: number;
    matchedTicks: number;
    agreement: number;
    // Ticks labelled with each phase, and how many of them the tracker reported as that phase.
    perPhase: { labelled: number[]; matched: number[] };
    startLatencies: StartLatency[];
    dropLatencies: DropLatency[];
}

// The label of tick `k`, or -1, for the spans in time order.
function labelAt(spans: readonly PhaseSpan[], time: number): number {
    for (const span of spans) if (time >= span.start && time < span.end) return span.phase;
    return -1;
}

// Scores one track's tracker series against its mapped labels over the whole labelled time. `dropStarts` are the labelled
// drops. Times are those of the ticks, k / hz.
export function scoreTrack(
    track: string,
    series: TrackerSeries,
    spans: readonly PhaseSpan[],
    dropStarts: readonly number[],
): TrackScore {
    const perPhase = { labelled: [0, 0, 0, 0], matched: [0, 0, 0, 0] };
    let labelled = 0;
    let matched = 0;
    for (let k = 0; k < series.count; k++) {
        const label = labelAt(spans, k / series.hz);
        if (label < 0) continue;
        labelled++;
        perPhase.labelled[label]++;
        if (series.phase[k] === label) {
            matched++;
            perPhase.matched[label]++;
        }
    }
    const startLatencies: StartLatency[] = spans.map((span) => {
        for (let k = Math.ceil(span.start * series.hz); k < series.count && k / series.hz < span.end; k++) {
            if (series.phase[k] === span.phase) {
                return {
                    start: span.start,
                    phase: span.phase,
                    seconds: Math.max(0, k / series.hz - span.start),
                    detected: true,
                };
            }
        }
        return { start: span.start, phase: span.phase, seconds: span.end - span.start, detected: false };
    });
    const dropLatencies: DropLatency[] = dropStarts.map((start) => {
        for (let k = Math.ceil(start * series.hz); k < series.count; k++) {
            if (series.phase[k] === 2) return { start, seconds: Math.max(0, k / series.hz - start) };
        }
        return { start, seconds: null };
    });
    return {
        track,
        labelledTicks: labelled,
        matchedTicks: matched,
        agreement: labelled === 0 ? 0 : matched / labelled,
        perPhase,
        startLatencies,
        dropLatencies,
    };
}

export function median(values: readonly number[]): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export interface Summary {
    overall: number;
    perTrack: { track: string; agreement: number }[];
    // Matched share of the ticks labelled with each phase over all tracks, NaN when a phase has no labelled ticks.
    recall: number[];
    medianStartLatency: number;
    worstDropLatency: number;
}

export function summarize(scores: readonly TrackScore[]): Summary {
    const labelled = scores.reduce((sum, s) => sum + s.labelledTicks, 0);
    const matched = scores.reduce((sum, s) => sum + s.matchedTicks, 0);
    const recall = [0, 1, 2, 3].map((phase) => {
        const total = scores.reduce((sum, s) => sum + s.perPhase.labelled[phase], 0);
        const hit = scores.reduce((sum, s) => sum + s.perPhase.matched[phase], 0);
        return total === 0 ? Number.NaN : hit / total;
    });
    const latencies = scores.flatMap((s) => s.startLatencies.map((l) => l.seconds));
    const drops = scores.flatMap((s) => s.dropLatencies.map((d) => d.seconds ?? Infinity));
    return {
        overall: labelled === 0 ? 0 : matched / labelled,
        perTrack: scores.map((s) => ({ track: s.track, agreement: s.agreement })),
        recall,
        medianStartLatency: median(latencies),
        worstDropLatency: drops.length === 0 ? 0 : Math.max(...drops),
    };
}

// AC2 as a list of failed checks (empty when it holds).
export function acceptanceFailures(summary: Summary): string[] {
    const failures: string[] = [];
    if (summary.overall < AGREEMENT_OVERALL_MIN) failures.push(`overall agreement ${pct(summary.overall)} < 70%`);
    for (const t of summary.perTrack) {
        if (t.agreement < AGREEMENT_PER_TRACK_MIN) failures.push(`${t.track} agreement ${pct(t.agreement)} < 60%`);
    }
    if (!(summary.recall[1] >= BUILD_RECALL_MIN)) failures.push(`build-up recall ${pct(summary.recall[1])} < 50%`);
    if (summary.medianStartLatency > START_LATENCY_MEDIAN_MAX) {
        failures.push(`median phase-start latency ${summary.medianStartLatency.toFixed(1)} s > 4 s`);
    }
    if (summary.worstDropLatency > DROP_PEAK_WITHIN) {
        failures.push(`worst drop-to-peak latency ${summary.worstDropLatency.toFixed(1)} s > 2 s`);
    }
    return failures;
}

export function pct(value: number): string {
    return Number.isNaN(value) ? 'n/a' : `${(value * 100).toFixed(1)}%`;
}

// Per labelled span, the means the separability study of D13 reads.
export interface SpanStudy {
    start: number;
    end: number;
    phase: PhaseCode;
    level: number;
    trend: number;
    highTrend: number;
    onsetRate: number;
    presence: number;
    high: number;
}

export function studySpans(
    spans: readonly PhaseSpan[],
    series: TrackerSeries,
    presence: Float32Array,
    high: Float32Array,
): SpanStudy[] {
    return spans.map((span) => {
        const from = Math.max(0, Math.ceil(span.start * series.hz));
        const to = Math.min(series.count, Math.ceil(span.end * series.hz));
        const n = Math.max(1, to - from);
        const mean = (values: Float32Array): number => {
            let sum = 0;
            for (let k = from; k < to; k++) sum += values[k];
            return sum / n;
        };
        return {
            start: span.start,
            end: span.end,
            phase: span.phase,
            level: mean(series.level),
            trend: mean(series.trend),
            highTrend: mean(series.highTrend),
            onsetRate: mean(series.onsetRate),
            presence: mean(presence),
            high: mean(high),
        };
    });
}
