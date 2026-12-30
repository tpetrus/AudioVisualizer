import { hash01 } from '~/features/visualizers/shared/reactions/hash01';

// Pure motion helpers the cat concepts share (contract C2 of docs/plans/lab-cat-visualizers). Every function returns a
// finite value for any input. Beat-timed motion takes HubSignals.beatPosition, which only increases; beatPhase and
// barPhase can jump when the tempo lock comes or goes.

const TAU = Math.PI * 2;

function finite(value: number, fallback = 0): number {
    return Number.isFinite(value) ? value : fallback;
}

export function clamp01(value: number): number {
    return Math.min(1, Math.max(0, finite(value)));
}

// 0..1 with a flat start and end.
export function smooth01(value: number): number {
    const t = clamp01(value);
    return t * t * (3 - 2 * t);
}

// The 0..1 fraction of a beat position, 0 for anything not finite.
export function beatFraction(beatPosition: number): number {
    const position = finite(beatPosition);
    return position - Math.floor(position);
}

// The strength of a big moment `ageSeconds` after it started: rises over `attack`, stays at 1 for `hold` and falls over
// `release` (all in seconds). 0 before the first one (an age of SIGNAL_NEVER) and once it is over.
export function transitionEnvelope(ageSeconds: number, attack: number, hold: number, release: number): number {
    const age = finite(ageSeconds, -1);
    const a = Math.max(0, finite(attack));
    const h = Math.max(0, finite(hold));
    const r = Math.max(0, finite(release));
    if (age < 0 || age >= a + h + r) return 0;
    if (age < a) return smooth01(age / a);
    if (age <= a + h) return 1;
    return smooth01(1 - (age - a - h) / r);
}

// A damped wobble that starts on every beat, about -amount..amount and 0 on the beat itself, so it never jumps from one
// beat to the next.
export function beatJiggle(beatPosition: number, amount: number): number {
    const phase = beatFraction(beatPosition);
    return finite(amount) * Math.sin(TAU * 2 * phase) * Math.exp(-3.5 * phase);
}

// A slow wander in -1..1 that never repeats exactly; each seed gets its own phase and pace.
export function idleSway(time: number, seed: number): number {
    const t = finite(time);
    const s = Math.round(finite(seed));
    const pace = 0.35 + 0.25 * hash01(s, 5, 1);
    return 0.65 * Math.sin(t * pace + TAU * hash01(s, 5, 2)) + 0.35 * Math.sin(t * pace * 2.3 + TAU * hash01(s, 5, 3));
}

// The distance at which a perspective camera with a vertical field of view of `fovDegrees` sees all of a
// width x height rectangle, whatever the canvas's aspect ratio.
export function fitDistance(width: number, height: number, fovDegrees: number, aspect: number): number {
    const ratio = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
    const fov = Math.min(170, Math.max(1, finite(fovDegrees, 50)));
    const halfHeight = Math.max(Math.abs(finite(height, 1)), Math.abs(finite(width, 1)) / ratio) / 2;
    return halfHeight / Math.tan((fov * Math.PI) / 360);
}
