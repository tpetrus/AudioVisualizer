import { blur, createKernel, sampleLogSpectrum } from '~/features/visualizers/shared/bandLevels';
import { rigConfig, type SpectrumLevelsConfig } from './rigConfig';

// The spectrum as one 0..1 level per log-spaced frequency column, each measured against its own recent past. Bass ink's
// SpectrumField extends it with the texture its cloud reads; a lab concept reads `levels` as they are.
export class SpectrumLevels {
    readonly columns: number;
    // The level of each column now, 0..1.
    readonly levels: Float32Array;
    // Recent peak and running average (0..255) of each column, so each frequency is measured against itself.
    readonly peaks: Float32Array;
    readonly means: Float32Array;
    // False until the first frame, which seeds the averages: starting them at 0 would read every frequency as far above
    // its average for seconds, and the whole picture would swell at the start of each source.
    private seeded = false;

    private readonly sampled: Float32Array;
    private readonly blurred: Float32Array;
    private readonly kernel: Float32Array;
    private readonly levelsConfig: SpectrumLevelsConfig;

    constructor(config: SpectrumLevelsConfig = rigConfig.spectrum) {
        this.levelsConfig = config;
        this.columns = config.columns;
        this.sampled = new Float32Array(this.columns);
        this.blurred = new Float32Array(this.columns);
        this.levels = new Float32Array(this.columns);
        this.peaks = new Float32Array(this.columns);
        this.means = new Float32Array(this.columns);
        this.kernel = createKernel(config.blurSigma);
    }

    // Follows this frame's spectrum. `spectrum` is the analyser's byte frequency data.
    update(spectrum: Uint8Array, binHz: number, dtSeconds: number): void {
        const config = this.levelsConfig;
        sampleLogSpectrum(spectrum, binHz, config.lowHz, config.highHz, this.sampled);
        blur(this.sampled, this.kernel, this.blurred);
        if (!this.seeded) {
            this.means.set(this.blurred);
            this.seeded = true;
        }

        const dt = Math.max(0, dtSeconds);
        const rise = 1 - Math.exp(-dt / config.attackSeconds);
        const fall = 1 - Math.exp(-dt / config.releaseSeconds);
        const average = 1 - Math.exp(-dt / config.meanSeconds);
        for (let column = 0; column < this.columns; column++) {
            // The byte spectrum is in dB, so a frequency barely changes relative to its peak. Measured between its own
            // running average and its peak instead, a frequency moves when it rises above what it has been doing, so
            // every band bobs to its own rhythm, like the trio bars.
            const value = this.blurred[column];
            const peak = Math.max(value, this.peaks[column] * config.peakDecay);
            this.peaks[column] = peak;
            const mean = this.means[column] + (value - this.means[column]) * average;
            this.means[column] = mean;
            const normalized = value > config.peakFloor ? (value - mean) / Math.max(peak - mean, config.minRange) : 0;
            const target = Math.min(1, Math.max(0, (normalized - config.knee) / (1 - config.knee)));
            const current = this.levels[column];
            this.levels[column] = current + (target - current) * (target > current ? rise : fall);
        }
    }

    // Follows per-column targets (0..1, `columns` of them) instead of a spectrum: bass ink's focused ripple. With
    // `follow` the levels follow them with the same attack and release as `update`; without it they are the targets
    // themselves, for targets that are already smooth (the focused ripple rides the swell, and a release here made the
    // shell fall later than the core).
    write(targets: Float32Array, dtSeconds: number, follow = true): void {
        const config = this.levelsConfig;
        const dt = Math.max(0, dtSeconds);
        const rise = follow ? 1 - Math.exp(-dt / config.attackSeconds) : 1;
        const fall = follow ? 1 - Math.exp(-dt / config.releaseSeconds) : 1;
        for (let column = 0; column < this.columns; column++) {
            const target = Math.min(1, Math.max(0, targets[column]));
            const current = this.levels[column];
            this.levels[column] = current + (target - current) * (target > current ? rise : fall);
        }
    }

    // Lets the levels fall flat when nothing feeds them, so a picture settles instead of freezing mid-wave. The next
    // source is different music, so its first frame seeds the averages again.
    fade(dtSeconds: number): void {
        this.seeded = false;
        const fall = 1 - Math.exp(-Math.max(0, dtSeconds) / this.levelsConfig.releaseSeconds);
        for (let column = 0; column < this.columns; column++) {
            this.levels[column] -= this.levels[column] * fall;
        }
    }

    // A different source is different music: its first frame seeds the averages afresh. The shown levels fall on their
    // own, so the picture does not jump.
    reset(): void {
        this.seeded = false;
    }

    // Forgets everything, the shown levels and the peaks included.
    clear(): void {
        this.seeded = false;
        this.levels.fill(0);
        this.peaks.fill(0);
        this.means.fill(0);
    }
}
