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

## C4 Architecture pass (user feedback after the first review on PR #238)

The user found that variant 1's spires still read as columns from the vault, wanted the walls and the ribs to be
completely different in color and texture, and found the whole nave too much like a tube inside a body. These
supersede the matching parts of C1 and C3.

- **Cross section:** a regular octagon with flat floor, vault and sides replaces the round section, still
  ellipse-scaled by `radius / height`. `oct(v) = max(max(abs(v.x), abs(v.y)), (abs(v.x) + abs(v.y)) * 0.70710678)`.
  Variant 2 keeps its pointed-arch blend, with the octagon in place of the round term.
- **Walls and ribs are separate parts:**
  `void variantParts(vec3 p, float cz, int id, out float wall, out float rib)`.
  - `wall` is the octagonal wall with no rib bump: `(radius - len) * 0.7`.
  - `rib` is the union of every rib in the variant. The ring ribs at each `cz` become hard-edged, with a square
    profile, protruding `0.55 + uRibPush` inward and `RING_RIB_HALF_WIDTH` either side of the cell center. Variant 0
    adds the C1 helical ribs, unchanged apart from the octagonal `len`.
  - `map()` uses `min(wall, rib)` per variant, blends the variants by `uMix` as before, and keeps the clearance
    `smax` unchanged.
  - Both parts stay 1-Lipschitz, as the numeric gradient test shows.
- **Variant 1:** the spires are removed. Lancet windows take their place: narrow pointed slots recessed into the
  wall facets midway between the ring ribs. A window only removes stone beyond the wall surface and never adds
  stone inside the nave, so nothing hangs from the vault or stands in the nave in any variant.
- **Material:** `float surfaceRib(vec3 p)` returns 1 where the rib part is the nearer surface and 0 on the wall,
  blended across `uMix`. At the hit, `float ribAmt = surfaceRib(p);` is in scope before the shading marker. `ribMask`
  stays defined, now equal to `ribAmt`, so the rib crystal glow and the strobe light only the ribs.
- **Basic colors:** the walls are dark neutral slate, the same for every variant. The ribs are bright cold crystal
  in `variantTint`'s per-variant hues.
- **Fissures:** the orange fissures become straight glowing mortar joints of an ashlar block grid on the walls only,
  laid out in the twisted frame with `z + uRibTravel`. The block length divides `RIB_SPACING`, so the joints travel
  and wrap exactly. The strength is still `uFissure`; only the pattern changes.
- **Frost:** the frost glints sit mostly on the ribs.
- **Enhanced look:** walls take the stone textures (regenerated as dark slate grain with faint strata and no
  wandering cracks); ribs take the ice textures and the per-variant crystal hue, with low roughness and stronger
  environment reflection. The stone-to-ice blend uses `ribAmt`, not the frost mask.
- **Unchanged:** uniforms, the audio mapping (heave, twist, sway, rib push), `CLEARANCE_*`, `VARIANT_COUNT`, the
  markers, the fade and the bloom rules. New constants go in `spinningVortexConfig.ts`.
