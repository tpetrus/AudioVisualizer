// Every tuning constant of the Spinning Vortex in one place. The values are the ones the Subterranean Cathedral lab
// prototype was tuned with; the reaction itself (mapSpinningVortexSignals) keeps its gains inline.

// Distance between two ribs: the camera flies exactly one rib per beat.
export const RIB_SPACING = 4;

// The largest kick glow, see mapSpinningVortexSignals.
export const KICK_GLOW_MAX = 0.12;

// The bar phase twists the nave and sways the camera every bar. At full strength the far nave swings about 100 degrees
// either way, which is right for an intense passage but makes people motion sick when it keeps going through a calm
// one. So the motion follows the music's slow intensity: below CALM it is REST_MOTION_SCALE of its full size (the far
// nave turns about 7 degrees), and it grows smoothly to full by FULL. The intensity sits around 0.9 through a busy
// section and 0.75 to 0.8 in a lull (measured on the debug tracks), so the ramp spans the top of its range.
export const REST_MOTION_SCALE = 0.07;
export const MOTION_CALM_INTENSITY = 0.8;
export const MOTION_FULL_INTENSITY = 1.0;

// The end light's flare: two sets of rays that turn in opposite directions, so the light twinkles where they cross
// instead of sitting in the middle like a still image. The rates are phase radians per second; the main set has six
// rays and the counter set four, so at full intensity each turns about 11 degrees a second. They follow the same
// intensity curve as the twist, but never slower than RAY_REST_SCALE of full, so the flare still drifts in a calm
// passage. Nothing fast drives them: the flare turns, it never flashes.
export const RAY_TURN_RATE = 1.2;
export const RAY_COUNTER_RATE = 0.8;
export const RAY_REST_SCALE = 0.35;

// The vortex has three architecture variants (helical ribs, lancet windows, pointed arches). A section change blends the previous variant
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
// The medium tier is where the enhanced look steps down to on a laptop iGPU that misses its 60 fps target at full. It
// trades about a third of the march pixels (0.42^2 against 0.5^2 is 0.7x) and a quarter of the steps for a frame time
// that holds, while staying sharper than the low tier built for software WebGL.
export const MEDIUM_RENDER_SCALE = 0.42;
export const MEDIUM_STEPS = 72;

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
// be solid closer than this to that line, or a column fills the frame. 0.6 is the smallest round value that
// leaves the near plane (0.1) and the ribs comfortably clear once the softness below is taken off the edge; the lab's sway never leaves the line itself, so no extra margin is spent on it.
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

// The nave's cross section, shared by the shader's variantParts and map and their TypeScript twin
// (spinningVortexClearance.ts), so the two cannot drift. NAVE_RADIUS and NAVE_HEIGHT are the wall's half width and the
// vault's height before the music heaves them.
export const NAVE_RADIUS = 3.2;
export const NAVE_HEIGHT = 3;
// The corner cut of the octagon, 1 / sqrt(2) to eight places.
export const OCT_DIAGONAL = 0.70710678;
// Variant 2's pointed arches: the diamond's width and floor weights, and how far the section leans from the octagon to
// the diamond.
export const ARCH_DIAMOND_WIDTH = 0.82;
export const ARCH_DIAMOND_FLOOR = 0.6;
export const ARCH_DIAMOND_BLEND = 0.55;
// Scales the wall's, ring ribs' and window recesses' distances so their gradient stays where the march can follow it.
export const NAVE_SDF_SCALE = 0.7;
// How far a ring rib stands in from the wall before the rib push.
export const RING_RIB_DEPTH = 0.55;
// atan is undefined on the camera axis: within this squared distance of it, the angle is taken from a fixed offset.
export const AXIS_EPSILON = 1e-12;
export const AXIS_OFFSET = 1e-6;
// A variant blend at or below this is not worth evaluating the second variant for.
export const BLEND_EPSILON = 0.001;

// The enhanced look's triplanar texture period along the nave, in world units (contract C3). It divides RIB_SPACING,
// so the textures land on the same texel when ribTravel wraps and never swim or pop on the beat.
export const TEXTURE_PERIOD = 1;

// The architecture pass (contract C4 in docs/plans/spinning-vortex/enhanced-contracts.md). Every variant's ring ribs are
// hard-edged stone beams with a square profile: this is half their width along z (the depth is 0.55 plus the rib push).
export const RING_RIB_HALF_WIDTH = 0.22;

// Variant 1's lancet windows: narrow pointed slots recessed into the wall facets midway between two ring ribs, one per
// facet of the octagon. A window is a lens, the overlap of two discs, so its ends are pointed: about 0.36 wide along z and
// 1.7 long around the circumference, and it cuts WINDOW_DEPTH into the stone. It only removes stone behind the wall.
export const WINDOW_FACETS = 8;
export const WINDOW_DEPTH = 0.35;
export const WINDOW_HALF_WIDTH = 0.18;
export const WINDOW_HALF_LENGTH = 0.85;
// The two discs' radius and how far each center sits from the lens's axis, so the lens is exactly HALF_WIDTH wide and
// HALF_LENGTH long: R - c = HALF_WIDTH and R^2 - c^2 = HALF_LENGTH^2.
export const WINDOW_ARC_RADIUS =
    (WINDOW_HALF_WIDTH + (WINDOW_HALF_LENGTH * WINDOW_HALF_LENGTH) / WINDOW_HALF_WIDTH) / 2;
export const WINDOW_ARC_OFFSET = WINDOW_ARC_RADIUS - WINDOW_HALF_WIDTH;

// The music intensity (contract C5): a slow 0..1 level from the shared section energy tracker that makes the cracks
// burn, the ribs glow from within and the bloom rise as the music builds. It is slew-limited on the CPU, so however
// the music jumps it takes at least INTENSITY_RISE_SECONDS to go from 0 to 1 and INTENSITY_FALL_SECONDS to come back:
// it can never become a flash, which stays the capped hub flash's job alone.
export const INTENSITY_RISE_SECONDS = 1.5;
export const INTENSITY_FALL_SECONDS = 3;

// Ribs passed per cycle of bass ink's aurora drift, which sets the pace down the nave. The drift runs from about 0.005
// cycles per second (a quiet, off-peak passage) to about 0.3 (a loud, fast peak), so the nave crawls at under a rib a
// second when the music is calm and passes over two a second at a drop.
export const TUNNEL_RIBS_PER_AURORA_CYCLE = 8;
