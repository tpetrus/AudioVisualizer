# Bass-ink aurora: frozen contracts

Frozen by the wf-build orchestrator before any worker started (plan `bass-ink-aurora` r2, hash `139dd9fdb43b5328`,
base `3ef0b06`). A change to anything here is an escalation, not a worker decision. The types live in
`app/features/visualizers/bass-ink/aurora/auroraTypes.ts`; this file records what the types cannot say.

## Refinements of the plan's contracts

The plan's C1 to C3 were sketches. Refined here, with the reason:

- **One mesh, one draw.** The curtain is one fullscreen quad (clip-space positions, `frustumCulled = false`) whose
  fragment shader sums its layers in a loop (`for (int i = 0; i < MAX_LAYERS; i++) { if (i >= uLayers) break; ... }`).
  The luminance cap must apply to the *sum* of the layers (plan F7), which separate additive meshes cannot do. Depth
  between layers is parallax in the shader. Variant and level changes only write uniforms, so no second program is ever
  compiled (this also removes plan F3's worry about the enhanced shader-error handler).
- **Parented to the camera.** The quad is a child of the camera and the scene adds the camera to the scene
  (`scene.add(camera)`), since children of a camera render only when the camera is in the scene. `renderOrder = -1`,
  `depthTest = false`, `depthWrite = false`, `transparent = true`, `AdditiveBlending`.
- **Tints from the shown palette.** `setTints(palette)` takes the scene's `paletteShown` (`PalettePair`, linear RGB core
  and edge) instead of three `Color`s; the curtain desaturates them itself (D3) and derives a third tint between them.
- **`setAspect(aspect)`** added for the noise's horizontal scale, since the quad itself needs no resize.
- **`reducedMotion`** added to `AuroraInput`: the motion holds still under the preference, like the dust's sparks.
- **Caps passed in.** `new AuroraCurtain({ standard: auroraCap('standard'), enhanced: auroraCap('enhanced') })`, so
  the curtain does not import the mapper and the two can be built in parallel.
- **Two config files.** `auroraConfig.ts` (mapping tunables and caps, S1) and `auroraCurtainConfig.ts` (layer counts per
  variant and level, shader tunables, desaturation, centre mask, parallax periods, S2).

## C1 mapping (`auroraMapping.ts`)

```ts
export interface AuroraState { /* the mapper's own, preallocated */ }
export function createAuroraState(): AuroraState;
export function createAuroraUniforms(): AuroraUniforms; // the rest pose
// Writes midBand, highBand and brightness of `out` from the hub's snapshot.bands (HUB_BANDS order). Allocates nothing.
export function readAuroraBands(bands: ArrayLike<number>, out: AuroraInput): void;
export function mapAurora(input: Readonly<AuroraInput>, state: AuroraState, out: AuroraUniforms): void;
export function auroraCap(look: 'standard' | 'enhanced'): number;
```

- Band indices come from `HUB_BANDS` (`~/features/rhythm/rhythmConfig`), never hard-coded. Non-finite inputs read as 0.
- Energy is `0.6 * mid + 0.4 * high`, normalised by a slow adaptive peak (with a floor, so silence stays at rest), then
  slewed with an asymmetric one-pole (rise about 0.8 s, fall about 2 s).
- A free-running drift keeps `sway` and the ripple's motion moving at rest, except under `reducedMotion`.
- `auroraCap('standard')` is below 0.55 (`bassInkSceneConfig.post.bloomThreshold`) with a margin of at least 0.15 (about
  0.35). `auroraCap('enhanced')`, put through the enhanced grade conservatively
  (`pivot + (x - pivot) * ENHANCED_GRADE_CONTRAST * ENHANCED_GRADE_SATURATION`), stays below 0.7
  (`ENHANCED_BLOOM_THRESHOLD`) with the same margin, and also below the standard threshold. Tests read the thresholds
  from the configs, not literals.

## C2 curtain (`auroraCurtain.ts`)

`export class AuroraCurtain implements AuroraCurtainApi`, `constructor(caps: AuroraCaps)`.

- Layer counts (in `auroraCurtainConfig.ts`): software 1 layer, no ray octave; standard 2 layers, no ray octave; rich
  level 0: 4 layers and the ray octave, level 1: 3 layers and the ray octave, level 2 and above: 2 layers and the ray
  octave. A level outside the table clamps to its last row.
- The fragment shader: value noise only (no textures), vertical curtains fading out at top and bottom, the fold ripple,
  the sway, the hue shift, the tint cross-fade (it snapshots its current tints as the "previous" ones whenever `tintMix`
  goes down), a soft centre mask so the cloud area stays dark, and finally the summed colour scaled so its luminance
  (`dot(c, vec3(0.2126, 0.7152, 0.0722))`) never exceeds `uMaxLuma`. Output stays in linear light, as the other bass-ink
  shaders do.
- `update`, `setTints`, `setVariant`, `setAspect` and `setEnabled` allocate nothing.

## C3 control (`bassInkControls.ts`)

`{ section: 'Look', key: 'aurora', label: 'Aurora', type: 'checkbox', default: true }`, appended at the end of the Look
section (after Glow). Control values are not persisted (`useControlValues` starts from the defaults), so an older visit
cannot leave the key missing.

## Scene wiring (`useBassInkScene.ts`)

- Built once at mount after the camera; survives density rebuilds untouched; disposed in `dispose`.
- Each frame, after `hub.update()`: when `values.aurora` is on, fill one preallocated `AuroraInput`
  (`readAuroraBands(hub.snapshot.bands, ...)` with no source reading as zeros, `barPhase`, `changeCount`, azimuth from the
  camera position, `dt`, `reducedMotion`), call `mapAurora`, `curtain.setTints(paletteShown)` and `curtain.update`. When
  off, `setEnabled(false)` and none of that runs.
- Variant, after `updateEnhanced`: `software` on a software renderer; otherwise `rich` with
  `level = richLevelFor(enhancedLook.renderScale)` (a copy of the enhanced render scales in
  `auroraCurtainConfig.ts`, kept equal by a spec: importing the enhanced config would split it into a chunk the
  standard look fetches, which `e2e/bass-ink-enhanced.spec.ts` forbids) while `enhancedLook?.enabled`, else
  `standard`. So a disabled or failed enhanced look returns the curtain to `standard`.
- `resize` calls `setAspect`.

## Revision D12: calm brings the aurora forward (user request after review of PR #189)

Watching the first version, the user asked for the aurora to be most vivid and intense in calm passages (a bridge, an
intro) and to fade back somewhat when the beat comes in and the song has more movement, so the ink stands out. This
replaces the plan's "mid/high energy raises intensity" (AC2) as the primary drive; mids and highs keep a smaller,
breathing share.

- **Movement measure.** `AuroraInput.drumOnsetCount` = the hub's kick count plus snare count. The mapper turns its
  increases into a drum rate (hits per second) with a leaky integrator of a few seconds, and maps that rate to
  `calm` = 1 at no drums down to 0 at a busy groove (about 3 hits a second, configurable). `calm` is slewed
  asymmetrically: it falls over about a bar or two when the drums come in (so the ink takes over promptly) and rises
  over several seconds when they stop (so a short fill or a single hit never flickers it). The counters are absolute,
  not normalized like `bands`, which rescale to the last few seconds and so cannot tell a calm passage from a loud one.
- **Intensity.** `intensity` = mix(busy floor, calm level, calm) plus a smaller mid/high breathing term, still within
  0..1 and through the existing slew and section dip. A steady bass with no drum onsets reads as calm; that is accepted
  (the ink owns the bass, and the aurora still never follows it beat by beat).
- **Vividness and reach.** `vividness` follows `calm`; the curtain desaturates the palette by
  `desaturation * (1 - vividBoost * vividness)` (recomputed in `update`, no allocation, no shader change). `height` also
  rises with `calm`, so a calm passage shows more sky.
- **The brightness cap is unchanged**: however vivid, the shader's soft cap keeps the aurora alone below both bloom
  thresholds.
- **Telemetry.** The scene appends an `auroraCalm` column (after `auroraSway`).
- **New acceptance.** AC2' (unit-tested): with mids and highs held steady, a drum rate of zero gives clearly higher
  intensity, vividness and height than a busy groove; the beat coming in lowers intensity within about two bars at
  120 BPM; a single drum hit in a calm passage moves intensity by less than a small bound; the return after the drums
  stop is slower than the fade.

## Revision D12b: the percussive balance, not the onset counters, measures movement

Measured with `debug:viz` on five local tracks (seconds 10 to 28): the kick plus snare onset rate made `beatless.wav`
read fully busy (calm 0.00) and busier than `drums-128.wav` (calm 0.27), because the onset kinds fire on any sharp level
change, pads and melody included. Of the signals the scene already has, the hub layers' `percussive` balance separates
them: mean 0.34 on `beatless.wav` against 0.58 to 0.78 on every drum track.

- `AuroraInput.drumOnsetCount` is replaced by `AuroraInput.percussive` (0..1, `HubLayers.percussive`, 0 with no source).
- The mapper averages it with a symmetric one-pole of about 2.5 s, maps the average through
  `busy = smoothstep(calmBelow ≈ 0.4, busyAbove ≈ 0.6, average)`, and slews `calm = 1 - busy` as before (falls in about a
  bar or two, rises over several seconds).
- The layer reader is updated only while Focused is on today; the scene now updates it while Focused or the aurora is on
  (it brings the hub up to the same render time, so the later `hub.update()` stays a no-op).
- AC2' is restated with the percussive input: low percussive gives clearly higher intensity, vividness and height than a
  high one; a step up lowers calm below 0.5 within about 4 s; a single one-frame spike in a calm passage moves intensity
  by less than 0.05 over the next second; the return is slower than the fade.
