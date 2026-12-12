// Every tuning constant of the Spinning Vortex in one place. The values are the ones the Subterranean Cathedral lab
// prototype was tuned with; the reaction itself (mapSpinningVortexSignals) keeps its gains inline.

// Distance between two ribs: the camera flies exactly one rib per beat.
export const RIB_SPACING = 4;

// The largest kick glow, see mapSpinningVortexSignals.
export const KICK_GLOW_MAX = 0.12;

// The vortex has three architecture variants (pillars, spires, arches). A section change blends the previous variant
// into the next one over about a second, so the architecture never cuts.
export const VARIANT_COUNT = 3;
export const VARIANT_BLEND_SECONDS = 1;

// The vertical field of view of the march camera, in degrees.
export const FOV_DEGREES = 70;

// Full tier marches at half resolution with about 96 steps; the low tier (software WebGL) at a third with about 40.
export const FULL_RENDER_SCALE = 0.5;
export const FULL_STEPS = 96;
export const LOW_RENDER_SCALE = 0.33;
export const LOW_STEPS = 40;
