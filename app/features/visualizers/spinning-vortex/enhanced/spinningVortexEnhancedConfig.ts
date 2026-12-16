import type { SpinningVortexTier } from '../spinningVortexBudget';

// The enhanced look's tuning. The bloom is still driven only by the Bloom control and the already-capped hub flash, so
// the flash cap and the kick-glow limit hold (AC10); the surface values below never lift a base surface toward the
// bloom threshold.
export const spinningVortexEnhancedConfig = {
    // Bloom strength = settings.bloom * fade * (BASE + FLASH_GAIN * flash). At the default Bloom of 0.6 that is 0.27 at
    // rest and 0.42 at a full flash; at Bloom 1 it tops out at 0.7, under cubes' 0.9 and bass-ink's 1.2. The numbers
    // are low on purpose: the march is already bright and its frames (a captured 22 s and 26 s of summer2000) read near
    // white, so the bloom is a soft halo and the flash lifts it by about half of what is already there, never a second
    // flash.
    bloomBase: 0.45,
    bloomFlashGain: 0.25,
    // The march color is linear and unclamped here; only light above this blooms, so the dark nave and the faint kick
    // glow stay clean and only the brightest crystal blooms (cubes and bass-ink use 0.55 on darker scenes).
    bloomThreshold: 0.8,
    bloomRadius: 0.5,
    // Below this many device pixels on a side the bloom's mip chain would reach zero-size targets, so it is off.
    bloomMinSidePx: 32,
    // Seconds for the enhanced surfaces and the tone map to fade in from the basic picture. Long enough that no frame
    // reads as a cut, short enough that the toggle still feels like it did something.
    fadeSeconds: 0.6,
    // Multiplies the linear color before the Neutral tone map. 1 keeps the surfaces as lit (they stay under the knee,
    // where Neutral only lifts the blacks a hair); only fissures, frost and strobe, which are far above 1, compress.
    exposure: 1,
    // Multiplies the headlamp's GGX highlight. The ice is smooth enough to glint head-on, and 0.35 makes that a sheen
    // on the nearest walls without a hot spot, which the surface cap below limits anyway.
    specular: 0.2,
    // Multiplies the PMREM room's ambient and reflection. The room is much brighter than the cathedral's own light, so
    // this stays under 0.5 to keep the nave moody and the stone's own tint in charge.
    envIntensity: 0.2,
    // Past this distance (world units) the stone and ice detail fades to the plain tint, so the far walls stay calm
    // instead of shimmering. The march's fog already hides most of what is beyond.
    lodDistance: 22,
    // Scales the stone's tangent normal before it is blended in. 1 is the texture as authored; the ice uses less.
    normalStrength: 1,
    // The exponent that sharpens the triplanar weights, so the three projections overlap only in a narrow seam.
    triplanarSharpness: 4,
    // The brightest an enhanced base surface (before kick glow, rib glow, strobe, fissures and frost) may get, as a
    // soft cap that starts at the knee. Both are well under the bloom threshold, so a highlight on the headlamp or in
    // the reflection never starts a bloom of its own; only the emissive terms may.
    surfaceKnee: 0.5,
    surfaceCap: 0.7,
    // Multiplies the slate's neutral base color (about 0.25), which puts the walls at the basic look's dark slate
    // brightness, so the stone texture adds grain rather than light.
    stoneScale: 1.7,
    // Crystal ribs: low roughness for a crisp highlight and reflection.
    iceRoughness: 0.2,
    // How the walls' basic-shader cracks read as crevices: albedo darkening, roughness toward 1 and how much the normal's
    // texture strength is pinched inside them.
    crackDarken: 0.5,
    crackRough: 0.8,
    crackPinch: 0.6,
    // The second detail octave: its weight in the albedo and normal detail, and the (nearer) distance it fades out by.
    detailMix: 0.35,
    detailLodDistance: 12,
    // The broad tint variation on the walls, as a fraction either way.
    macroAmount: 0.08,
    // The ribs' subsurface glow at full intensity (linear, the C5 bound).
    ribGlow: 0.2,
    // The crystal's brightness as a multiple of the variant tint, and how far the ice detail's fractures move it.
    crystalBrighten: 0.5,
    // Edge light of the frosted-glass ribs (contract C6): brighter at grazing angles, so they read as translucent.
    translucency: 0.3,
    fractureGain: 0.16,
    // How much the ice frost mask turns the crystal toward white.
    frostWhiten: 0.08,
    // The crystal's room reflection and its gain over the walls' ambient, and the strength of its rim light.
    iceReflect: 1,
    reflectGain: 2.5,
    rimStrength: 0.6,
    // How far the slate's grain departs from its mean color, and the wall normal's strength over the texture's own.
    grainGain: 1.5,
    wallNormalGain: 1.6,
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
