import type { SpinningVortexTier } from '../spinningVortexBudget';

// The enhanced look's tuning. The bloom is driven only by the Bloom control, the already-capped hub flash (through the
// step limiter of contract C2) and the slew-limited intensity, so the flash cap and the kick-glow limit hold (AC10). The
// glow terms of the surface are geometry and slow inputs only.
export const spinningVortexEnhancedConfig = {
    // Bloom strength = settings.bloom * fade * (BASE + FLASH_GAIN * flash) * (0.7 + 0.6 * intensity) * the tier's factor.
    // The flash gain is at most 0.25 and the intensity factor at most 1.3, which is the flash cap: the flash can lift the
    // bloom by no more than it could before the palette changed. The base is modest and the radius tight on purpose:
    // the snare's ember can flood the walls with light well above the threshold, and a wide strong bloom turns that into
    // a veil; this keeps the bloom a halo on the edges, veins and end light (captured: 0.35 and 0.55 washed out the
    // frame, this reads as glow).
    bloomBase: 0.25,
    bloomFlashGain: 0.25,
    // The march color is linear and unclamped here; only light above this blooms. It is low enough that the veins, the
    // rims and the end light (all 0.7 to 3 linear) bloom, and the dark body (capped at surfaceCap) never does.
    bloomThreshold: 0.65,
    bloomRadius: 0.4,
    // Below this many device pixels on a side the bloom's mip chain would reach zero-size targets, so it is off.
    bloomMinSidePx: 32,
    // Seconds for the enhanced surfaces and the tone map to fade in from the basic picture. Long enough that no frame
    // reads as a cut, short enough that the toggle still feels like it did something.
    fadeSeconds: 0.6,
    // Multiplies the linear color before the Neutral tone map. Slightly under 1: the ember and the end core are far above
    // white, and the tone map's desaturation of a high peak is what turned the saturated glow pale in captures.
    exposure: 0.9,
    // The brightest the dark body (before the glow terms, kick glow, strobe, ember and frost) may get, as a soft cap that
    // starts at the knee. The cap sits under the bloom threshold, so a lit face never blooms by itself and only the
    // glow terms do.
    surfaceKnee: 0.4,
    surfaceCap: 0.58,
    // How far the surface detail's noise moves the body's shade, as a fraction either way, and the distance (world
    // units) by which it has faded out, so the far nave stays calm.
    detailAmount: 0.35,
    detailDistance: 26,
    // The rib glass body's brightness as a multiple of the variant's tint cubed: almost black, so the rim is the light.
    bodyDark: 0.08,
    // The glow on the ribs' rounded edges and crevices (edgeGlow) and on their silhouettes (rimGlow), linear, before the
    // bloom. With the depth reach they put an edge near 2 at the nearest ribs, well over the threshold.
    rimGlow: 0.8,
    edgeGlow: 1.7,
    // The veins' own weight (0..1 of the 0.9 bound; the basic veins that follow bring the sum to at most 1).
    veinGlow: 0.3,
    // Multiplies the small analytic headlamp highlight.
    specular: 0.25,
} as const;

// The enhanced look's effects per tier (contract C3 in docs/plans/spinning-vortex/enhance-contracts.md). shaftStrength
// multiplies the light shafts (0..1), dustCount is how many dust motes are drawn, caStrength is the chromatic aberration's
// largest offset as a fraction of the screen, and bloomStrength multiplies the bloom (0..1). Low (software WebGL) keeps
// only the palette and the bloom; medium, which the slow-frame signal steps full down to, halves the dust and the
// shafts and drops the aberration.
export interface SpinningVortexTierEffects {
    shaftStrength: number;
    dustCount: number;
    caStrength: number;
    bloomStrength: number;
}

// The most dust motes any tier draws; the dust's buffers are allocated once at this size.
export const DUST_MAX_COUNT = 1200;
// The aberration's offset at the frame's corners on the full tier, as a fraction of the screen.
export const CA_MAX_STRENGTH = 0.004;

export const spinningVortexTierEffects: Readonly<Record<SpinningVortexTier, Readonly<SpinningVortexTierEffects>>> = {
    full: { shaftStrength: 1, dustCount: DUST_MAX_COUNT, caStrength: CA_MAX_STRENGTH, bloomStrength: 1 },
    medium: { shaftStrength: 0.5, dustCount: DUST_MAX_COUNT / 2, caStrength: 0, bloomStrength: 1 },
    low: { shaftStrength: 0, dustCount: 0, caStrength: 0, bloomStrength: 1 },
};
