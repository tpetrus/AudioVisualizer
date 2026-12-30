import {
    STROBE_BURST_SECONDS,
    STROBE_FLASH_SECONDS,
    STROBE_LAST_FLASH_SECONDS,
    STROBE_MAX_FLASHES_PER_SECOND,
    STROBE_REST_SECONDS,
} from './dancingCharacterConfig';

// Frame times are sums of rounded steps, so an interval that is due counts as due a hair early.
const EPSILON = 1e-6;

// Decides when the opt-in strobe flashes. It runs in short bursts with a rest between them, and it counts every flash
// start, its own and the flash limiter's, so that together they never exceed STROBE_MAX_FLASHES_PER_SECOND.
//
// The other half of the budget is in ClubSet: the limiter starts nothing while a burst runs, and each strobe flash also
// restarts its minimum gap. Allocates nothing per step.
export class StrobeGovernor {
    // 1 while a flash is lit, 0 otherwise; and whether a burst is running, also true between its flashes.
    level = 0;
    active = false;

    private time = 0;
    private burstStart = -Infinity;
    private burstEnd = -Infinity;
    private flashStart = -Infinity;
    // The times of the latest flash starts, as a ring: the next slot to write holds the oldest one.
    private readonly starts = new Float64Array(STROBE_MAX_FLASHES_PER_SECOND).fill(-Infinity);
    private next = 0;
    private seenFlashes = 0;

    // `allowed` ends a burst at once when false. `cue` asks for a burst, which starts if the last one has rested long
    // enough. `flashCount` is how many flashes the limiter has started so far.
    step(allowed: boolean, cue: boolean, flashCount: number, dt: number): void {
        this.time += dt;
        if (flashCount > this.seenFlashes) this.record();
        this.seenFlashes = flashCount;

        if (this.active && (!allowed || this.time - this.burstStart >= STROBE_BURST_SECONDS)) {
            this.active = false;
            this.burstEnd = this.time;
        } else if (!this.active && allowed && cue && this.time - this.burstEnd >= STROBE_REST_SECONDS) {
            this.active = true;
            this.burstStart = this.time;
            this.flashStart = -Infinity;
        }

        if (
            this.active &&
            this.time - this.burstStart < STROBE_LAST_FLASH_SECONDS &&
            this.time - this.flashStart >= 1 / STROBE_MAX_FLASHES_PER_SECOND - EPSILON &&
            // The oldest of the latest eight starts has to be over a second old before a ninth may follow.
            this.time - this.starts[this.next] > 1 + EPSILON
        ) {
            this.flashStart = this.time;
            this.record();
        }
        this.level = this.active && this.time - this.flashStart < STROBE_FLASH_SECONDS - EPSILON ? 1 : 0;
    }

    private record(): void {
        this.starts[this.next] = this.time;
        this.next = (this.next + 1) % this.starts.length;
    }
}
