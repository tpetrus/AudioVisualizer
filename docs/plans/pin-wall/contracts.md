# Pin wall: frozen contracts

Frozen by the wf-build orchestrator before any worker started. The code side lives in
`app/features/visualizers/pin-wall/pinWallConfig.ts` (constants) and `pinWallTypes.ts` (types). A worker that needs
to change either escalates instead.

## Geometry

- The camera sits at `(0, 0, CAMERA_DISTANCE)` and looks down `-z`, with a vertical field of view of `CAMERA_FOV`. It
  never moves. There is no orbit view, camera lock or reset view.
- The wall's rim lies in the plane `z = 0`. It is a rectangle of `±halfWidth` by `±halfHeight` (C1).
- The wall is an inverted pyramid (a recessed funnel). The apex is at `(0, 0, -depth)`. A wedge is a triangle between
  the apex and one rim edge:
  - top: `z = depth * (y / halfHeight - 1)`, owns `y/halfHeight >= |x|/halfWidth`, `y > 0`
  - bottom: `z = depth * (-y / halfHeight - 1)`
  - right: `z = depth * (x / halfWidth - 1)`, owns `x/halfWidth > |y|/halfHeight`
  - left: `z = depth * (-x / halfWidth - 1)`

  Each wedge's tilt is therefore `atan(depth / halfExtent)` of its own axis, so all four apexes coincide. Adjacent
  wedges meet exactly on the diagonals from the apex to the rim corners.
- A wedge's unit normal points toward the camera. For example, the top normal is `normalize(0, -depth/halfHeight, 1)`.
- Ties on a diagonal go to the wedge listed first above. A pin on a diagonal is skipped anyway (C2).
- **Backing plates:** the same pyramid shifted by `-BACKING_OFFSET` in z. That is four triangles with the apex at
  `(0, 0, -depth - BACKING_OFFSET)` and rim corners at `(±halfWidth, ±halfHeight, -BACKING_OFFSET)`. A plain z shift
  keeps the plates on the same diagonals.

## C1 `fitWall(view: WallView, aspect: number): WallExtent`

The funnel opens toward the camera, so the rim is the nearest part of the wall. The plates' rim at `z = -backingOffset`
is the last thing a frustum ray must not pass outside. Hence:

```
t = tan(fovDeg / 2)
halfHeight = (distance + backingOffset) * t + pitch
halfWidth  = (distance + backingOffset) * t * aspect + pitch
```

This is independent of Depth by construction. `pinWallLayout.test.ts` proves coverage with a real
`THREE.PerspectiveCamera` and `THREE.Raycaster`. At aspects 16:9, 21:9, 4:3 and 9:16 and Depth `DEPTH_MIN`,
`DEPTH_DEFAULT` and `DEPTH_MAX`, every frustum corner ray and edge-midpoint ray (NDC `(±1,±1)`, `(0,±1)`, `(±1,0)`)
hits the backing plates' geometry built by the same module.

## C2 `buildQuadrants(options, previous?): PinLayout` and `setDepth(layout, depth, matrices): void`

- **Lattice:** `cols = 2 * ceil(halfWidth / pitch) + 1` and `rows = 2 * ceil(halfHeight / pitch) + 1`, centered, with
  `flatX = (col - (cols-1)/2) * pitch` and `flatY = ((rows-1)/2 - row) * pitch` (row 0 is the top).
  `cell = row * cols + col`.
- **Pin radius:** `pinRadius = PIN_RADIUS_RATIO * pitch`.
- **Skip:** a pin is skipped when its flat perpendicular distance to either diagonal of its wedge is below
  `pinRadius`. That distance is to the line through `(0,0)` and `(±halfWidth, ±halfHeight)`. The skip never depends on
  Depth.
- **Cap:** if the kept count exceeds `cap`, multiply the pitch by `sqrt(count / cap)` and rebuild. Repeat until
  `count <= cap`.
- **Arrays:** they are sized `options.capacity`, which must be at least `cap`. When `previous` is given with the same
  capacity, its arrays are reused and not reallocated.
- **`setDepth(layout, depth, matrices)`:** writes `base` (the flat position lifted onto its wedge plane), `normal`,
  `seam` and the 16-float instance matrices. The matrix is translation `base`, rotation taking `+z` to `normal`, and
  scale `(pinRadius, pinRadius, 1)`. The pin geometry is a unit-radius cylinder along `+z` with its tip at `z = 0`.
  `setDepth` never changes `count`, `flatX`, `flatY`, `wedge` or `cell`.
- **Seam attenuation (K1):** for a pin of wedge `w`, take each diagonal it borders. Let `u` be the flat unit vector
  perpendicular to that diagonal, pointing from the pin toward the diagonal. Let `k = max(0, dot(normal_w, u))`, the
  rate at which the tip walks toward the diagonal per unit of extension. Let `d` be the flat perpendicular distance to
  the diagonal. Then:

  ```
  seam = min over both diagonals of clamp((d - pinRadius) / (REACH * k), 0, 1)    (1 when k == 0)
  ```

  An extended tip never comes within `pinRadius` of the diagonal's vertical plane, so the tips of two pins across a
  seam stay at least one pin diameter apart. Near the apex, pins of opposite wedges are also covered: if the brute-force
  test fails there, the worker adds an apex term in the same style and reports it.
- **Extension:** the per-frame pin tip is `base + normal * heights[i] * REACH * relief * seam[i]`. Only matrix elements
  12..14 are written per frame.
- **Tests (`pinWallLayout.test.ts`):**
  - The apexes coincide.
  - Adjacent plates and wedges meet on the diagonals.
  - Every kept pin is owned by exactly one wedge.
  - At heights 1 and `relief` 1, every pair of pins from different wedges has tip distance `>= 2 * pinRadius`. Brute
    force over the pins near the diagonals, at Depth `DEPTH_MIN`, `DEPTH_DEFAULT` and `DEPTH_MAX`, at 16:9 and 9:16, full
    tier.
  - Across a `setDepth` change, count and flat xy are identical.
  - At `DEPTH_DEFAULT`, a fully extended corner pin's tip projects at least 6 px from its resting base at 1920x1080.
  - The full-tier 16:9 count lands in the range the budget documents.
  - Cap scaling works, and the low-tier scale applies.

## Budget (`pinWallBudget.ts`, owned by S1)

`pinWallBudgetFor(tier)` returns `{ pitch, cap, radialSegments }`:

- full: `pitch = PIN_PITCH`, `cap` = the kept count at 21:9 (rounded up to the next 100), and 6 radial segments
- low: `pitch = PIN_PITCH * LOW_TIER_PITCH_SCALE`, `cap` = the low tier's kept count at 21:9 (rounded up to the next
  100), and 5 radial segments

The numbers are written as literals with a test that recomputes them. `resolvePinWallTier(quality, isSoftware)`
follows `spinningVortexBudget.resolveTier`. Mesh capacity is the full cap, so a tier change never needs a new
`InstancedMesh`.

## Field (moved from the lab)

- `PinGrid` keeps its normalized coordinates: `x = flatX / halfHeight`, `y = flatY / halfHeight`, and `aspect =
  halfWidth / halfHeight`. Because `y` spans about -1..1 as in the lab, the patterns keep their look. It also
  carries `u`, the square radius `max(|x| / aspect, |y|)` (0 at the apex, 1 on the rim), and `along`, the pin's -1..1
  place along its square ring's side.
- `PinGrid.count` is the live count; the arrays have the capacity.
- `pinGridFromLayout(layout, out?)` fills a grid from a layout.
- `stepSprings` takes a `count`.
- `fillHeightField` and `fillPinColors` loop to `grid.count`.
- `createPinGrid` (the full lattice) may stay for tests.
- **Zones (added after the first review, `pinWallZones.ts`):** the hub's band energies (`AudioHubSnapshot.bands`, not a
  HubSignals change) drive three zones along `u`: sub, kick and bass at the center, low mids and mids at `u = 0.5`,
  highs at the rim. A zone is driven by a small share of its level plus its swing around a slow average, and what is
  new in it travels both ways along `u` as a ripple. `fillHeightField(heights, grid, frame, profile)` reads the profile
  at each pin's `u`, varied along its ring, over a faint pattern (ridge, spiral or rings; the lab's tiles are gone).
  The kick ring, the snare scan line and the hat glints are gone; the flash lights the raised tips (`tipFlash`, the
  shared flash plus a beat pulse, in the old seam lines' blue-white) and the key light stays constant.
- **Remap after a relayout:** a new pin takes the height and velocity of the old pin in the same lattice cell when the
  pitch and lattice center are unchanged. Otherwise it takes the old pin nearest by normalized xy, through the old cell
  index. It starts at 0 when there is none.

## Scene class `PinWall` (`pinWallScene.ts`, S2)

`new PinWall({ tier, aspect, settings, reducedMotion })` provides:

- `root: THREE.Group` holding the mesh, the plates and the lights
- `mesh`, `backing`, `lights`, `layout`, `grid`, `heights` and `layoutVersion` (implements `PinWallLike`)
- `relayout(aspect, tier)`: re-fit, rebuild the pin set into the same capacity, remap the springs, and bump
  `layoutVersion`. It replaces the pin geometry only when the radial segments change.
- `update(signals, dt, settings, fx?, bands?, bassPulse?)`:
  - map the signals and step the zones from `bands`
  - run `bassPulse` (`pinWallBass.ts`) over the wall as a ripple from the apex to the rim: the hook finds it as bass
    ink finds its swell (the gate input through a sensitive `BassBump` weighted by `BassFrame.presence`, then
    bass ink's floor and curve), and the ripple carries only the swell's rise, so a held bass does not hold the wall
    up. It owns `BASS_SHARE` (0.3) of each pin's travel; the zones' heights fill the rest. The pin wall is a bass
    reader (`'pin-wall'` added to `BASS_READERS`, an additive change to C5 of
    `docs/plans/bass-isolation-r3/contracts.md`)
  - break the middle apart on a strong push (`BassScatter`, the cubes' shatter on the pin wall's push): pins near the
    apex move out across the wall and toward the viewer, each by its own hashed share, then fall back over 0.28 s
- The backing plates are silver (`BACKING_COLOR`, partly metallic) like the pins, at the owner's request
  - under reduced motion, scale the tip flash and the zones' ripples by `REDUCED_MOTION_DAMPING`
  - fill the targets, call `fx?.addTargets`, step the springs, write translations and colors
  - call `setDepth` only when `settings.depth` changed
- `setMaterialOverride(material | null)`
- `dispose()`: frees its geometries and materials

The hook builds the camera, sets `scene.background = BACKGROUND_COLOR`, adds `root` and coalesces resizes. `resize`
only stores the aspect; the next `update` calls `relayout` once.

## C3 Enhanced look (S4)

- `enhanced/loadPinWallEnhanced.ts`: `loadPinWallEnhanced(signal, importer?)` resolves
  `{ ok: true, create: typeof createPinWallEnhanced } | { ok: false }` and never rejects. It is the only importer of
  `enhanced/pinWallEnhanced.ts`, which stays a lazy chunk (follow `cubes/enhanced/loadCubesEnhanced.ts`).
- `createPinWallEnhanced(ctx: PinWallEnhancedContext): PinWallEnhancedApi`, where:
  - **tip glow:** a per-instance emissive attribute on the pin geometry, read in a material patched with
    `onBeforeCompile`, and set with `wall.setMaterialOverride`
  - **bloom:** `EffectComposer` with `UnrealBloomPass`
  - **reflections:** a PMREM `RoomEnvironment` environment for reflective metal
  - **shadows:** only when `tier === 'full'`, from the key light; `setTier(tier)` turns them on or off on a live look
    when the Quality control changes the tier (added after integration, follow-up PW-F7)
  - **seam light:** removed after the first review; its beat pulse is part of the tip flash
  - **ripples:** the pure `ripple(distance, t)` (`enhanced/pinWallRipple.ts`) added in `addTargets` from kicks
  - **reduced motion:** ripples and glow pulses are damped
  - **`dispose`:** restores everything it changed
- The hook follows `useSpinningVortexScene`'s load flow: status, timeout, abort and slow-frame monitor. If the live
  look throws in `addTargets`, `update` or `render`, the hook disposes it, reports `error` and keeps rendering the basic
  look (PW-F7).
- In S2 the hook has the seam (a `look` variable that is always undefined) but no loader.

## C4 Controls and route (S3)

- Route `/pin-wall`, module `app/routes/pinWallPage.tsx`, title "Audio Visualizer - Pin Wall".
- Landing entry `{ to: '/pin-wall', title: 'Pin Wall', image: '/visualization-images/pin-wall.png', cameraControls: false }`.
- `pinWallControls`:
  - Response section: Stiffness, range 80..600, step 10, default `STIFFNESS_DEFAULT`
  - Look section: Depth, range `DEPTH_MIN..DEPTH_MAX`, step 0.5, default `DEPTH_DEFAULT`
- Every slider defaults to its maximum (owner's choice): Stiffness 600, Depth 32, Relief 1, Glow 1, Ripples 1
  - Look section: Relief, range 0.2..1, step 0.05, default 1
  - Look section: Quality, select auto/low/high, default auto
- `pinWallEnhancedControls` adds an Enhanced section: Glow 0..1 and Ripples 0..1 (both default 1).
- There are no camera props on `ControlPanel`.
