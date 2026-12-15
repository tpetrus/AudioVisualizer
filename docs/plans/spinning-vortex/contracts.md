# Spinning Vortex: frozen contracts (wf-build)

Frozen by the orchestrator before any worker starts. The plan is `promote-subterranean-cathedral.plan.json` (r1,
hash fd3fc74a540d294c). A worker that needs one of these to change stops and escalates; it never edits them on its own.

Already landed by the orchestrator (do not redo):
- `ControlPanel`: `cameraLocked`, `onCameraLockedChange`, `viewChanged` and `onResetView` are optional. The lock button
  renders only with `onCameraLockedChange`, Reset view only with `viewChanged && onResetView`.
- `app/features/landing/visualizations.ts`: `interface Visualization { to; title; image; cameraControls?: false }`,
  `VISUALIZATIONS: readonly Visualization[]`.
- `e2e/visualizers.ts`: `VisualizerUnderTest.cameraControls: boolean`; `e2e/controls.spec.ts` skips the camera-lock
  test and `e2e/fullscreen.spec.ts` skips the lock-visible check when it is false.

## C1 Route and landing entry
- Route `/spinning-vortex` inside the `requireAudioLayout` in `app/routes.ts`, module `app/routes/spinningVortexPage.tsx`
  (repo naming `<camelName>Page.tsx`, overriding the plan's draft `spinningVortex.tsx`).
- `VISUALIZATIONS` entry, appended last:
  `{ to: '/spinning-vortex', title: 'Spinning Vortex', image: '/visualization-images/spinning-vortex.png', cameraControls: false }`.
- `CARD_RECIPES` key `spinning-vortex` (S4).
- Route meta title `Audio Visualizer - Spinning Vortex`.

## Shared signal code (D11)
`app/features/visualizers-lab/core/{labSignals,flashCap}.ts` and their tests move with `git mv` to
`app/features/visualizers/hub-signals/`, renamed:

| Old (lab) | New (hub-signals) |
|---|---|
| `core/labSignals.ts` | `hub-signals/hubSignals.ts` |
| `core/flashCap.ts` | `hub-signals/flashCap.ts` (name unchanged) |
| `LabSignals` (in labTypes.ts) | `HubSignals` in `hub-signals/hubSignalTypes.ts` |
| `LabSignalReader`, `createLabSignals` | `HubSignalReader`, `createHubSignals` |
| `LAB_NEVER`, `LAB_MAX_DT`, `LAB_MAX_FLASHES_PER_SECOND` | `SIGNAL_NEVER`, `SIGNAL_MAX_DT`, `MAX_FLASHES_PER_SECOND` in `hubSignalTypes.ts` |

Behavior and doc comments are unchanged apart from the names ("lab" wording becomes neutral). `labTypes.ts` keeps
`LabPrototype`, `LabContext`, `LabInstance`, `LabBudget`, `LabTier`; `LabInstance.update` takes `Readonly<HubSignals>`.
The three remaining lab prototypes and `LabCanvas` import from `~/features/visualizers/hub-signals/...`. No re-export
shims.

## Spinning Vortex module layout
Folder `app/features/visualizers/spinning-vortex/`. Cathedral files move with `git mv` (history kept):

| From `visualizers-lab/cathedral/` | To `spinning-vortex/` | Public names |
|---|---|---|
| `cathedralShaders.ts` | `spinningVortexShaders.ts` | `FULLSCREEN_VERTEX`, `BLIT_FRAGMENT`, `MARCH_FRAGMENT` |
| `cathedralSignals.ts` | `spinningVortexSignals.ts` | `SpinningVortexValues`, `createSpinningVortexValues`, `mapSpinningVortexSignals` |
| `cathedralVariants.ts` | `spinningVortexVariants.ts` | `VariantBlend`, `createVariantBlend`, `pickVariants` |
| `cathedralBudget.ts` | `spinningVortexBudget.ts` | `SpinningVortexTier = 'full' \| 'low'`, `spinningVortexBudgetFor(tier)`, `spinningVortexTargetSize`, `TargetSize`, `resolveTier(quality, isSoftware)` |
| `cathedralPrototype.ts` | `spinningVortexView.ts` | `SpinningVortexView` (below) |

New: `spinningVortexConfig.ts` holds every tuning constant, values unchanged from the lab: `RIB_SPACING = 4`,
`KICK_GLOW_MAX = 0.12`, `VARIANT_COUNT = 3`, `VARIANT_BLEND_SECONDS = 1`, `FOV_DEGREES = 70`, the budget numbers
(full 0.5 scale / 96 steps, low 0.33 / 40), and the mapping gains of `mapSpinningVortexSignals` may stay inline there
(they are the reaction, D8). S2 adds `CLEARANCE_RADIUS`, `CLEARANCE_SOFTNESS` and the phase constants here.

### SpinningVortexView (S1 creates; S2 may change only its internals and uniform wiring)
```ts
export interface SpinningVortexSettings {
    speed: number;       // multiplies the per-frame increment of travel and shader time (D10); 1 = lab
    brightness: number;  // 0..1, multiplies the final linear color; 1 = lab
    glow: number;        // 0..1, multiplies the kick glow, the rib crystal glow and the rib strobe; 1 = lab
}
export class SpinningVortexView {
    readonly camera: PerspectiveCamera;   // only fov/aspect matter; the shader ignores its transform
    constructor(renderer: WebGLRenderer, options: { width: number; height: number; pixelRatio: number; tier: SpinningVortexTier });
    update(signals: Readonly<HubSignals>, dtSeconds: number, settings: Readonly<SpinningVortexSettings>): void;
    setTier(tier: SpinningVortexTier): void;     // new STEPS define and target scale, no rebuild of the scene; no-op if unchanged
    render(): void;                              // LDR march into its target, then blit to the previously bound target
    renderHdr(target: WebGLRenderTarget): void;  // same march with HDR_OUTPUT defined: linear, unclamped, no gamma, into `target`; no blit
    readonly targetSize: Readonly<TargetSize>;   // the march size in device pixels for the current tier and canvas
    resize(width: number, height: number, pixelRatio: number): void;
    dispose(): void;                             // frees both march materials, blit material, target, geometry
}
```
`MARCH_FRAGMENT` ends with `#ifdef HDR_OUTPUT gl_FragColor = vec4(col, 1.0); #else <the lab's clamp + gamma> #endif`.
The HDR material is created lazily on the first `renderHdr` and shares the uniforms object.

### Controls (D10), `spinningVortexControls.ts`
```ts
export const spinningVortexControls = [
    { section: 'Motion', key: 'speed', label: 'Speed', type: 'range', min: 0.25, max: 2, step: 0.25, default: 1 },
    { section: 'Look', key: 'brightness', label: 'Brightness', type: 'range', min: 0.2, max: 1, step: 0.05, default: 1 },
    { section: 'Look', key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 1 },
    { section: 'Look', key: 'quality', label: 'Quality', type: 'select',
      options: [{ value: 'auto', label: 'Auto' }, { value: 'low', label: 'Low' }, { value: 'high', label: 'High' }], default: 'auto' },
] as const satisfies readonly ControlDefinition[];
export const spinningVortexEnhancedControls = [
    ...spinningVortexControls,
    { section: 'Enhanced', key: 'bloom', label: 'Bloom', type: 'range', min: 0, max: 1, step: 0.05, default: 0.6 },
] as const satisfies readonly ControlDefinition[];
```
Brightness and Glow max out at the lab values (defaults = max), so neither can exceed the flash cap or the kick-glow
limit. Quality `auto` resolves with `isSoftwareRenderer(renderer)` from `~/lib/three/renderBudget` (`low` on software,
`full` otherwise); `high` = `full`.

### Scene hook and page
- `useSpinningVortexScene(containerRef, { hub, layersReader, valuesRef, enhanced, onEnhancedStatus, onSlowFrames })`:
  no orbit view (D9). Per frame: clamp dt to `SIGNAL_MAX_DT`, `layersReader.update()`, `reader.read(hub.snapshot,
  layersReader.layers, dt)`, `view.setTier(...)` from `values.quality`, `view.update(...)`. Pixel ratio capped at 2 as
  `LabCanvas` does. DEV-only `registerTelemetryProbe('spinning-vortex', [...])` with at least `travel, wallHeave,
  kickGlow, strobe, mix` and `tickTelemetry(dt)`, as cubes does.
- `SpinningVortexPage`: cubes page shape (fullscreen wrapper, `FullscreenLayer`, `LoadingOrb` while enhanced loads,
  `SlowFrameNotice`, `EnhancedGraphicsToggle` header) with `ControlPanel` given **no** camera props.

## C2 Wrapped phase uniforms (S2)
`spinningVortexPhase.ts`:
```ts
export interface PhaseState { /* float64 accumulators, already wrapped; previous beatPosition */ }
export interface PhaseUniforms { ribTravel: number; beamPhase: number; timePhase: number; glintTick: number }
export function createPhaseState(): PhaseState;
export function advancePhases(state: PhaseState, dtSeconds: number, beatPosition: number, speed: number, out: PhaseUniforms): void;
```
- `ribTravel` in [0, RIB_SPACING): replaces `uTravel` in `ribCell`.
- `beamPhase` in [0, 2pi): `travel * 0.05` (the beams term).
- `timePhase` in [0, 2pi): `time * 0.3` (the beams' sway term).
- `glintTick` integer in [0, GLINT_TICKS): `floor(time * 8)` for the frost glints.
The increments are `max(0, beatPosition - previous) * RIB_SPACING * speed` and `dt * speed`; the first call takes the
current beatPosition as the baseline. At speed 1 the image equals the lab's. The shader receives no raw `uTravel` or
`uTime`. Re-derive the term list from `MARCH_FRAGMENT` by search: any other use of travel or time gets its own term.

## C3 Clearance SDF parity (S2)
`spinningVortexClearance.ts` exports `sceneDistance(p: Vec3Like, variantA: number, variantB: number, blend: number,
uniforms: ClearanceInputs): number`, a float64 CPU twin of GLSL `map()` including
`d = smax(d, CLEARANCE_RADIUS - length(p.xy - pathXY(p.z)), CLEARANCE_SOFTNESS)` applied after the variant blend, with
`pathXY(z) = rotate(uTwist * z) * uSway` (the camera's line in the twisted frame). `smax` must be >= `max` (polynomial
smooth max), so the sign guarantee survives the softening. The GLSL constants are injected from
`spinningVortexConfig.ts` by template string; a test checks the shader contains them.

## C4 Enhanced loader (S3)
`enhanced/loadSpinningVortexEnhanced.ts`: a copy of `loadCubesEnhanced`'s contract.
```ts
export type SpinningVortexEnhancedModule = typeof import('./SpinningVortexEnhancedLook');
export type LoadSpinningVortexEnhancedResult = { ok: true; Look: SpinningVortexEnhancedModule['SpinningVortexEnhancedLook'] } | { ok: false };
export function loadSpinningVortexEnhanced(signal: AbortSignal, importer?: () => Promise<SpinningVortexEnhancedModule>): Promise<LoadSpinningVortexEnhancedResult>;
```
The Look (in `enhanced/spinningVortexEnhancedTypes.ts`):
```ts
export interface SpinningVortexEnhancedLookApi {
    readonly target: WebGLRenderTarget;     // HalfFloat, sized from view.targetSize; the view's renderHdr draws into it
    update(frame: { dt: number; flash: number }, settings: { bloom: number }): void;
    render(): void;                         // bloom (bass-ink post code reused, reduced resolution) + gamma to the canvas
    resize(width: number, height: number): void;  // device-pixel march size
    dispose(): void;
}
// constructor(options: { renderer: WebGLRenderer; width: number; height: number; reducedMotion: boolean }); throws when
// half-float color targets are not renderable, and the hook then reports 'error' and keeps the basic look.
```
No post fog (D12). The flash cap and the kick-glow limit hold: bloom may not add brightness driven by anything except
the already-capped `flash`.

## C5 Size budget (S4)
Base (f7cc8934 + contract edits): Total JS 409,431 B of 410,000. The limit is raised by the measured delta rounded up
to 0.25 kB; the PR states the route chunk, enhanced chunk and total deltas.
