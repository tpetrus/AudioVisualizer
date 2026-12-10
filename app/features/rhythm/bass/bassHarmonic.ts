import {
    BASS_ENV_ATTACK_S,
    BASS_ENV_RELEASE_S,
    BASS_ENV_WARMUP_S,
    BASS_HPSS_MEDIAN_FRAMES,
    BASS_HPSS_MIN_FRAMES,
    BASS_HPSS_WINDOW,
    BASS_LOW_BAND_HZ,
    BASS_PEAK_TAU_S,
} from './bassConfig';
import { Follower, PeakFollower } from './bassDsp';

// The harmonic part of the low band's short spectrum, as a level against its running peak. The split is the hub's causal
// median (descriptors.ts): a bin is harmonic up to its median over the last frames and the rest is percussive, so a kick,
// which is there for one or two frames, drops out and a held bass note stays. The window is Hann-weighted and only the
// bins up to BASS_LOW_BAND_HZ are computed (a partial DFT, a handful of bins).
export class HarmonicEnvelope {
    // The harmonic level over its running peak, about 0..1.
    public level = 0;
    private readonly size = BASS_HPSS_WINDOW;
    private readonly bins: number;
    private readonly cos: Float32Array;
    private readonly sin: Float32Array;
    private readonly history: Float32Array;
    private readonly column: Float32Array;
    private readonly power: Float32Array;
    private readonly depth = BASS_HPSS_MEDIAN_FRAMES;
    private readonly follower: Follower;
    private readonly peak: PeakFollower;
    private readonly warmupFrames: number;
    private slot = 0;
    private frames = 0;

    public constructor(lowRate: number, frameRate: number) {
        this.bins = Math.max(2, Math.floor((BASS_LOW_BAND_HZ * this.size) / lowRate));
        this.cos = new Float32Array(this.bins * this.size);
        this.sin = new Float32Array(this.bins * this.size);
        for (let k = 0; k < this.bins; k++) {
            for (let n = 0; n < this.size; n++) {
                const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / this.size);
                const angle = (-2 * Math.PI * (k + 1) * n) / this.size;
                this.cos[k * this.size + n] = hann * Math.cos(angle);
                this.sin[k * this.size + n] = hann * Math.sin(angle);
            }
        }
        this.history = new Float32Array(this.depth * this.bins);
        this.column = new Float32Array(this.depth);
        this.power = new Float32Array(this.bins);
        this.follower = new Follower(BASS_ENV_ATTACK_S, BASS_ENV_RELEASE_S, frameRate);
        this.peak = new PeakFollower(BASS_PEAK_TAU_S, frameRate);
        this.warmupFrames = Math.max(1, Math.round(BASS_ENV_WARMUP_S * frameRate));
    }

    public reset(): void {
        this.history.fill(0);
        this.slot = 0;
        this.frames = 0;
        this.level = 0;
        this.follower.reset();
        this.peak.reset();
    }

    // One frame: the last `size` low-rate samples are ring[start .. start + size).
    public step(ring: Float32Array, start: number): number {
        const size = this.size;
        for (let k = 0; k < this.bins; k++) {
            let re = 0;
            let im = 0;
            const base = k * size;
            for (let n = 0; n < size; n++) {
                const v = ring[start + n];
                re += v * this.cos[base + n];
                im += v * this.sin[base + n];
            }
            const p = re * re + im * im;
            this.power[k] = p;
            this.history[this.slot * this.bins + k] = p;
        }
        const held = Math.min(this.depth, this.frames + 1);
        const split = this.frames + 1 >= BASS_HPSS_MIN_FRAMES;
        let harmonic = 0;
        for (let k = 0; k < this.bins; k++) {
            const p = this.power[k];
            let h = p;
            if (split) {
                // Insertion sort of this bin's history into the scratch column, then its median.
                for (let j = 0; j < held; j++) {
                    const value = this.history[j * this.bins + k];
                    let m = j;
                    while (m > 0 && this.column[m - 1] > value) {
                        this.column[m] = this.column[m - 1];
                        m--;
                    }
                    this.column[m] = value;
                }
                h = Math.min(p, this.column[held >> 1]);
            }
            harmonic += h;
        }
        this.slot = (this.slot + 1) % this.depth;
        this.frames++;
        const fast = this.follower.step(Math.sqrt(harmonic));
        const peak = this.peak.step(fast);
        // The peak knows nothing yet right after a start or a reset, when the level would read full whatever the bass, so the
        // level eases in over BASS_ENV_WARMUP_S.
        const warm = Math.min(1, this.frames / this.warmupFrames);
        this.level = peak > 0 ? (warm * fast) / peak : 0;
        return this.level;
    }
}
