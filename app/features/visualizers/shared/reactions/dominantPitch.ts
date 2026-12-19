import { reactionConfig, type PitchConfig } from './reactionConfig';

const BINS = 12;

// Follows the strongest of the 12 pitch classes, but slowly and with hysteresis: chroma flickers between neighbors in
// real music, and a palette that flickers with it would be unwatchable.
export class DominantPitch {
    // -1 until the chroma has had any energy.
    pitchClass = -1;
    private readonly smoothed = new Float32Array(BINS);
    private seeded = false;
    private challenger = -1;
    private challengerSeconds = 0;
    private readonly config: PitchConfig;

    constructor(config: PitchConfig = reactionConfig.pitch) {
        this.config = config;
    }

    update(chroma: Float32Array, dtSeconds: number): void {
        const config = this.config;
        const smoothed = this.smoothed;
        const dt = Math.max(0, dtSeconds);
        if (this.seeded) {
            const alpha = 1 - Math.exp(-dt / config.smoothingTauSeconds);
            for (let i = 0; i < BINS; i++) {
                smoothed[i] += (chroma[i] - smoothed[i]) * alpha;
            }
        } else {
            // Start from the first reading instead of from zero, so the first frames are not biased to silence.
            smoothed.set(chroma.subarray(0, BINS));
            this.seeded = true;
        }

        let best = 0;
        for (let i = 1; i < BINS; i++) {
            if (smoothed[i] > smoothed[best]) {
                best = i;
            }
        }
        if (smoothed[best] < config.minEnergy) {
            return;
        }
        if (this.pitchClass < 0) {
            this.pitchClass = best;
            return;
        }
        if (best === this.pitchClass || smoothed[best] < smoothed[this.pitchClass] + config.hysteresisMargin) {
            this.challenger = -1;
            this.challengerSeconds = 0;
            return;
        }
        if (best !== this.challenger) {
            this.challenger = best;
            this.challengerSeconds = 0;
        }
        this.challengerSeconds += dt;
        if (this.challengerSeconds >= config.dwellSeconds) {
            this.pitchClass = best;
            this.challenger = -1;
            this.challengerSeconds = 0;
        }
    }
}
