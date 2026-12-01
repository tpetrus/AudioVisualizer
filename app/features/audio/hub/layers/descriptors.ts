import {
    BRIGHTNESS_MAX_HZ,
    BRIGHTNESS_MIN_HZ,
    BRIGHTNESS_TAU,
    DESCRIPTOR_HISTORY_HOPS,
    FLATNESS_EPSILON,
    HARMONIC_MIN_HOPS,
    HARMONIC_WINDOW_SECONDS,
    LAYER_GATES,
    LAYER_MAX_STEP_SECONDS,
    LEAD_FALL_TAU,
    LEAD_MAX_HZ,
    LEAD_MIN_HZ,
    LEAD_RISE_TAU,
    LEVEL_FLOOR_DB,
    LEVEL_SPAN_DB,
    PERCUSSIVE_FALL_TAU,
    PERCUSSIVE_RISE_TAU,
    SALIENCE_GATE_REST,
} from './layerConfig';
import { SalienceGate } from './salienceGate';

// The descriptors of one analyser hop.
export interface DescriptorFrame {
    // Gated lead presence, 0..1.
    lead: number;
    // Percussive energy over total energy, 0..1; meaningful only when `percussiveValid`.
    percussive: number;
    // False while fewer than HARMONIC_MIN_HOPS hops are in the window: the caller falls back to the hub's onsets.
    percussiveValid: boolean;
    // Normalized spectral centroid, 0 dark, 1 bright.
    brightness: number;
}

function clamp01(value: number): number {
    return value < 0 ? 0 : value > 1 ? 1 : value;
}

// One-pole follower with a fast rise and a slow fall, the step `dt` in seconds.
function follow(current: number, target: number, dt: number, riseTau: number, fallTau: number): number {
    const tau = target > current ? riseTau : fallTau;
    return current + (target - current) * (1 - Math.exp(-dt / tau));
}

function snap(value: number): number {
    return value < SALIENCE_GATE_REST ? 0 : value;
}

// Computes lead, percussive and brightness from linear power spectra, one hop at a time. They are heuristics:
//
// - brightness: the spectral centroid on a log scale from BRIGHTNESS_MIN_HZ to BRIGHTNESS_MAX_HZ.
// - percussive: a causal harmonic/percussive split. The harmonic part of each bin is the median of that bin over the
//   last HARMONIC_WINDOW_SECONDS of hops (a held partial keeps its level, a hit does not), and what the newest hop has
//   above it is percussive. The window is in time, so the render rate does not change the result.
// - lead: the harmonic energy between LEAD_MIN_HZ and LEAD_MAX_HZ as a share of the total, times how tonal that range is
//   (1 minus its spectral flatness), followed with a slow fall and passed through a salience gate.
//
// Everything is zero below a level floor, so room hiss and silence read 0. Allocates only in the constructor.
export class LayerDescriptors {
    private readonly binCount: number;
    private readonly binHz: number;
    private readonly history: Float32Array[];
    private readonly times: Float64Array;
    // Slots of the hops inside the window, newest first.
    private readonly window: Int32Array;
    private readonly column: Float32Array;
    private readonly leadGate = new SalienceGate(LAYER_GATES.lead);
    private readonly leadLow: number;
    private readonly leadHigh: number;
    private head = 0;
    private count = 0;
    private lastTime = -Infinity;
    private leadFollower = 0;
    private percussiveFollower = 0;
    private brightnessFollower = 0;

    constructor(binCount: number, binHz: number) {
        this.binCount = binCount;
        this.binHz = binHz;
        this.history = Array.from({ length: DESCRIPTOR_HISTORY_HOPS }, () => new Float32Array(binCount));
        this.times = new Float64Array(DESCRIPTOR_HISTORY_HOPS);
        this.window = new Int32Array(DESCRIPTOR_HISTORY_HOPS);
        this.column = new Float32Array(DESCRIPTOR_HISTORY_HOPS);
        this.leadLow = Math.min(binCount - 1, Math.max(0, Math.ceil(LEAD_MIN_HZ / binHz)));
        this.leadHigh = Math.min(binCount - 1, Math.floor(LEAD_MAX_HZ / binHz));
    }

    public reset(): void {
        this.head = 0;
        this.count = 0;
        this.lastTime = -Infinity;
        this.leadFollower = 0;
        this.percussiveFollower = 0;
        this.brightnessFollower = 0;
        this.leadGate.reset();
    }

    // Takes the hop at audio time `time` with its linear power spectrum and writes the descriptors into `out`.
    public process(time: number, power: Float32Array, out: DescriptorFrame): void {
        const capacity = DESCRIPTOR_HISTORY_HOPS;
        // A clock that went back or a long gap: the held hops describe other music.
        if (this.count > 0 && (time <= this.lastTime || time - this.lastTime > LAYER_MAX_STEP_SECONDS)) {
            this.reset();
        }
        const fresh = this.count === 0;
        const dt = fresh ? 0 : time - this.lastTime;
        this.lastTime = time;
        this.history[this.head].set(power);
        this.times[this.head] = time;
        this.head = (this.head + 1) % capacity;
        this.count = Math.min(this.count + 1, capacity);

        let held = 0;
        for (let i = 0; i < this.count; i++) {
            const slot = (this.head - 1 - i + capacity) % capacity;
            if (this.times[slot] < time - HARMONIC_WINDOW_SECONDS) break;
            this.window[held++] = slot;
        }
        const split = held >= HARMONIC_MIN_HOPS;

        const binCount = this.binCount;
        const column = this.column;
        let total = 0;
        let weighted = 0;
        let excess = 0;
        let harmonicInLead = 0;
        let sumInLead = 0;
        let logSumInLead = 0;
        for (let k = 0; k < binCount; k++) {
            const p = power[k];
            total += p;
            weighted += p * (k + 0.5);
            let harmonic = p;
            if (split) {
                // The median of this bin over the window, by insertion sort of the few values held.
                for (let j = 0; j < held; j++) {
                    const value = this.history[this.window[j]][k];
                    let m = j;
                    while (m > 0 && column[m - 1] > value) {
                        column[m] = column[m - 1];
                        m--;
                    }
                    column[m] = value;
                }
                harmonic = Math.min(p, column[held >> 1]);
                excess += p - harmonic;
            }
            if (k >= this.leadLow && k <= this.leadHigh) {
                harmonicInLead += harmonic;
                sumInLead += p;
                logSumInLead += Math.log(p + FLATNESS_EPSILON);
            }
        }

        const levelDb = 10 * Math.log10(total / binCount + 1e-30);
        const level = clamp01((levelDb - LEVEL_FLOOR_DB) / LEVEL_SPAN_DB);

        // The centroid on a log frequency scale; with no power at all the hop reads dark.
        const centroidHz = total > 0 ? (weighted / total) * this.binHz : 0;
        const brightnessRaw =
            centroidHz > BRIGHTNESS_MIN_HZ
                ? clamp01(Math.log(centroidHz / BRIGHTNESS_MIN_HZ) / Math.log(BRIGHTNESS_MAX_HZ / BRIGHTNESS_MIN_HZ))
                : 0;

        // Flatness of the lead range: the geometric over the arithmetic mean, 1 for noise and about 0 for a few partials.
        const leadBins = this.leadHigh - this.leadLow + 1;
        let tonal = 0;
        if (leadBins > 0 && total > 0) {
            const flatness = clamp01(Math.exp(logSumInLead / leadBins) / (sumInLead / leadBins + FLATNESS_EPSILON));
            tonal = (harmonicInLead / total) * (1 - flatness);
        }

        const step = dt;
        // The first hop after a restart seeds the followers, so a tone already playing does not rise from 0 as an event.
        this.brightnessFollower = fresh
            ? brightnessRaw * level
            : follow(this.brightnessFollower, brightnessRaw * level, step, BRIGHTNESS_TAU, BRIGHTNESS_TAU);
        this.leadFollower = fresh
            ? tonal * level
            : follow(this.leadFollower, tonal * level, step, LEAD_RISE_TAU, LEAD_FALL_TAU);
        if (split) {
            const percussiveRaw = total > 0 ? clamp01(excess / total) : 0;
            this.percussiveFollower = follow(
                this.percussiveFollower,
                percussiveRaw * level,
                step,
                PERCUSSIVE_RISE_TAU,
                PERCUSSIVE_FALL_TAU,
            );
        }

        out.brightness = snap(this.brightnessFollower);
        out.percussive = snap(this.percussiveFollower);
        out.percussiveValid = split;
        out.lead = this.leadGate.step(this.leadFollower, step);
    }
}
