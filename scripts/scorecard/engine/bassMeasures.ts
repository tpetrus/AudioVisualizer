// The bass cells' measures (contract C3 of docs/plans/bass-isolation-r3): how a legacy bass signal of the replay is
// turned into events and scored against a `.bass.json` label. Pure: no files, no audio, so every rule is a unit test.
// Not part of the app bundle.

import type { BassSidecar, Span } from '../../ground-truth/bassSidecarTypes';
import { BASS_PIPELINE_ROLE, BASS_TOLERANCE_MS, type BassMetricId, type BassPipeline } from '../bassTargets';

// The one rule that turns a signal that is an envelope (not a list of onsets) into events, so the legacy pipelines and
// the later ones are judged by the same detector. An event is the render tick at which the envelope rises through RISE
// of the peak of the PEAK_WINDOW_S seconds before it (the current tick is not part of that peak, so the first tick after
// a silent stretch is judged against the silence and not against itself); after that it fires again only once it has
// fallen below REARM of that peak. A value under MIN_EVENT never fires, whatever the peak before it was, so noise after
// silence is not an onset. A prior peak under MIN_PEAK is silence: the detector is armed again.
export const ENVELOPE_RISE = 0.5;
export const ENVELOPE_REARM = 0.3;
export const ENVELOPE_PEAK_WINDOW_S = 3;
export const ENVELOPE_MIN_PEAK = 1e-3;
// The absolute floor an event's value must reach. The envelopes are 0..1 level signals; 0.02 is well under the weakest
// real kick of the corpus and well over the noise floor of the shared signals' idle ticks.
export const ENVELOPE_MIN_EVENT = 0.02;

// The events (seconds, ascending) of an envelope sampled at `hz`; sample k is at k / hz.
export function envelopeEvents(values: ArrayLike<number>, hz: number): number[] {
    const window = Math.max(1, Math.round(ENVELOPE_PEAK_WINDOW_S * hz));
    // A monotonic deque of indices whose values fall: after the eviction below the front is the peak of the ticks before
    // the current one.
    const deque: number[] = [];
    let head = 0;
    let armed = true;
    const events: number[] = [];
    for (let k = 0; k < values.length; k++) {
        const value = values[k];
        while (deque.length > head && deque[head] < k - window) head++;
        const peak = deque.length > head ? values[deque[head]] : 0;
        if (peak < ENVELOPE_MIN_PEAK) {
            armed = true;
        } else if (!armed && value < ENVELOPE_REARM * peak) {
            armed = true;
        }
        if (armed && value >= ENVELOPE_MIN_EVENT && value >= ENVELOPE_RISE * peak) {
            events.push(k / hz);
            armed = false;
        }
        while (deque.length > head && values[deque[deque.length - 1]] <= value) deque.pop();
        deque.push(k);
    }
    return events;
}

export interface Matching {
    // Event minus label time, seconds, of every matched pair.
    lags: number[];
    truePositives: number;
    falsePositives: number;
    falseNegatives: number;
}

// Greedy one-to-one matching of ascending events to ascending labels within a tolerance: walk both lists, pair the heads
// when they are within it, otherwise drop the earlier one.
export function matchEvents(events: readonly number[], labels: readonly number[], toleranceS: number): Matching {
    const lags: number[] = [];
    let i = 0;
    let j = 0;
    while (i < events.length && j < labels.length) {
        const lag = events[i] - labels[j];
        if (Math.abs(lag) <= toleranceS) {
            lags.push(lag);
            i++;
            j++;
        } else if (lag < 0) i++;
        else j++;
    }
    return {
        lags,
        truePositives: lags.length,
        falsePositives: events.length - lags.length,
        falseNegatives: labels.length - lags.length,
    };
}

// F-score of a matching; null without labels (nothing to recall).
export function fScore(matching: Matching, labelCount: number): number | null {
    if (labelCount === 0) return null;
    const { truePositives: tp, falsePositives: fp, falseNegatives: fn } = matching;
    return (2 * tp) / (2 * tp + fp + fn);
}

// Nearest-rank percentile of an unsorted list; null when empty.
export function percentile(values: readonly number[], share: number): number | null {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1))];
}

export function median(values: readonly number[]): number | null {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Pearson correlation; null when either side has no variance.
export function pearson(a: ArrayLike<number>, b: ArrayLike<number>): number | null {
    const n = Math.min(a.length, b.length);
    if (n < 2) return null;
    let sumA = 0;
    let sumB = 0;
    for (let i = 0; i < n; i++) {
        sumA += a[i];
        sumB += b[i];
    }
    const meanA = sumA / n;
    const meanB = sumB / n;
    let cov = 0;
    let varA = 0;
    let varB = 0;
    for (let i = 0; i < n; i++) {
        cov += (a[i] - meanA) * (b[i] - meanB);
        varA += (a[i] - meanA) ** 2;
        varB += (b[i] - meanB) ** 2;
    }
    return varA <= 0 || varB <= 0 ? null : cov / Math.sqrt(varA * varB);
}

// The envelope (sample k at k / hz) read at the label's own hop, linearly interpolated, over the label's length.
export function resampleEnvelope(values: ArrayLike<number>, hz: number, hopS: number, count: number): Float64Array {
    const out = new Float64Array(count);
    const last = values.length - 1;
    for (let i = 0; i < count; i++) {
        const position = Math.min(last, i * hopS * hz);
        const lo = Math.floor(position);
        const hi = Math.min(last, lo + 1);
        out[i] = values[lo] + (values[hi] - values[lo]) * (position - lo);
    }
    return out;
}

// Events per beat that fall inside the spans, over the spans' total length in beats; null when there are no spans.
export function leakPerBeat(events: readonly number[], spans: readonly Span[], bpm: number): number | null {
    let seconds = 0;
    let inside = 0;
    for (const [start, end] of spans) {
        seconds += end - start;
        for (const t of events) if (t >= start && t < end) inside++;
    }
    return seconds <= 0 ? null : inside / ((seconds * bpm) / 60);
}

// What the replay recorded of one legacy signal: its events and, for an envelope, the samples (at `hz`).
export interface BassSignal {
    events: readonly number[];
    envelope?: ArrayLike<number>;
    hz: number;
}

export type BassFigures = Partial<Record<BassMetricId, number | null>>;

// The C3 figures of one pipeline on one label. Only the metrics of the pipeline's role are filled: the kick-role
// pipelines are measured against the kicks, the bassline one against the notes (see BASS_PIPELINE_ROLE).
export function measureBassPipeline(pipeline: BassPipeline, signal: BassSignal, label: BassSidecar): BassFigures {
    const toleranceS = (label.source === 'generated' ? BASS_TOLERANCE_MS.generated : BASS_TOLERANCE_MS.tapped) / 1000;
    const role = BASS_PIPELINE_ROLE[pipeline];
    const targets = role === 'kick' ? label.kicks : label.notes.map((note) => note.t);
    const matching = matchEvents(signal.events, targets, toleranceS);
    const lagsMs = matching.lags.map((lag) => lag * 1000);
    const figures: BassFigures = {
        'bass.lagMedianMs': median(lagsMs),
        'bass.lagP95Ms': percentile(lagsMs, 0.95),
    };
    if (role === 'kick') {
        figures['bass.kickF'] = fScore(matching, targets.length);
        figures['bass.kickLeakPerBeat'] = leakPerBeat(signal.events, label.kickAbsentSpans, label.bpm);
    } else {
        figures['bass.noteF'] = fScore(matching, targets.length);
        figures['bass.bassLeakPerBeat'] = leakPerBeat(signal.events, label.bassAbsentSpans, label.bpm);
        figures['bass.envCorr'] =
            signal.envelope === undefined || label.envelope === undefined
                ? null
                : pearson(
                      resampleEnvelope(signal.envelope, signal.hz, label.envelope.hopS, label.envelope.values.length),
                      label.envelope.values,
                  );
    }
    return figures;
}
