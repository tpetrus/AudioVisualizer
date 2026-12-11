// Offline low-band analysis of the track for the bass taps: low-band energy onsets (to snap kick taps to) and a pitch
// estimate (for bass-note taps). Pure functions over mono samples. Not part of the app bundle.

export const LOW_BAND_HZ = 150;
// Never moves a tap further than this, whatever the tapper's noise floor.
export const MAX_SNAP_SECONDS = 0.06;
const MIN_SNAP_SECONDS = 0.02;
const NOISE_FLOOR_MULTIPLE = 3;
const HOP_SECONDS = 0.002;

// Two cascaded one-pole low-pass filters (12 dB per octave): enough to keep the low band without a filter library.
export function lowPass(samples: Float32Array, sampleRate: number, cutoffHz: number): Float32Array {
    const alpha = 1 - Math.exp((-2 * Math.PI * cutoffHz) / sampleRate);
    const out = new Float32Array(samples.length);
    let a = 0;
    let b = 0;
    for (let i = 0; i < samples.length; i++) {
        a += alpha * (samples[i] - a);
        b += alpha * (a - b);
        out[i] = b;
    }
    return out;
}

// Seconds of the rises in low-band energy: the energy per 2 ms hop (over a 4 ms window), its positive differences, and
// the local maxima of those above a fifth of their 95th percentile.
export function lowBandOnsets(samples: Float32Array, sampleRate: number): number[] {
    const low = lowPass(samples, sampleRate, LOW_BAND_HZ);
    const hop = Math.max(1, Math.round(sampleRate * HOP_SECONDS));
    const frames = Math.floor(low.length / hop) - 1;
    if (frames < 3) return [];
    const energy = new Float64Array(frames);
    for (let f = 0; f < frames; f++) {
        let sum = 0;
        for (let i = f * hop; i < (f + 2) * hop; i++) sum += low[i] * low[i];
        energy[f] = Math.sqrt(sum / (2 * hop));
    }
    const flux = new Float64Array(frames);
    for (let f = 1; f < frames; f++) flux[f] = Math.max(0, energy[f] - energy[f - 1]);
    const sorted = Array.from(flux).sort((a, b) => a - b);
    const threshold = 0.2 * sorted[Math.floor(0.95 * (sorted.length - 1))];
    if (threshold <= 0) return [];
    const onsets: number[] = [];
    for (let f = 1; f < frames - 1; f++) {
        if (flux[f] > threshold && flux[f] >= flux[f - 1] && flux[f] > flux[f + 1]) onsets.push((f * hop) / sampleRate);
    }
    return onsets;
}

export interface SnapResult {
    times: number[];
    snapped: number;
}

// The window a tap may move in: a few times the tapper's own noise floor, between 20 and 60 ms.
export function snapWindowSeconds(noiseFloorMs: number): number {
    return Math.min(MAX_SNAP_SECONDS, Math.max(MIN_SNAP_SECONDS, (NOISE_FLOOR_MULTIPLE * noiseFloorMs) / 1000));
}

// Moves each (already calibrated) tap to the nearest onset within the window; a tap with none in reach stays. Two taps
// landing on one onset become one kick.
export function snapTaps(taps: readonly number[], onsets: readonly number[], windowSeconds: number): SnapResult {
    let snapped = 0;
    const moved = taps.map((tap) => {
        let best = tap;
        let bestDistance = windowSeconds;
        for (const onset of onsets) {
            const distance = Math.abs(onset - tap);
            if (distance <= bestDistance) {
                best = onset;
                bestDistance = distance;
            }
        }
        if (best !== tap) snapped++;
        return best;
    });
    const times = moved.filter((time, i) => i === 0 || time !== moved[i - 1]);
    return { times, snapped };
}

const PITCH_MIN_HZ = 30;
const PITCH_MAX_HZ = 250;
const PITCH_SKIP_SECONDS = 0.03;
const PITCH_WINDOW_SECONDS = 0.15;
// A normalized autocorrelation peak below this is not a pitch.
const PITCH_MIN_CORRELATION = 0.6;
// The shortest lag within this fraction of the best peak wins, so an octave below is not preferred to the true pitch.
const PITCH_PEAK_TOLERANCE = 0.9;

// The fundamental of the bass note starting at `onset`, from the normalized autocorrelation of the low-passed signal in
// the 150 ms after the attack, or undefined when no clear period is found (the note is then skipped, since C2 forbids a
// pitch of 0).
export function estimateHz(low: Float32Array, sampleRate: number, onset: number): number | undefined {
    const start = Math.floor((onset + PITCH_SKIP_SECONDS) * sampleRate);
    const length = Math.floor(PITCH_WINDOW_SECONDS * sampleRate);
    const minLag = Math.floor(sampleRate / PITCH_MAX_HZ);
    const maxLag = Math.ceil(sampleRate / PITCH_MIN_HZ);
    if (start < 0 || start + length + maxLag > low.length) return undefined;
    let energy = 0;
    for (let i = 0; i < length; i++) energy += low[start + i] * low[start + i];
    if (energy === 0) return undefined;
    const correlation = new Float64Array(maxLag + 2);
    for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
        let sum = 0;
        let shifted = 0;
        for (let i = 0; i < length; i++) {
            sum += low[start + i] * low[start + i + lag];
            shifted += low[start + i + lag] * low[start + i + lag];
        }
        correlation[lag] = shifted === 0 ? 0 : sum / Math.sqrt(energy * shifted);
    }
    let best = 0;
    for (let lag = minLag; lag <= maxLag; lag++) best = Math.max(best, correlation[lag]);
    if (best < PITCH_MIN_CORRELATION) return undefined;
    for (let lag = minLag; lag <= maxLag; lag++) {
        const isPeak = correlation[lag] >= correlation[lag - 1] && correlation[lag] >= correlation[lag + 1];
        if (isPeak && correlation[lag] >= PITCH_PEAK_TOLERANCE * best) return sampleRate / lag;
    }
    return undefined;
}
