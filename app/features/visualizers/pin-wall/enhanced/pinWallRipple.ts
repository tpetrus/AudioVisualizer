import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { pinWallEnhancedConfig } from './pinWallEnhancedConfig';

// The height a unit-strength kick ring adds at `distance` (half-heights from the center, the units of PinGrid.r),
// `t` seconds after the kick. The ring travels out at a fixed speed, has a Gaussian profile, and fades with age: a smooth
// fall to zero at the end of its lifetime, so it never pops out. Zero before the kick and after its lifetime.
export function ripple(distance: number, t: number): number {
    const { speed, width, lifetime } = pinWallEnhancedConfig.ripples;
    if (t < 0 || t >= lifetime) return 0;
    const offset = distance - speed * t;
    const fade = 1 - t / lifetime;
    return Math.exp(-(offset * offset) / (2 * width * width)) * fade * fade;
}

// A fixed set of rings, preallocated so a kick allocates nothing. A slot is free when its age has passed the lifetime.
export interface RipplePool {
    age: Float32Array;
    strength: Float32Array;
    // The previous frame's kickAge, to see it drop when a new kick arrives.
    previousKickAge: number;
}

export function createRipplePool(size: number = pinWallEnhancedConfig.ripples.poolSize): RipplePool {
    const lifetime = pinWallEnhancedConfig.ripples.lifetime;
    return {
        age: new Float32Array(size).fill(lifetime),
        strength: new Float32Array(size),
        previousKickAge: SIGNAL_NEVER,
    };
}

// Ages the rings and starts one when a new kick has arrived (kickAge fell below last frame's with a kick to show). The
// new ring starts at the kick's own age, so detection lag does not put it behind the audio. When every slot is busy the
// oldest is reused.
export function stepRipplePool(pool: RipplePool, dt: number, kickAge: number, kickStrength: number): void {
    const lifetime = pinWallEnhancedConfig.ripples.lifetime;
    let oldest = 0;
    for (let i = 0; i < pool.age.length; i++) {
        if (pool.age[i] < lifetime) pool.age[i] += dt;
        if (pool.age[i] > pool.age[oldest]) oldest = i;
    }
    if (kickAge < pool.previousKickAge && kickStrength > 0) {
        pool.age[oldest] = Math.max(0, kickAge);
        pool.strength[oldest] = kickStrength > 1 ? 1 : kickStrength;
    }
    pool.previousKickAge = kickAge;
}

// The summed height of every live ring at `distance`.
export function sampleRipples(pool: Readonly<RipplePool>, distance: number): number {
    let sum = 0;
    for (let i = 0; i < pool.age.length; i++) sum += ripple(distance, pool.age[i]) * pool.strength[i];
    return sum;
}

export function hasLiveRipple(pool: Readonly<RipplePool>): boolean {
    const lifetime = pinWallEnhancedConfig.ripples.lifetime;
    for (let i = 0; i < pool.age.length; i++) if (pool.age[i] < lifetime && pool.strength[i] > 0) return true;
    return false;
}
