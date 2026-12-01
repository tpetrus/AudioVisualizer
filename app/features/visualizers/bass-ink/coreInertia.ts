// The core's weight in the focused look: it follows the same swell and beat punch as the shell, but as a heavy body on
// a spring, so it reaches a pulse a moment later, carries a little past it and settles more slowly. The two still move
// on the same data and in step, but read as two materials (user request: the inner sphere with more inertia).
// Pure and allocation-free; the scene owns the state.

// A spring's natural frequency (Hz) and damping ratio. At 2.2 Hz the core trails the shell by about 0.1 s on real
// tracks (debug:viz), and the peak of a short swell (0.03 s up, 0.3 s down) comes about 0.18 s after the shell's and at
// about three quarters of its height: a heavy body does not take a brief push in full. 0.6 lets a held swell overshoot
// by about a tenth, enough to feel weight without wobbling. Higher is lighter and closer in step.
export const CORE_INERTIA_HZ = 2.2;
export const CORE_INERTIA_DAMPING = 0.6;

// The longest step the spring takes at once: an explicit step much longer than the spring's period would blow up, so a
// long frame is cut into steps of at most this, and a stalled tab counts as at most MAX_STEP_SECONDS.
const SUBSTEP_SECONDS = 1 / 240;
const MAX_STEP_SECONDS = 0.1;

export interface Inertia {
    position: number;
    velocity: number;
}

export function createInertia(): Inertia {
    return { position: 0, velocity: 0 };
}

// Moves the body toward `target` for `seconds` and returns where it is, clamped to 0..1 (the shaders take a swell and a
// punch in 0..1, and framing.ts sizes the view for 1). The state itself is not clamped, so an overshoot that is cut off
// still swings back naturally. A target or a step that is not finite counts as 0.
export function stepInertia(
    state: Inertia,
    target: number,
    seconds: number,
    hz = CORE_INERTIA_HZ,
    damping = CORE_INERTIA_DAMPING,
): number {
    const goal = Number.isFinite(target) ? target : 0;
    let left = Number.isFinite(seconds) ? Math.min(Math.max(seconds, 0), MAX_STEP_SECONDS) : 0;
    const omega = 2 * Math.PI * hz;
    while (left > 0) {
        const h = Math.min(left, SUBSTEP_SECONDS);
        // Semi-implicit Euler: the velocity first, then the position with the new velocity, which stays stable here.
        state.velocity += (omega * omega * (goal - state.position) - 2 * damping * omega * state.velocity) * h;
        state.position += state.velocity * h;
        left -= h;
    }
    return Math.min(1, Math.max(0, state.position));
}

// Puts the body at rest at `value`, so the core picks up from what it showed when the focused look comes back on.
export function holdInertia(state: Inertia, value: number): void {
    state.position = Number.isFinite(value) ? value : 0;
    state.velocity = 0;
}
