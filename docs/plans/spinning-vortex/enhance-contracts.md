# Spinning Vortex visual enhancement: contracts

Frozen interfaces for the visual overhaul planned in `spinning-vortex-enhance.plan.md` (plan r1, hash
`68bf024df53942b1`). The earlier `enhanced-contracts.md` (stone and ice look) still describes the parts this overhaul
keeps (march host, lazy chunk, markers, travel and clearance). Where the two disagree, this file wins.

Goal: replace the vortex's slate and stone shading with a vivid emissive identity in both looks (basic is the
default, enhanced is the showpiece), and keep the tunnel's structure and every music reaction exactly as they are.

## C1 Palette module (`app/features/visualizers/spinning-vortex/spinningVortexPalette.ts`)

- Exports `VORTEX_PALETTE_GLSL`, a GLSL chunk that `MARCH_FRAGMENT` includes (so both looks get it, and the basic chunk
  needs no lazy import). It defines at least:
  - `vec3 vortexPalette(float depth, float phase, vec3 variantTint, float leadHue, float energy)`: the base hue of a
    point. `depth` is 0 at the camera and 1 at the far end (the caller passes a clamped `t / range`); `phase` is a
    periodic position (period 1: `phase` and `phase + 1` give the same color); `variantTint` is
    `mix(variantTint(uFrom), variantTint(uTo), uMix)`; `leadHue` is `uLeadHue`; `energy` is `uIntensity` (slow, never a
    flash). Linear color, every channel within 0..1. Variant tint and lead hue are inputs that change the result, not
    constants it replaces.
  - `vortexEmission(...)`: sums the emissive terms (veins, ember, frost sparkle, strobe, end core). Each term is a color
    whose largest channel is at most 1, times a weight clamped to 0..1, times that term's fixed bound below.
- Exports `VORTEX_EMISSIVE_BOUNDS = { veins, ember, frost, strobe, endCore }` (linear), injected into the GLSL as
  constants. None may exceed today's largest value for that term: ember 2.0, frost 6.75, strobe 0.2 (the rib strobe;
  the 8% frame lift stays as it is), end core 3.75. Veins are new and at most 1.0.
- Exports `vortexPaletteCpu(depth, phase, tint, leadHue, energy, out)`, a float64 port of `vortexPalette` written line
  for line (as `neutralToneMap` is for its GLSL), so specs can show that the three variants and different lead hues give
  distinct outputs (AC3).
- Frozen at ae7ceecd (S1 merged). Later slices may add functions to the chunk; they never change these signatures or raise a bound.

## C2 Glow limiter (`spinningVortexGlowLimit.ts`, written by the orchestrator, done)

- `limitKickGlow(x)`: 0..`KICK_GLOW_MAX` (0.12); non-finite is 0.
- `limitFlash(prev, next, cap)`: moves from `prev` toward `next` by at most `cap`, never below 0. A cap that covers
  the value's whole range passes the existing reaction through unchanged.
- `limitEffectSum(parts, cap)`: scales a preallocated array in place so the parts sum to at most `cap`; returns the
  factor.
- Wiring rules:
  - `uKickGlow` is written only through `limitKickGlow` (in `SpinningVortexView.update`).
  - The only fast (beat-rate) inputs to light stay `uKickGlow`, `uStrobe` (hub `flash`, already capped at three a second)
    and the bloom's flash term. Their gains may go down, never up.
  - Every new effect (veins, shafts, dust, chromatic aberration, palette energy) is driven only by slow inputs:
    `uIntensity`, the wrapped time and travel phases, the tier table and the controls. It never reads flash, strobe,
    kick or snare.
  - The look's bloom strength passes `limitFlash(previous, target, BLOOM_STEP_CAP)`, where the cap equals today's
    largest flash contribution (`bloomFlashGain * 1.3`), so today's response is unchanged and nothing new can make it
    faster. The aberration strength passes `limitEffectSum` with the tier's `caStrength` as its cap.

## C3 Tier table

- `SpinningVortexTier = 'full' | 'medium' | 'low'` (`spinningVortexBudget.ts`, done). `resolveTier` never returns
  `'medium'`.
- `spinningVortexBudgetFor('medium')` marches at `MEDIUM_RENDER_SCALE` 0.42 with `MEDIUM_STEPS` 72 (both in
  `spinningVortexConfig.ts`).
- `stepDownTier(tier)`: `'full'` becomes `'medium'`; the other tiers are unchanged.
- `spinningVortexTierEffects` in `enhanced/spinningVortexEnhancedConfig.ts` (done) gives each tier
  `{ shaftStrength, dustCount, caStrength, bloomStrength }`. Low is 0 for shafts, dust and aberration; medium halves dust
  and shafts and has no aberration. `DUST_MAX_COUNT` and `CA_MAX_STRENGTH` sit beside it.
- The scene hook keeps a `steppedDown` flag. When the slow-frame monitor fires while the enhanced look runs, it is set
  and the effective tier becomes `stepDownTier(resolveTier(quality, isSoftware))`, for both the view and
  `look.setTier`. The slow-frame notice still shows as it does today. Turning enhanced graphics off clears the flag.
- Light shafts: a `uShaftStrength` uniform (default 1) on the view multiplies the reworked shafts in `MARCH_FRAGMENT`.
  The basic look always runs at 1. The enhanced look sets the tier's `shaftStrength` and puts 1 back on dispose.

## C4 Look lifecycle (`SpinningVortexEnhancedLookApi`)

- `enhance` (getter on the class) is the fade-in alpha: 0 to 1 over `fadeSeconds` (0.6 s), 1 from the first frame under
  reduced motion. This is already the case.
- `setTier(tier)` (in the interface, stub done): applies the tier's effects row from the next `update`.
- `dispose()` frees every render target, texture, material, geometry and pass the look owns, the dust included. It is
  idempotent. A load failure or timeout keeps the basic look, as today.
- Once S3 lands, the look owns no stone or ice textures and no PMREM target. The texture files and their generator stay
  in the repo, unused, until the user signs off (S8).

## C5 Reaction invariants

- `spinningVortexSignals.ts`, `spinningVortexTravel.ts` and `spinningVortexClearance.ts` are byte-for-byte unchanged
  (`git diff --exit-code origin/main -- <those files>`).
- `spinningVortexShaders.test.ts` extracts the SDF source (from `float ribCell` through the end of `surfaceRib`, which
  covers `ribCell`, `oct`, `variantParts`, `variantSdf`, `smax`, `map`, `normalAt`, `twistedFrame` and `surfaceRib`) and
  snapshots it separately from the shading snapshot. That snapshot is written on the unchanged base before any shading
  change, so S1 changing it is a failure.

## C6 Dust (`enhanced/spinningVortexDust.ts`, lazy chunk only)

```ts
export const DUST_REDUCED_MOTION_SPEED = 0.25; // drift speed factor under reduced motion (AC9)
export interface SpinningVortexDustOptions {
    maxCount: number; // buffers are allocated once at this size
    reducedMotion: boolean;
    // The march material's own uniform objects, shared, never copied: uTan, uRibTravel, uTimePhase, uIntensity, uSway.
    uniforms: Record<'uTan' | 'uRibTravel' | 'uTimePhase' | 'uIntensity' | 'uSway', IUniform>;
}
export class SpinningVortexDust {
    readonly scene: Scene; // holds one Points; the look renders it into its HDR target after the march, before bloom
    constructor(options: SpinningVortexDustOptions);
    setCount(count: number): void; // clamped to 0..maxCount via the draw range; never reallocates
    get count(): number;
    readonly driftScale: number; // 1, or DUST_REDUCED_MOTION_SPEED under reduced motion
    dispose(): void; // geometry and material; idempotent
}
```

- The vertex shader projects in the march camera's own convention: the camera sits at `(uSway, 0)` looking down +z with
  a ray of `normalize(vec3(uv * uTan, 1))`, so clip space is `vec4(rel.xy / uTan, depthTerm, rel.z)` for `rel`, the
  mote's position relative to the camera. It does not use three's camera matrices.
- Motes stay inside the clearance tube (radius under `CLEARANCE_RADIUS` around the camera line). That space is always
  open, so no wall can hide a mote and no depth buffer is needed.
- Motion comes only from uniforms (no CPU work per frame): a z position that wraps by `uRibTravel` over a depth that is
  a whole multiple of `RIB_SPACING` (so the wrap never pops), and a slow swirl from `uTimePhase` times `driftScale`.
- Reduced motion (as built): `driftScale` scales the swirl's amplitude, not its phase rate. `uTimePhase` wraps at 2π,
  so multiplying it by 0.25 would jump at the wrap. The swirl's speed is amplitude times rate, so it is still 25% of
  normal (AC9). Travel along z follows `uRibTravel`, as the nave does.
- Additive blending, no depth test or write, fading by distance and toward the near plane, brightness bounded (each
  mote's linear color at most 0.6). Count 0 draws nothing.

## Art direction (S1 and S3)

What makes the old look flat, measured on captures of `origin/main` (summer2000, fredagain1 and imyourgirl at 10, 18
and 26 s, both looks): the median pixel sits at 0.26 to 0.41 linear luminance, a washed mid-gray; mean saturation is
only 0.08 to 0.20; saturated pixels fall in 2 to 6 hue bins of 10 degrees (gray plus the orange cracks); local
contrast is low (0.017 to 0.046). Old colorfulness ranges from 15 to 49 per frame. The cause is visible in every frame:
the ribs are matte, near-white glass covering about half the frame, the walls are neutral gray, the end light is a
white disc and the fog is gray-black. The only hue is the orange crack network.

- The walls get a dark, saturated base (deep indigo to violet-black). Revised twice after review. The molten crack
  network was cheesy and off-theme, and the caustic lines that replaced it showed the pixels of the half-resolution
  march. The walls are now eight soft stained-glass facet panels in the variant's color family, with no fine detail.
  Each snare (the old fissure reaction, same drive and bound) sends one wave of light down the walls and the ribs on
  the same front, at `RIB_PULSE_SPEED`, timed by the hub's `snareAge`.
- The bar phase's twist and sway follow the slow intensity (`spinningVortexMotionScale`): 7% of full below 0.8 and full
  at 1.0, so calm passages settle (motion sickness) and intense ones keep the full spin.
- The ribs stop being matte white: dark, saturated glass bodies whose edges and fresnel rims glow in a saturated
  version of the variant's tint, so the three variants read as three color families and the frame gains contrast
  instead of losing it to a white mass.
- Depth hue ramp: warm (amber, magenta) near the camera, cool (teal, deep blue) far away, with colored fog in place of
  the near-black gray, so depth reads from hue as well as brightness.
- The end light and the shafts take the lead hue, which keeps the lead reaction visible.
- Optional glow accumulated in the existing march loop (a halo term from the distances already computed, no extra `map`
  calls).
- Targets per capture (AC1, AC2): Hasler-Süsstrunk colorfulness at least 1.5 times the old capture at the same frame,
  p95 relative luminance under 0.95, and a clipped-white share no higher than the old capture's.
