// The filters of the bass stage lab live in app/features/rhythm/bass/bassDsp.ts (the tracker ships them); this file
// re-exports them and adds the onset rule only the lab's stages use. Dev only.

export {
    Biquad,
    Follower,
    LowBandFront,
    LowPass4,
    PeakFollower,
    butterworth2DelayS,
    lowPass4DelayS,
} from '../../app/features/rhythm/bass/bassDsp';

// The onset rule the envelope stages share: fires when the fast envelope passes `ratio` times the slow one and `floor`
// times the running peak, after a refractory time, and rearms when the fast envelope falls back near the slow one.
export class RiseDetector {
    private armed = true;
    private lastFire = -Infinity;

    public constructor(
        private readonly ratio: number,
        private readonly floor: number,
        private readonly refractoryS: number,
    ) {}

    public reset(): void {
        this.armed = true;
        this.lastFire = -Infinity;
    }

    public step(fast: number, slow: number, peak: number, time: number): boolean {
        if (!this.armed && fast < slow * 1.1) this.armed = true;
        if (
            this.armed &&
            fast > this.ratio * slow &&
            fast > this.floor * peak &&
            time - this.lastFire >= this.refractoryS
        ) {
            this.armed = false;
            this.lastFire = time;
            return true;
        }
        return false;
    }
}
