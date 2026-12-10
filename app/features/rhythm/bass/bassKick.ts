import {
    BASS_KICK_DECAY_TAU_S,
    BASS_KICK_LENGTH_S,
    BASS_KICK_LEVEL_FLOOR,
    BASS_KICK_REFRACTORY_S,
    BASS_KICK_SWEEP_FROM_HZ,
    BASS_KICK_SWEEP_TAU_S,
    BASS_KICK_SWEEP_TO_HZ,
    BASS_KICK_THRESHOLD,
    BASS_PEAK_TAU_S,
} from './bassConfig';
import { PeakFollower } from './bassDsp';

// What the matcher may be asked to do differently from the shipped constants (the lab and the specs).
export interface KickMatcherOptions {
    lengthS?: number;
    threshold?: number;
    refractoryS?: number;
}

// A normalized matched filter of a fixed short kick shape over the decimated low band, one correlation per low-rate
// sample. A local maximum of the correlation at or above the threshold, with enough level against the running RMS peak
// and after the refractory time, is a kick. The maximum is only known one sample after it, so `step` reports a kick one
// low-rate sample late. The shape never learns: see BASS_KICK_LENGTH_S in bassConfig.ts for why.
export class KickMatcher {
    // The correlation of the maximum the last firing `step` found (0..1), and the running level it was weighed by (0..1).
    public strength = 0;
    private readonly length: number;
    private readonly template: Float32Array;
    private readonly ring: Float32Array;
    private readonly lowRate: number;
    private readonly threshold: number;
    private readonly refractory: number;
    private readonly peak: PeakFollower;
    private writeAt = 0;
    private samples = 0;
    private energy = 0;
    private previous = 0;
    private beforePrevious = 0;
    private lastFire = -Infinity;
    private time = 0;

    public constructor(lowRate: number, options: KickMatcherOptions = {}) {
        this.lowRate = lowRate;
        this.length = Math.max(8, Math.round((options.lengthS ?? BASS_KICK_LENGTH_S) * lowRate));
        this.threshold = options.threshold ?? BASS_KICK_THRESHOLD;
        this.refractory = options.refractoryS ?? BASS_KICK_REFRACTORY_S;
        this.template = new Float32Array(this.length);
        this.ring = new Float32Array(this.length * 2);
        this.peak = new PeakFollower(BASS_PEAK_TAU_S, lowRate);
        // A kick: a sine sweeping down under a decay, as unit norm so the correlation is a cosine.
        let phase = 0;
        let sum = 0;
        for (let n = 0; n < this.length; n++) {
            const t = n / lowRate;
            const hz =
                BASS_KICK_SWEEP_TO_HZ +
                (BASS_KICK_SWEEP_FROM_HZ - BASS_KICK_SWEEP_TO_HZ) * Math.exp(-t / BASS_KICK_SWEEP_TAU_S);
            phase += (2 * Math.PI * hz) / lowRate;
            this.template[n] = Math.sin(phase) * Math.exp(-t / BASS_KICK_DECAY_TAU_S);
            sum += this.template[n] * this.template[n];
        }
        const scale = 1 / Math.sqrt(sum);
        for (let n = 0; n < this.length; n++) this.template[n] *= scale;
    }

    public reset(): void {
        this.ring.fill(0);
        this.writeAt = 0;
        this.samples = 0;
        this.energy = 0;
        this.previous = 0;
        this.beforePrevious = 0;
        this.lastFire = -Infinity;
        this.time = 0;
        this.strength = 0;
        this.peak.reset();
    }

    // One low-rate sample; true when it confirms a kick.
    public step(x: number): boolean {
        const length = this.length;
        this.time += 1 / this.lowRate;
        const old = this.ring[this.writeAt];
        this.ring[this.writeAt] = x;
        this.ring[this.writeAt + length] = x;
        this.writeAt = (this.writeAt + 1) % length;
        this.energy = Math.max(0, this.energy + x * x - old * old);
        if (this.writeAt === 0) {
            // Once per pass of the ring the running sum is summed afresh, so rounding cannot build up over hours.
            let energy = 0;
            for (let n = 0; n < length; n++) energy += this.ring[n] * this.ring[n];
            this.energy = energy;
        }
        this.samples++;
        const rms = Math.sqrt(this.energy / length);
        const peak = this.peak.step(rms);
        let dot = 0;
        const start = this.writeAt;
        for (let n = 0; n < length; n++) dot += this.ring[start + n] * this.template[n];
        const ncc = this.energy > 1e-12 ? Math.abs(dot) / Math.sqrt(this.energy) : 0;
        const fired =
            this.samples > length + 2 &&
            this.previous >= this.beforePrevious &&
            this.previous > ncc &&
            this.previous >= this.threshold &&
            rms >= BASS_KICK_LEVEL_FLOOR * peak &&
            this.time - this.lastFire >= this.refractory;
        if (fired) {
            this.lastFire = this.time;
            this.strength = this.previous * Math.min(1, rms / Math.max(peak, 1e-9));
        }
        this.beforePrevious = this.previous;
        this.previous = ncc;
        return fired;
    }
}
