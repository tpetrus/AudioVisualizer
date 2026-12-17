import { MOTION_CALM_INTENSITY, MOTION_FULL_INTENSITY, REST_MOTION_SCALE } from './spinningVortexConfig';

// How much of the bar phase's twist and sway to show for the music's slow intensity (0..1): REST_MOTION_SCALE in a calm
// passage, rising smoothly to 1 in an intense one. The intensity is already slew-limited, so the motion settles and
// builds over seconds instead of snapping. A bad value counts as calm.
export function spinningVortexMotionScale(intensity: number): number {
    const value = Number.isFinite(intensity) ? intensity : 0;
    const x = Math.min(
        1,
        Math.max(0, (value - MOTION_CALM_INTENSITY) / (MOTION_FULL_INTENSITY - MOTION_CALM_INTENSITY)),
    );
    const eased = x * x * (3 - 2 * x);
    return REST_MOTION_SCALE + (1 - REST_MOTION_SCALE) * eased;
}
