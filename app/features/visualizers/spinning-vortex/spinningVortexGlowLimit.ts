import { KICK_GLOW_MAX } from './spinningVortexConfig';

// The photosensitivity guard of the vortex's light (contract C2 in docs/plans/spinning-vortex/enhance-contracts.md).
// Every per-frame glow, strobe, bloom-strength and chromatic-aberration input passes through one of these before it
// reaches a uniform, so a brighter palette or a new effect can never add a flash of its own: the kick glow keeps its
// 0.12 ceiling, a fast value moves at most `cap` per frame, and a set of effects never sums past its budget.
// They are pure and allocate nothing, so they are safe in the render loop.

// A value that is not a finite number counts as 0: a NaN uniform would blank the whole frame.
function finiteOrZero(value: number): number {
    return Number.isFinite(value) ? value : 0;
}

// The kick glow, clamped to 0..KICK_GLOW_MAX (0.12).
export function limitKickGlow(value: number): number {
    return Math.min(KICK_GLOW_MAX, Math.max(0, finiteOrZero(value)));
}

// `next`, moved from `prev` by at most `cap` in either direction and never below 0. A cap at or above a value's whole
// range leaves it unchanged, which is how an existing reaction passes through untouched; a smaller cap slows it. A
// non-finite `next` holds `prev`.
export function limitFlash(prev: number, next: number, cap: number): number {
    const from = Math.max(0, finiteOrZero(prev));
    if (!Number.isFinite(next)) return from;
    const step = Math.max(0, finiteOrZero(cap));
    return Math.max(0, Math.min(from + step, Math.max(from - step, next)));
}

// Scales `parts` in place so they are all at least 0 and sum to at most `cap`, keeping their proportions, and returns
// the factor it applied (1 when they already fit). Non-finite parts become 0. Pass a preallocated array, so a frame
// allocates nothing.
export function limitEffectSum(parts: number[] | Float32Array | Float64Array, cap: number): number {
    const budget = Math.max(0, finiteOrZero(cap));
    let sum = 0;
    for (let i = 0; i < parts.length; i++) {
        const part = Math.max(0, finiteOrZero(parts[i]));
        parts[i] = part;
        sum += part;
    }
    if (sum <= budget) return 1;
    const scale = budget / sum;
    for (let i = 0; i < parts.length; i++) parts[i] *= scale;
    return scale;
}
