// Every tuning constant of the Spinning Vortex in one place. The values are the ones the Subterranean Cathedral lab
// prototype was tuned with; the reaction itself (mapSpinningVortexSignals) keeps its gains inline.

// Distance between two ribs: the camera flies exactly one rib per beat.
export const RIB_SPACING = 4;

// The largest kick glow, see mapSpinningVortexSignals.
export const KICK_GLOW_MAX = 0.12;

// The vortex has three architecture variants (helical ribs, spires, arches). A section change blends the previous variant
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

// Wrapped phases (spinningVortexPhase.ts). The shader gets each periodic term as its own uniform, wrapped on the CPU in
// float64 to that term's own period, so a session of hours never feeds float32 a large number.
export const TWO_PI = Math.PI * 2;
// The beams' phase advances 0.05 rad per unit of travel and the sway term 0.3 rad per second, as the lab had them.
export const BEAM_PHASE_PER_TRAVEL = 0.05;
export const TIME_PHASE_PER_SECOND = 0.3;
// The frost glints re-roll their pattern 8 times a second. The shader hashes the cell plus the tick number, so the
// tick must be an exact integer; it wraps at GLINT_TICKS. 4096 keeps hash31's `p * 0.1031` (p up to a few thousand
// with the cell coordinates) well inside float32's exact range, and the pattern is random per tick, so reusing it
// every 512 s is not visible.
export const GLINT_TICKS_PER_SECOND = 8;
export const GLINT_TICKS = 4096;

// The camera flies along a straight line, which the twisted nave sees as a helix (pathXY in the shader). Nothing may
// be solid closer than this to that line, or a column or spire fills the frame. 0.6 is the smallest round value that
// leaves the near plane (0.1) and the spire radius at the camera's height (about 0.38) comfortably clear once the
// softness below is taken off the edge; the lab's sway never leaves the line itself, so no extra margin is spent on it.
export const CLEARANCE_RADIUS = 0.6;
// Width of the polynomial smooth max that carves the clearance. It raises the distance by at most a quarter of this
// (0.0625), which is the most the march can overstep a surface near the tube's edge; the hit test (d < 0.004) still
// fires when the ray lands that far inside, so the surface is only ever a hair late, never missed.
export const CLEARANCE_SOFTNESS = 0.25;

// Variant 0's helical ice ribs (contract C1 in docs/plans/spinning-vortex/enhanced-contracts.md). Three ribs wind along
// the wall in the twisted frame with phase HELIX_PITCH * (z + ribTravel), so they travel with the nave. The pitch is
// one third of a turn per rib spacing: ribTravel wraps every RIB_SPACING, and with three ribs a third of a turn maps
// the helix onto itself, so the wrap never shows.
export const HELIX_RIB_COUNT = 3;
export const HELIX_PITCH = TWO_PI / HELIX_RIB_COUNT / RIB_SPACING;
// The rib's round cross section and how far its center sits inside the wall (in the wall's ellipse-scaled radius).
export const HELIX_RIB_RADIUS = 0.3;
export const HELIX_RIB_INSET = 0.45;
// Scales the helical ribs' distance so its gradient stays at or below 1 where the march reaches (the wall uses 0.7 for
// the same reason). The ribs' sideways distance grows with the angle, and the ellipse scaling and the twist stretch it.
export const HELIX_SCALE = 0.6;

// The enhanced look's triplanar texture period along the nave, in world units (contract C3). It divides RIB_SPACING,
// so the textures land on the same texel when ribTravel wraps and never swim or pop on the beat.
export const TEXTURE_PERIOD = 2;
