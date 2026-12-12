import { bassInkConfig } from './bassInkConfig';

// The bass presence the standard look's shell is gated by, smoothed so the shape stops jittering. The hub's presence
// moves a little every frame, and the shell's gate (presenceLo to presenceHi in bassInkSceneConfig.swell) turns those
// small moves into visible size changes. This keeps what the eye should see and drops the rest: a presence under the
// floor is no bass at all, so troughs are flat at exactly 0; a rise is followed fast, so a peak keeps its height and
// timing; the top is held for a moment and then released along a smooth curve that lands on 0, so the small dips inside a peak and the
// fall after it never ripple from frame to frame. Allocates nothing.

export interface PresenceShaperConfig {
    // Presence under this is treated as 0.
    floor: number;
    // One-pole time constant toward a higher presence.
    attackSeconds: number;
    // How long the value holds after the presence last rose to or above it.
    holdSeconds: number;
    // One-pole time constant toward a lower presence once the hold has run out.
    releaseSeconds: number;
}

export interface PresenceShaper {
    readonly value: number;
    step(presence: number, dtSeconds: number): number;
    reset(): void;
}

export function createPresenceShaper(config: PresenceShaperConfig = bassInkConfig.presenceShaper): PresenceShaper {
    let value = 0;
    let holdLeft = 0;
    return {
        get value() {
            return value;
        },
        step(presence, dtSeconds) {
            const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
            const raw = Number.isFinite(presence) ? Math.min(1, Math.max(0, presence)) : 0;
            const target = raw < config.floor ? 0 : raw;
            if (target >= value) {
                value += (target - value) * (config.attackSeconds > 0 ? 1 - Math.exp(-dt / config.attackSeconds) : 1);
                holdLeft = config.holdSeconds;
            } else if (holdLeft > 0) {
                holdLeft -= dt;
            } else {
                // With no bass the fall aims a little below 0 and stops there, so it lands on exactly 0 in finite time
                // along the same smooth curve, instead of a tail that takes seconds to vanish or a snap at the end.
                const aim = target === 0 ? -config.floor : target;
                value += (aim - value) * (config.releaseSeconds > 0 ? 1 - Math.exp(-dt / config.releaseSeconds) : 1);
                if (value < target) value = target;
            }
            return value;
        },
        reset() {
            value = 0;
            holdLeft = 0;
        },
    };
}
