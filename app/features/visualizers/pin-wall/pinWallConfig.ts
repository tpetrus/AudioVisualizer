// Every tuning constant of the Pin Wall in one place (frozen by the orchestrator, docs/plans/pin-wall/contracts.md).
// The signal mapping keeps its gains inline in pinWallSignals.ts, as the lab prototype had them.

// The fixed straight-on camera: the cubes' field of view and distance. It looks down -z at the wall's center.
export const CAMERA_FOV = 50;
export const CAMERA_DISTANCE = 32;
export const CAMERA_NEAR = 1;
export const CAMERA_FAR = 120;

// The full tier's distance between two pins, in world units: about 96 columns across a 16:9 view at the wall's rim
// (the lab's density). The low tier (software WebGL, CI) spaces them this many times wider.
export const PIN_PITCH = 0.55;
export const LOW_TIER_PITCH_SCALE = 1.5;

// A pin's radius as a share of the pitch in use, as the lab had it.
export const PIN_RADIUS_RATIO = 0.34;
// How far a pin's tip travels out of the wall at full height, in world units. Long enough that a bass hit moves the
// pins visibly from the straight-on camera; near the seams each pin gets less (setDepth), so none crosses into the next
// wedge.
export const REACH = 15 * PIN_PITCH;
// How far the dark backing plates sit behind the pins' resting tips, measured along z, so the gaps between pins read
// as depth. A plain z shift keeps the four plates meeting on the same diagonals as the wedges.
export const BACKING_OFFSET = 2.5;
// How long each pin is. A fully extended pin must still run back through its plate, or it floats in front of it with a
// visible gap on the tilted wedges: the plate lies BACKING_OFFSET * nz <= BACKING_OFFSET behind the resting tip along
// the pin, so REACH + BACKING_OFFSET always reaches it, and one pitch more hides the pin's back cap.
export const PIN_LENGTH = REACH + BACKING_OFFSET + PIN_PITCH;

// The Depth control: how far the wall's center is recessed behind its rim, in world units. Each wedge's tilt follows
// from it (atan(depth / half-extent of its axis)), so all four apexes meet at (0, 0, -depth). The default is the deepest
// (the owner's choice): the top and bottom wedges lean about 63 degrees (16:9), so the pins point toward the center and
// the camera sees their sides rather than a head-on grid of tips, which read as a checkerboard. The apex then sits 64
// units from the camera, well inside CAMERA_FAR.
export const DEPTH_MIN = 0;
export const DEPTH_MAX = 32;
export const DEPTH_DEFAULT = DEPTH_MAX;

// The springs: the Stiffness control's range, and its default at the top (the owner's choice: the pins snap to the
// music), damped to 0.6 of critical. The lab had 260.
export const STIFFNESS_MIN = 80;
export const STIFFNESS_MAX = 600;
export const STIFFNESS_DEFAULT = STIFFNESS_MAX;
export const DAMPING_RATIO = 0.6;

// The scene background (only ever seen past the wall's rim, which the fit keeps off screen).
export const BACKGROUND_COLOR = 0x06080b;
// The backing plates are dark graphite, neutral in hue, so they recede and take their color from the molten core
// behind them (pinWallBacking.ts) and the lights. They were brushed silver, which caught the cold rim light and stayed
// blue whatever the pins did.
export const BACKING_COLOR = 0x2a2b2d;
export const BACKING_METALNESS = 0.35;
export const BACKING_ROUGHNESS = 0.5;

// Under prefers-reduced-motion the zones' ripples, the tip flash and the enhanced ripples are scaled by this (D12).
export const REDUCED_MOTION_DAMPING = 0.35;
