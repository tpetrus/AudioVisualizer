import {
    DOMINANT_FALL_TAU,
    DOMINANT_FLOOR,
    DOMINANT_HOLD_SECONDS,
    DOMINANT_MARGIN,
    DOMINANT_RISE_TAU,
    SALIENCE_GATE_MAX_DT,
} from './layerConfig';
import { NO_DOMINANT_LAYER } from './types';

// Picks which of drums, bassline and lead stands out most now, as an index into DOMINANT_LAYERS (types.ts) or
// NO_DOMINANT_LAYER. It is meant for an accent's color or shape, so it must not flicker: the scores are smoothed, a
// candidate has to lead by a margin, and the lead has to hold for a while before the answer changes.
//
// Pure and allocation-free: all state is numbers.
export class DominantLayer {
    // The answer of the last step.
    public value = NO_DOMINANT_LAYER;
    private readonly scores = [0, 0, 0];
    // The candidate that is waiting out the hold, or the current value when none is.
    private pending = NO_DOMINANT_LAYER;
    private pendingSeconds = 0;
    private sinceSwitch = DOMINANT_HOLD_SECONDS;

    public reset(): void {
        this.value = NO_DOMINANT_LAYER;
        this.scores[0] = 0;
        this.scores[1] = 0;
        this.scores[2] = 0;
        this.pending = NO_DOMINANT_LAYER;
        this.pendingSeconds = 0;
        this.sinceSwitch = DOMINANT_HOLD_SECONDS;
    }

    // `drums`, `bassline` and `lead` are the layer values (0..1) of this step, `dt` its length in seconds (clamped).
    public step(drums: number, bassline: number, lead: number, dt: number): number {
        const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, SALIENCE_GATE_MAX_DT) : 0;
        const scores = this.scores;
        this.smooth(0, drums, step);
        this.smooth(1, bassline, step);
        this.smooth(2, lead, step);

        let best = 0;
        for (let i = 1; i < scores.length; i++) {
            if (scores[i] > scores[best]) best = i;
        }
        const current = this.value;
        let target = current;
        if (scores[best] < DOMINANT_FLOOR) {
            target = NO_DOMINANT_LAYER;
        } else if (current === NO_DOMINANT_LAYER || scores[current] < DOMINANT_FLOOR) {
            target = best;
        } else if (best !== current && scores[best] > scores[current] + DOMINANT_MARGIN) {
            target = best;
        }

        this.sinceSwitch += step;
        if (target === current) {
            this.pending = current;
            this.pendingSeconds = 0;
            return current;
        }
        if (target !== this.pending) {
            this.pending = target;
            this.pendingSeconds = 0;
        }
        this.pendingSeconds += step;
        if (this.pendingSeconds >= DOMINANT_HOLD_SECONDS && this.sinceSwitch >= DOMINANT_HOLD_SECONDS) {
            this.value = target;
            this.pendingSeconds = 0;
            this.sinceSwitch = 0;
        }
        return this.value;
    }

    private smooth(index: number, raw: number, dt: number): void {
        const score = this.scores[index];
        const value = Number.isFinite(raw) && raw > 0 ? raw : 0;
        const tau = value > score ? DOMINANT_RISE_TAU : DOMINANT_FALL_TAU;
        this.scores[index] = score + (value - score) * (1 - Math.exp(-dt / tau));
    }
}
