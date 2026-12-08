// The signal-processing pieces of the DJ-mix stage (decision D26): a swept resonant filter, DJ crossfade gains, sidechain
// ducking and the mastering chain (glue compressor and limiter). Everything is pure, deterministic and allocation-light;
// nothing touches the file system. Not part of the app bundle.

export type FilterKind = 'lowpass' | 'highpass' | 'bandpass';

// Samples between two updates of a swept filter's coefficients. Short enough that a sweep sounds smooth, long enough
// that the cosines are not the cost of rendering.
const SWEEP_BLOCK = 32;

// Coefficients of a second-order section (RBJ cookbook), normalized by a0.
function coefficients(
    kind: FilterKind,
    hz: number,
    q: number,
    sampleRate: number,
): [number, number, number, number, number] {
    const w = (2 * Math.PI * Math.min(hz, sampleRate * 0.45)) / sampleRate;
    const alpha = Math.sin(w) / (2 * q);
    const cos = Math.cos(w);
    const a0 = 1 + alpha;
    let b0: number;
    let b1: number;
    let b2: number;
    if (kind === 'lowpass') {
        b0 = (1 - cos) / 2;
        b1 = 1 - cos;
        b2 = b0;
    } else if (kind === 'highpass') {
        b0 = (1 + cos) / 2;
        b1 = -(1 + cos);
        b2 = b0;
    } else {
        b0 = alpha;
        b1 = 0;
        b2 = -alpha;
    }
    return [b0 / a0, b1 / a0, b2 / a0, (-2 * cos) / a0, (1 - alpha) / a0];
}

// Filters `signal` in place from sample `from` (inclusive) to `to` (exclusive) with a second-order section whose
// cutoff is `hzAt(time in seconds)`, updated every SWEEP_BLOCK samples. A constant `hzAt` is a plain filter; a moving
// one is a filter sweep, and a high `q` makes it resonant. The state starts at zero at `from`.
export function sweepFilter(
    signal: Float32Array,
    kind: FilterKind,
    hzAt: (time: number) => number,
    q: number,
    sampleRate: number,
    from = 0,
    to = signal.length,
): void {
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    const end = Math.min(to, signal.length);
    for (let start = Math.max(0, from); start < end; start += SWEEP_BLOCK) {
        const [b0, b1, b2, a1, a2] = coefficients(kind, hzAt(start / sampleRate), q, sampleRate);
        const stop = Math.min(end, start + SWEEP_BLOCK);
        for (let i = start; i < stop; i++) {
            const x0 = signal[i];
            const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
            signal[i] = y0;
            x2 = x1;
            x1 = x0;
            y2 = y1;
            y1 = y0;
        }
    }
}

// Gains of two decks at `time` during a crossfade from `start` to `end`: equal power, so the sum of the squared gains is
// 1 and the loudness does not dip in the middle. Returns the outgoing and the incoming deck's gain.
export function crossfadeGains(time: number, start: number, end: number): { outgoing: number; incoming: number } {
    const position = Math.min(1, Math.max(0, (time - start) / (end - start)));
    return { outgoing: Math.cos((position * Math.PI) / 2), incoming: Math.sin((position * Math.PI) / 2) };
}

// The cutoff in Hz of the low cut a DJ turns up on a deck: 0 means no cut. The outgoing deck's lows are cut over the
// first half of the crossfade (the swap), and the incoming deck's lows are held back until the middle of it, then
// brought in over the second half, so two basses never sound at once.
export const LOW_CUT_MAX_HZ = 320;
export function outgoingLowCutHz(time: number, start: number, end: number): number {
    const position = Math.min(1, Math.max(0, (time - start) / (end - start)));
    return position <= 0 ? 0 : LOW_CUT_MAX_HZ * Math.min(1, position * 2) ** 0.5;
}
export function incomingLowCutHz(time: number, start: number, end: number): number {
    const position = Math.min(1, Math.max(0, (time - start) / (end - start)));
    return position >= 1 ? 0 : LOW_CUT_MAX_HZ * Math.min(1, (1 - position) * 2) ** 0.5;
}

// Multiplies `signal` by a gain that drops to 1 - depth at each of `onsets` (seconds, ascending) and recovers
// exponentially with time constant `releaseS`: the pumping of a sidechain compressor keyed by the kick, applied from the
// kick's own times so it needs no detector. A 3 ms ramp into the duck avoids a click.
export function applyDuck(
    signal: Float32Array,
    onsets: readonly number[],
    depth: number,
    releaseS: number,
    sampleRate: number,
): void {
    for (let k = 0; k < onsets.length; k++) {
        const first = Math.round(onsets[k] * sampleRate);
        const next = k + 1 < onsets.length ? Math.round(onsets[k + 1] * sampleRate) : signal.length;
        // Past 6 time constants the recovery is under 0.3 percent of the depth; stop there.
        const last = Math.min(next, signal.length, first + Math.ceil(6 * releaseS * sampleRate));
        for (let i = Math.max(0, first); i < last; i++) {
            const since = (i - first) / sampleRate;
            signal[i] *= 1 - depth * Math.min(1, since / 0.003) * Math.exp(-since / releaseS);
        }
    }
}

export interface GlueConfig {
    thresholdDb: number;
    ratio: number;
    attackS: number;
    releaseS: number;
    makeupDb: number;
}

const fromDb = (db: number): number => 10 ** (db / 20);

// A feed-forward peak compressor with a smoothed level detector: the glue that holds the layers of a mix together.
export function glueCompress(signal: Float32Array, config: GlueConfig, sampleRate: number): void {
    const attack = Math.exp(-1 / (config.attackS * sampleRate));
    const release = Math.exp(-1 / (config.releaseS * sampleRate));
    const makeup = fromDb(config.makeupDb);
    let level = 0;
    for (let i = 0; i < signal.length; i++) {
        const rectified = Math.abs(signal[i]);
        const coefficient = rectified > level ? attack : release;
        level = rectified + coefficient * (level - rectified);
        const levelDb = 20 * Math.log10(Math.max(level, 1e-9));
        const reductionDb = levelDb > config.thresholdDb ? (levelDb - config.thresholdDb) * (1 - 1 / config.ratio) : 0;
        signal[i] *= makeup * fromDb(-reductionDb);
    }
}

// A limiter: the gain drops at once to keep a sample under `ceiling` and recovers with time constant `releaseS`, and a
// final clamp guarantees no sample is over the ceiling. The peak of the output is at most `ceiling`.
export function limit(signal: Float32Array, ceiling: number, releaseS: number, sampleRate: number): void {
    const release = Math.exp(-1 / (releaseS * sampleRate));
    let gain = 1;
    for (let i = 0; i < signal.length; i++) {
        const magnitude = Math.abs(signal[i]);
        const needed = magnitude > ceiling ? ceiling / magnitude : 1;
        gain = needed < gain ? needed : 1 + release * (gain - 1);
        signal[i] = Math.max(-ceiling, Math.min(ceiling, signal[i] * gain));
    }
}
