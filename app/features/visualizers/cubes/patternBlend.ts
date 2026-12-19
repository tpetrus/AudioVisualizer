import { FORMATION_COUNT } from '~/features/visualizers/shared/reactions/reactionTypes';

// The pattern a grid starts with, and always has with Focused off: today's columns.
export const COLUMNS_PATTERN = 0;

// How much each grid pattern shows, moving linearly from wherever it is to one target pattern. The weights always sum to
// 1 and a frame moves at most `seconds / duration` of the total, also when a new target arrives mid-blend, so no cube can
// jump. Written in place, allocates nothing.
export class PatternBlend {
    readonly weights = new Float32Array(FORMATION_COUNT);
    private readonly start = new Float32Array(FORMATION_COUNT);
    private target = COLUMNS_PATTERN;
    private progress = 1;
    private duration = 1;

    constructor() {
        this.weights[COLUMNS_PATTERN] = 1;
    }

    // True once only the target pattern shows.
    get settled(): boolean {
        return this.progress >= 1;
    }

    // The pattern that shows most.
    get leading(): number {
        let best = 0;
        for (let i = 1; i < FORMATION_COUNT; i++) {
            if (this.weights[i] > this.weights[best]) best = i;
        }
        return best;
    }

    // True while `pattern` is where the blend ends, whether it is still moving or not.
    headsTo(pattern: number): boolean {
        return this.target === pattern;
    }

    // Starts moving toward `pattern` from the weights shown now.
    to(pattern: number, seconds: number): void {
        this.start.set(this.weights);
        this.target = pattern;
        this.duration = seconds;
        this.progress = 0;
    }

    step(seconds: number): void {
        if (this.settled) return;
        this.progress = this.duration > 0 ? Math.min(1, this.progress + seconds / this.duration) : 1;
        for (let i = 0; i < FORMATION_COUNT; i++) {
            const end = i === this.target ? 1 : 0;
            // Exactly the end value once settled, so a lone pattern draws without a trace of the others.
            this.weights[i] = this.settled ? end : this.start[i] + (end - this.start[i]) * this.progress;
        }
    }
}
