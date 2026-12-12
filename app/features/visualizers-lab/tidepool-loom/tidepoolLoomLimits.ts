// The numeric bounds that keep the fluid simulation stable (risk K1). The shaders read them as uniforms, and the
// specs check them against each other, so a later tweak cannot quietly break the stability argument.
//
// All lengths are in simulation units (the pool is the unit square) and times in seconds.

// The fastest the water may move, in pool widths per second. Every pass that writes velocity clamps to it.
export const MAX_SPEED = 0.3;
// The largest dye value per channel, and so the largest film thickness. Every pass that writes dye clamps to it.
export const MAX_DYE = 2;
// The largest pressure magnitude a Jacobi step may keep.
export const MAX_PRESSURE = 4;
// Velocity drag per second: without it a steady push would wind the pool up until the speed clamp does all the work.
export const VELOCITY_DRAG = 1.5;
// Dye fades by this rate per second (exp(-rate * dt)), so no pigment lives forever.
export const DYE_DECAY_PER_SECOND = 0.35;
// The largest acceleration any single force may ask for. The mapping module never exceeds it.
export const MAX_FORCE_ACCEL = 2;

// How many grid cells the fastest water crosses in one step. Semi-Lagrangian advection never blows up, but a step
// that crosses more than a couple of cells smears the dye, so the specs keep this below 3 at the host's largest dt.
export function cflCells(dtSeconds: number, grid: number): number {
    return dtSeconds * MAX_SPEED * grid;
}
