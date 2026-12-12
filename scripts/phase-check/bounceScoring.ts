// Pure scoring of the offline bounce check: how well the beat-trusted bounce lands on the tapped beats of a track, how
// much of the track after the first tempo lock the beats mode holds, and how often the mode flips. No audio and no app
// state here; bounce.ts feeds it the per-tick series.

export interface BounceSeries {
    // Seconds on the audio clock, one per render tick.
    time: Float64Array;
    // The composed bounce with the phase scale at 1 and no swell.
    value: Float32Array;
    // The dominant bounce mode per tick: 0 beats, 1 phase, 2 swell.
    mode: Uint8Array;
    // Whether the tempo confidence had passed the enter threshold with a tempo, per tick.
    locked: Uint8Array;
}

export interface BounceScore {
    peaks: number;
    medianErrorMs: number | null;
    p90ErrorMs: number | null;
    // Share of the ticks from the first lock on that are in the beats mode, or null when never locked.
    beatsCoverage: number | null;
    modeChangesPerMinute: number | null;
    beatsTicks: number;
    ticks: number;
}

// The q-quantile (0..1) of an unsorted list by linear interpolation; null for an empty one.
export function quantile(values: readonly number[], q: number): number | null {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const position = Math.min(1, Math.max(0, q)) * (sorted.length - 1);
    const low = Math.floor(position);
    const high = Math.ceil(position);
    return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

// Local maxima of `value` at or above `threshold` while `keep(index)` holds, as tick indices. A peak rises from the
// previous tick and is not exceeded by the next, so a plateau counts once at its start.
export function findPeaks(value: ArrayLike<number>, threshold: number, keep: (index: number) => boolean): number[] {
    const peaks: number[] = [];
    for (let i = 1; i < value.length - 1; i++) {
        if (value[i] >= threshold && value[i] > value[i - 1] && value[i] >= value[i + 1] && keep(i)) peaks.push(i);
    }
    return peaks;
}

// Absolute distance in ms from each time to the nearest label (labels sorted ascending).
export function nearestErrorsMs(times: readonly number[], labels: readonly number[]): number[] {
    const errors: number[] = [];
    if (labels.length === 0) return errors;
    let j = 0;
    for (const t of times) {
        while (j + 1 < labels.length && Math.abs(labels[j + 1] - t) <= Math.abs(labels[j] - t)) j++;
        errors.push(Math.abs(labels[j] - t) * 1000);
    }
    return errors;
}

export function scoreBounce(series: BounceSeries, labels: readonly number[], peakThreshold = 0.5): BounceScore {
    const { time, value, mode, locked } = series;
    const ticks = time.length;
    const sortedLabels = [...labels].sort((a, b) => a - b);
    // The taps often cover only part of a track, so a peak outside the tapped span (less half a second) is not judged.
    const spanStart = sortedLabels.length > 0 ? sortedLabels[0] - 0.5 : -Infinity;
    const spanEnd = sortedLabels.length > 0 ? sortedLabels[sortedLabels.length - 1] + 0.5 : Infinity;
    const peakIndices = findPeaks(
        value,
        peakThreshold,
        (i) => mode[i] === 0 && time[i] >= spanStart && time[i] <= spanEnd,
    );
    const errors = nearestErrorsMs(
        peakIndices.map((i) => time[i]),
        sortedLabels,
    );
    let beatsTicks = 0;
    for (let i = 0; i < ticks; i++) if (mode[i] === 0) beatsTicks++;
    let first = -1;
    for (let i = 0; i < ticks; i++) {
        if (locked[i]) {
            first = i;
            break;
        }
    }
    let coverage: number | null = null;
    let changes: number | null = null;
    if (first >= 0 && ticks - first > 1) {
        let inBeats = 0;
        let flips = 0;
        for (let i = first; i < ticks; i++) {
            if (mode[i] === 0) inBeats++;
            if (i > first && mode[i] !== mode[i - 1]) flips++;
        }
        coverage = inBeats / (ticks - first);
        const minutes = (time[ticks - 1] - time[first]) / 60;
        changes = minutes > 0 ? flips / minutes : null;
    }
    return {
        peaks: peakIndices.length,
        medianErrorMs: quantile(errors, 0.5),
        p90ErrorMs: quantile(errors, 0.9),
        beatsCoverage: coverage,
        modeChangesPerMinute: changes,
        beatsTicks,
        ticks,
    };
}

// The AC4 and AC14 floors a tracked track must meet; a beatless track instead must never enter the beats mode.
export function bounceFailures(name: string, score: BounceScore, beatless: boolean): string[] {
    const failures: string[] = [];
    if (beatless) {
        if (score.beatsTicks > 0) failures.push(`${name}: entered the beats mode for ${score.beatsTicks} ticks`);
        return failures;
    }
    if (score.medianErrorMs === null || score.medianErrorMs > 50)
        failures.push(`${name}: median peak error over 50 ms`);
    if (score.p90ErrorMs === null || score.p90ErrorMs > 100) failures.push(`${name}: p90 peak error over 100 ms`);
    if (score.beatsCoverage === null || score.beatsCoverage < 0.8) failures.push(`${name}: beats coverage under 80%`);
    if (score.modeChangesPerMinute === null || score.modeChangesPerMinute > 2) {
        failures.push(`${name}: more than 2 mode changes per minute`);
    }
    return failures;
}
