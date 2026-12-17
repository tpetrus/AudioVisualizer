import {
    MOTION_CALM_INTENSITY,
    MOTION_FULL_INTENSITY,
    RAY_COUNTER_RATE,
    RAY_REST_SCALE,
    RAY_TURN_RATE,
    REST_MOTION_SCALE,
    TWO_PI,
} from './spinningVortexConfig';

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

// The flare's two ray phases, each wrapped to [0, 2pi). The shader adds them to whole multiples of the angle, so the
// wrap never shows.
export interface RayPhases {
    main: number;
    counter: number;
}

export function createRayPhases(): RayPhases {
    return { main: 0, counter: 0 };
}

function wrapTurn(x: number): number {
    const r = x - TWO_PI * Math.floor(x / TWO_PI);
    return r >= TWO_PI ? 0 : r;
}

// Turns the flare by one frame, in place. The pace follows the motion scale of the intensity, with RAY_REST_SCALE as
// its floor, and the speed control scales it like the travel. A bad frame time or speed turns nothing.
export function advanceRayPhases(phases: RayPhases, dtSeconds: number, intensity: number, speed: number): void {
    const dt = Number.isFinite(dtSeconds) ? Math.max(0, dtSeconds) : 0;
    const pace = Number.isFinite(speed) ? Math.max(0, speed) : 0;
    const motion = spinningVortexMotionScale(intensity);
    const step = dt * pace * (RAY_REST_SCALE + (1 - RAY_REST_SCALE) * motion);
    phases.main = wrapTurn(phases.main + step * RAY_TURN_RATE);
    phases.counter = wrapTurn(phases.counter + step * RAY_COUNTER_RATE);
}
