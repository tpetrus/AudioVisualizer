# Spinning Vortex enhanced look: frozen contracts (wf-build)

Frozen by the orchestrator before any worker starts. The plan is `spinning-vortex-enhanced.plan.json` (r1, hash
acbc11142282b00e). A worker that needs one of these to change stops and escalates; it never edits them on its own.

Already landed by the orchestrator (do not redo):
- `spinningVortexConfig.ts`: `HELIX_RIB_COUNT = 3`, `HELIX_PITCH = TWO_PI / HELIX_RIB_COUNT / RIB_SPACING`,
  `HELIX_RIB_RADIUS = 0.3`, `HELIX_RIB_INSET = 0.45`, `TEXTURE_PERIOD = 2`, `HELIX_SCALE = 0.6`.
- `spinningVortexShaders.ts`: `ENHANCED_DECLARATIONS_MARKER` and `ENHANCED_SHADING_MARKER`, written into
  `MARCH_FRAGMENT` as GLSL comment lines.
- `enhanced/spinningVortexEnhancedTypes.ts`: `SpinningVortexTextures` and `SpinningVortexMarchHost`.

## C1 Helical rib SDF parity
- Variant 0's pillar term is removed. In its place, three helical ribs in the twisted frame `p` that `map()` already
  builds: `phase = HELIX_PITCH * (p.z + uRibTravel)`, polar angle `atan(p.y, p.x) - phase` repeated `HELIX_RIB_COUNT`
  times, and a round rib of `HELIX_RIB_RADIUS` centered `HELIX_RIB_INSET` inside the wall. The radial coordinate is
  the same ellipse-scaled `len` the wall uses. The distance is scaled so the SDF's gradient magnitude stays at or below
  1 (Lipschitz), and the rib is `min`ed into `d`.
- `HELIX_PITCH * RIB_SPACING` is exactly `2*pi / HELIX_RIB_COUNT`, so the helix is continuous across a `ribTravel`
  wrap.
- The constants are interpolated into the GLSL with `glslFloat`. The CPU port in `spinningVortexClearance.ts` mirrors
  the GLSL line for line and reads the same constants and `inputs.ribTravel`.
- No rib point comes within `CLEARANCE_RADIUS` of the camera line, for any input in the clearance tests' `EXTREMES`.
- `VARIANT_COUNT` stays 3. Variants 1 (spires) and 2 (arches) do not change.
- `HELIX_RIB_RADIUS` and `HELIX_RIB_INSET` may be retuned (not renamed) only if the gradient or clearance test needs it.
  `HELIX_PITCH` and `HELIX_RIB_COUNT` are fixed.

## C2 Textures and the enhanced loader
- `enhanced/spinningVortexTextures.ts`:
  `loadSpinningVortexTextures(signal: AbortSignal, loader?: (url: string) => Promise<Texture>): Promise<SpinningVortexTextures>`.
  It loads the three images in parallel through `?url` imports, which appear only in this lazy module. It resolves the
  configured textures. On a failure, or when `signal` is aborted at any await, it disposes whatever loaded and rejects.
  Configuration: `RepeatWrapping` on both axes, mipmaps, `LinearMipmapLinearFilter`, anisotropy 4 (clamped to the
  renderer's maximum by the caller if needed), `SRGBColorSpace` for `stoneAlbedo`, `NoColorSpace` for the other two.
  The `loader` parameter is for tests only.
- Images: `enhanced/assets/stone-albedo.webp`, `enhanced/assets/stone-normal-rough.webp` (RGBA),
  `enhanced/assets/ice-detail.webp`, each 512x512 and seamlessly tileable, about 300 kB in total. They are generated
  deterministically by `scripts/spinning-vortex-textures/` (sharp) and released CC0 as our own work. The license is
  recorded in `enhanced/assets/CREDITS.md`.
- `enhanced/loadSpinningVortexEnhanced.ts`:
  `loadSpinningVortexEnhanced(signal, options: { renderer; host: SpinningVortexMarchHost; reducedMotion }, importer?)`
  resolves `SpinningVortexEnhancedLookApi | null` and never rejects. The lazy chunk checks half-float support, loads
  the textures, builds the RoomEnvironment PMREM, builds the enhanced material with `host.createMarchMaterial` and
  warms it with `host.compileMarchMaterial`. A missing program or `diagnostics.runnable === false` counts as a
  failure. It checks `signal.aborted` after every await. On any failure or abort it disposes everything built so far
  and resolves null. Only a non-abort failure warns.

## C3 ENHANCED_SURFACE shader interface
- The enhanced GLSL lives in `enhanced/spinningVortexEnhancedShader.ts`. Its
  `injectEnhancedSurface(source: string): string` replaces the two markers. It throws if a marker is missing.
- Defines on the enhanced material: `ENHANCED_SURFACE`, `HDR_OUTPUT`, `STEPS` (from the view),
  `ENVMAP_TYPE_CUBE_UV`, `CUBEUV_TEXEL_WIDTH`, `CUBEUV_TEXEL_HEIGHT` and `CUBEUV_MAX_MIP`, computed from the PMREM
  target's height the way three r186's `WebGLPrograms` computes them. The env map is sampled with
  `#include <cube_uv_reflection_fragment>` and `textureCubeUV`.
- Uniforms: `uStoneAlbedo`, `uStoneNormalRough`, `uIceDetail`, `envMap`, `uEnvIntensity`, `uSpecular`, `uTexScale`
  (= 1 / TEXTURE_PERIOD), `uEnhance` and `uPixelFootprint` (= 2 * uTan.y / march target height, the ray spread
  per pixel per unit of distance, which the look updates when the march size changes). `uExposure` lives on the look's output material, where the tone map runs.
- Sampling uses `textureLod` with a LOD from the hit distance `t` and the pixel footprint (no implicit derivatives in
  the hit branch). Triplanar coordinates use the twisted `p`, with `uRibTravel` added along z. Normal detail uses the
  whiteout blend in the twisted frame and is rotated back to the world for lighting.
- The shading block computes the enhanced base surface (albedo times headlamp diffuse, GGX headlamp specular, PMREM
  ambient) and sets `col = mix(col, enhancedCol, uEnhance)`. The emissive rib glow, strobe, fissures and frost that
  follow stay untouched and stay the only things bright enough to bloom.
- Output: the look's own HDR target and output fragment, with no EffectComposer and `renderer.toneMapping` untouched.
  The output fragment applies three's Neutral tone mapping with `uExposure` and mixes it with the existing gamma output
  by `uEnhance`. Bloom strength is also multiplied by the fade value, so at `uEnhance = 0` the picture equals basic.
- `uEnhance` starts at 0 on the first enhanced frame and rises linearly to 1 over `fadeSeconds` (about 0.6). It snaps
  to 1 under reduced motion. The look owns the ramp.
- Without injection the basic `MARCH_FRAGMENT` is unchanged apart from the two comment lines.
