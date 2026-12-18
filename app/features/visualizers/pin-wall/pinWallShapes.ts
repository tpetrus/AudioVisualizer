import type { PinGrid } from './pinWallField';

// The sculptures the pins press out at a set's big moments, and the shockwave that announces one. Pure height fields
// from the grid's cached square radius, radius and angle; the scene evaluates them only while they show.

export const PIN_WALL_SHAPES = ['starburst', 'spiral', 'diamond', 'rings'] as const;
export const PIN_WALL_SHAPE_COUNT = PIN_WALL_SHAPES.length;

const TWO_PI = Math.PI * 2;
// Rays of the star, arms of the spiral, and how many turns the spiral, the diamonds and the rings make to the rim.
const STAR_RAYS = 8;
const SPIRAL_ARMS = 3;
const SPIRAL_TURNS = 1.1;
const DIAMOND_WAVES = 1.6;
const RING_WAVES = 2.2;
// The shapes fade in over this much square radius from the apex, where the rays and arms crowd into single pins.
const CORE = 0.22;

function smooth(t: number): number {
    const x = t > 0 ? (t < 1 ? t : 1) : 0;
    return x * x * (3 - 2 * x);
}

// A 0..1 wave of `turns` with flattened crests and troughs, so a shape reads as a pressed plateau, not a ripple.
function plateau(turns: number): number {
    return smooth(0.5 + 0.8 * Math.cos(TWO_PI * turns));
}

// The height of one shape at pin i, 0..1. `turn` moves it (in turns): the star and the spiral rotate, the diamonds and
// the rings travel outward. Each is periodic in `turn`, so a whole turn lands where it started.
export function shapeHeight(shape: number, grid: Readonly<PinGrid>, i: number, turn: number): number {
    const u = grid.u[i];
    let h: number;
    switch (shape) {
        case 0:
            // Rays that thin out toward the rim.
            h = plateau((STAR_RAYS * grid.theta[i]) / TWO_PI + turn) * (1 - 0.35 * u);
            break;
        case 1:
            h = plateau((SPIRAL_ARMS * grid.theta[i]) / TWO_PI - SPIRAL_TURNS * grid.r[i] + turn);
            break;
        case 2:
            h = plateau(DIAMOND_WAVES * (Math.abs(grid.x[i]) / grid.aspect + Math.abs(grid.y[i])) - turn);
            break;
        default:
            h = plateau(RING_WAVES * grid.r[i] - turn);
            break;
    }
    return h * smooth(u / CORE);
}

// The shape on show at pin i: `index` turning into the one after it by `blend`, 0..1.
export function shapeField(index: number, blend: number, turn: number, grid: Readonly<PinGrid>, i: number): number {
    const from = blend < 1 ? shapeHeight(index, grid, i, turn) : 0;
    if (blend <= 0) return from;
    const to = shapeHeight((index + 1) % PIN_WALL_SHAPE_COUNT, grid, i, turn);
    return from + (to - from) * blend;
}

export const shockwaveConfig = {
    // Square radius per second: from the apex to the rim in a little under a second.
    speed: 1.35,
    // The crest's Gaussian standard deviation in u, and the shallow trough that follows it.
    width: 0.1,
    troughDepth: 0.35,
    troughLag: 0.24,
    // The front starts this far inside the apex, so the center rises into it instead of jumping.
    lead: 0.3,
} as const;

// Writes the shockwave's profile along the square radius at `age` seconds and returns whether any of it is still on the
// wall. The scene reads it by interpolation, as it does the zones' and the bass ripple's.
export function writeShockwave(profile: Float32Array, age: number, strength: number): boolean {
    const { speed, width, troughDepth, troughLag, lead } = shockwaveConfig;
    const front = age * speed - lead;
    const reach = 3.5 * width;
    if (!(strength > 0) || !(age >= 0) || front - troughLag > 1 + reach) {
        return false;
    }
    const last = profile.length - 1;
    for (let k = 0; k <= last; k++) {
        const crest = (k / last - front) / width;
        const trough = (k / last - front + troughLag) / width;
        profile[k] = strength * (Math.exp(-0.5 * crest * crest) - troughDepth * Math.exp(-0.5 * trough * trough));
    }
    return true;
}
