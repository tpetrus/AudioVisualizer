# Dancer boiler room: frozen contracts

Frozen by the wf-build orchestrator before any worker starts, from plan `dancer-boiler-room` r1 (hash
13ef488811bc5fd6), refined against `origin/main` 0cf49e3. Workers implement these exactly; a change goes back to the
orchestrator. The constants named here live in `app/features/visualizers/dancing-character/dancingCharacterConfig.ts`
(section "The boiler room"); the values are the starting tune, the names are the contract.

## Baselines (measured on 0cf49e3, before S2)

| Measure | Standard | Enhanced |
|---|---|---|
| e2e draws per frame (`trackRenderedFrames`, software WebGL, fake mic) | 19 | 45 |
| e2e longest frame gap over 8 s | 43 ms | 207 ms |
| `npm run size`, total JS gzip | 400.12 of 400.5 kB (after merging #189) | (same build) |

AC6's draw bound is checked in e2e as draws per frame at most 1.25 × the baseline (standard 23, enhanced 56). The
longest gap is printed for the record but not asserted: it is timing on a shared CI runner and would flake. Draws per
frame are deterministic.

The total JS budget has 0.38 kB left, so the room will need a budget increase. AGENTS.md allows it when the PR says why;
the increase goes in the PR that adds the room and names the measured growth.

## C1 Pure tube layout and patterns (`dancingCharacterRoomPatterns.ts`, no three.js import)

```ts
export type RoomDetail = 'standard' | 'enhanced';
export const TUBE_GROUP_WALL = 0;
export const TUBE_GROUP_CEILING = 1;
export type TubeGroup = typeof TUBE_GROUP_WALL | typeof TUBE_GROUP_CEILING;

// Preallocated for `capacity` tubes; layoutTubes only writes into it.
export interface TubeLayout {
    readonly capacity: number;
    readonly position: Float32Array; // 3 per tube: the tube's center, feet at y = 0, floor center at x = z = 0
    readonly rotation: Float32Array; // 3 per tube: Euler XYZ of a tube whose rest axis is +y
    readonly length: Float32Array; // 1 per tube, meters
    readonly group: Uint8Array; // TUBE_GROUP_*
    readonly u: Float32Array; // 0..1: place around the walls (walls) or across the ceiling (ceiling), for the patterns
    readonly v: Float32Array; // 0..1: height up the wall (walls) or depth across the ceiling (ceiling)
}
export function createTubeLayout(capacity: number): TubeLayout;
// Fills `out` for the detail level and returns the tube count: at most ROOM_TUBES_STANDARD or ROOM_TUBES_ENHANCED, and
// at most out.capacity. Every tube lies on a wall (just inside ROOM_HALF_EXTENT) or on the ceiling (just under
// ROOM_HEIGHT). Deterministic.
export function layoutTubes(detail: RoomDetail, out: TubeLayout): number;

// The slow part of a tube's level: idle breathe, the wall sweep, the ceiling chase and a gentle bass swell.
// Returns ROOM_IDLE_MIN..1. On silence (bass 0, beatPhase undefined) it stays inside ROOM_IDLE_MIN..ROOM_IDLE_MAX.
// `beatPhase` is undefined while no beat is known (the patterns then run on `time`). With reducedMotion the patterns
// are slow fades only (no chase or sweep that moves faster than a fade).
export function tubeBase(
    u: number, v: number, group: TubeGroup,
    beatPhase: number | undefined, bass: number, time: number, reducedMotion: boolean,
): number;
// Where the tube sits on the palette, 0..1 around the color wheel (the caller wraps it); the room's own pattern over
// the floor's palette (D9).
export function tubeHue(u: number, v: number, group: TubeGroup, time: number): number;
// Moves `previous` toward `target` by at most `maxStep`. BoilerRoom applies it to the mean of the base levels.
export function limitStep(previous: number, target: number, maxStep: number): number;
// The total level, 0..1: min(1, base + flash * ROOM_FLASH_GAIN). `flash` is already the limiter level times the flash
// strength (C3); it is the only term allowed to move the room's mean faster than ROOM_MAX_LUMA_STEP per frame.
export function tubeLevel(base: number, flash: number): number;
```

Pattern-tuning constants (speeds, widths, the swell gain, ROOM_FLASH_GAIN) are added to the config's room section by
S1 with a comment each.

## C2 BoilerRoom (`dancingCharacterRoom.ts`)

```ts
export type RoomGlow = 'none' | 'halo';
export interface RoomMaterials {
    readonly tube: THREE.MeshBasicMaterial; // self-lit, the enhanced look sets toneMapped = false on it
    readonly halo: THREE.MeshBasicMaterial | null; // present while setGlow('halo')
    readonly shell: THREE.MeshStandardMaterial; // walls and ceiling, lit by the club's lights
    readonly props: THREE.MeshStandardMaterial; // beams and pipes
}
export class BoilerRoom {
    constructor(scene: THREE.Scene); // builds at 'standard' detail and adds everything to the scene
    get detail(): RoomDetail;
    get glow(): RoomGlow;
    get tubeCount(): number;
    get tubes(): THREE.InstancedMesh; // read-only, for tests and the enhanced look
    get materials(): RoomMaterials;
    // The dancer's feet; the room's floor level follows them the way the club's floor does.
    setFloorY(y: number): void;
    // Rebuilds the tube layout (and the halo, if on) for the detail; no-op when unchanged.
    setDetail(detail: RoomDetail): void;
    // Adds or removes an additive halo InstancedMesh that shares the tubes' matrices and instance colors.
    setGlow(glow: RoomGlow): void;
    // Writes every tube's instance color in place. No allocation per call. The mean of the base levels moves at most
    // ROOM_MAX_LUMA_STEP per call (limitStep); the flash term rides on top.
    update(
        beatPhase: number | undefined, bass: number, dt: number,
        flash: number, reducedMotion: boolean, palette: ClubPalette,
    ): void;
    // Removes every object it added and frees its geometries and materials. Idempotent.
    dispose(): void;
}
```

- Draw calls added by the room: at most 6 in standard mode and at most 10 in enhanced mode (halo included).
  Planned: walls and ceiling shell (1), beams and pipes as one InstancedMesh (1), tubes (1), halo (1).
- Tubes and halo are on the default layer, so the enhanced floor's mirror shows them (see the C2 revision below).
- No room object casts shadows. Room objects take the scene fog except the tubes and halo (`fog: false`), so the far
  tubes stay colored in the haze.

## C3 Shared flash budget and palette (`dancingCharacterClub.ts`, `dancingCharacterScene.ts`)

`ClubPalette` and `paletteColor` live in their own module, `dancingCharacterPalette.ts`, so the club and the room
both import them without an import cycle between `dancingCharacterClub.ts` and `dancingCharacterRoom.ts`.

```ts
// dancingCharacterPalette.ts
// The floor's palette, shared with the room. ClubSet owns one instance and updates it in place.
export interface ClubPalette {
    readonly rainbow: boolean;
    readonly hueOffset: number; // 0..1
    readonly floor: THREE.Color;
    readonly accent: THREE.Color;
}
// Writes the palette's color at `place` (0..1 around the wheel, wrapped here) into `out`: rainbow mode is
// setHSL(hueOffset + place, CLUB_TILE_SATURATION, CLUB_TILE_LIGHTNESS), otherwise floor lerped to accent by
// 0.5 + 0.5 cos(2π place). The floor's tiles and the room's tubes both use it.

// dancingCharacterClub.ts
export function paletteColor(palette: ClubPalette, place: number, out: THREE.Color): THREE.Color;

class ClubSet {
    get room(): BoilerRoom; // read-only, for the enhanced look
    setReducedMotion(reduced: boolean): void; // forwarded to the room's update
    // update(): flash = limiter.level * flashStrength once per frame; the same value drives the floor lift, cones,
    // spill lights and room.update.
}
```

- `ClubSet` constructs, owns, updates (`setFloorY` and `update` forward) and disposes the BoilerRoom.
- Background and fog become the room's haze: `CLUB_BACKGROUND` stays the haze color, the fog uses ROOM_FOG_NEAR and
  ROOM_FOG_FAR (CLUB_FOG_NEAR and CLUB_FOG_FAR are removed).
- `DancingCharacterScene` calls `club.setReducedMotion(true)` next to `setFlashStrength` when `options.reducedMotion`.
- AC4's metric: the combined luminance is the instance-count-weighted mean of the Rec.709 luma
  (0.2126 r + 0.7152 g + 0.0722 b) of every floor tile and room tube instance color, ripple included. A large jump is a
  rise of more than FLASH_JUMP_THRESHOLD within one frame; at most CLUB_MAX_FLASHES_PER_SECOND in any 1 s window.

## C4 Enhanced render path (S4, built only if the bloom go/no-go passes)

`EnhancedLook` gains `render(): void` and `readonly composing: boolean`, and its existing `resize()` also resizes the
composer to the drawing buffer. The dancer hook's SceneHandle has stable `render` and `resize` closures that call
`look.render()` while `look.composing` is true, otherwise `renderer.render(scene, camera)`. The composer follows
`bass-ink/enhanced/bassInkEnhanced.ts`: try/rollback in construction, bloom skipped when tiny, render-scale step-down
from the existing FrameRateMonitor, disposed with the look. Color pipeline per plan D12: a HalfFloat RenderPass target
with 4 MSAA samples, OutputPass applies the tone mapping and sRGB once, renderer tone mapping only while not composing.
If the go/no-go chooses the halo, the look calls `club.room.setGlow('halo')`, there is no composer, and C4's render
path is not built.

## C5 Sky removal (S3)

Enhanced mode no longer creates the sky dome or loads the qwantani texture. The asset, its CREDITS entry, its
`ENHANCED_ASSET_URLS` entry and the `ENHANCED_SKY_*` config are deleted. `e2e/enhanced-graphics.spec.ts` drops qwantani
from its request filter. `docs/plans/dancer-enhanced-graphics/contracts.md` C2 is revised to say the sky was replaced by
the boiler room. PMREM environment lighting stays. `apply()` calls `club.room.setDetail('enhanced')` and sets
`toneMapped = false` on the room's tube (and halo) material with the other self-lit materials; `dispose()` puts the
room back to 'standard' detail and 'none' glow.

## Q1 outcome (2026-12-04): the halo ships, bloom does not

Decided before any S4 code, from the frozen AC6 bound. After S3 the enhanced look draws 49 times per frame in e2e
(limit 56, 1.25 × the 45 baseline). An UnrealBloomPass with its default 5 mip levels adds about 13 full-screen draws
(high-pass 1, blur 5 × 2, composite 1, blend 1), and the RenderPass and OutputPass of C4 one more, so bloom would land
near 63 and fail AC6 on draw count alone, before frame time on software WebGL. The halo adds 1 draw (50). So enhanced
mode calls `club.room.setGlow('halo')` in `apply()`, the halo material is not tone mapped (like the tubes), there is no
composer, and C4's render path is not built (`useDancingCharacterScene.ts` is unchanged). AC4's manual bloom check
becomes a check that the halo does not visibly widen the flashing area.

### C2 revision (2026-12-04): the mirror shows the tubes

Measured while checking the halo: three r186's Reflector makes its camera with `camera.clone()`, which copies the main
camera's layers, so ROOM_TUBE_LAYER does not keep the tubes out of the enhanced floor's reflection. The reflection of
the LED walls on the glass floor reads as a real club, and the enhanced look stays at 49 to 50 draws per frame (limit
56), so the tubes stay in the mirror. The "Reflector excludes the tube layer" clause of AC6 and C2 is withdrawn. The
layer did nothing, so ROOM_TUBE_LAYER was removed on 2026-12-08.

## D15 (2026-12-04, user feedback on the screenshots): sparser tubes, a warehouse, a textured floor

The user compared the room with Boiler Room set photos and asked for fewer tubes, a more warehouse-like room and a
floor with texture. Within the frozen contracts (the tube counts are ceilings, so fewer is allowed; the props stay one
InstancedMesh; the shell stays one mesh):
- Tubes: sparse vertical sticks with clear gaps between them, about 8 to 12 per wall and a few on the ceiling
  (roughly 50 in standard and 80 in enhanced instead of 156 and 400). Slanted and flat runs mostly go.
- Warehouse: steel roof trusses (top chord, bottom chord and diagonals) across the ceiling and steel columns along
  the walls, in the props InstancedMesh; rougher concrete wall panels.
- Floor: a procedural concrete texture (generated once from a seeded noise, no asset) on the room's ground around the
  LED floor, and a panel texture on the walls. Built once, disposed with the room, no per-frame work.

## D16 (2026-12-10, user feedback): brick walls, and a room that falls into the dark

The user found the warehouse too evenly lit ("like the lights are on in the building"), and asked for walls that differ
from the floor and a darker, more dramatic look. The key and hemisphere lights that model the dancer were lighting
every wall equally.

- The shell and props materials get a shader patch (`darkenRoomMaterial`, `dancingCharacterRoomSurfaces.ts`): their
  light, emissive included, stays full within ROOM_DARKNESS_NEAR of the dancer's feet and fades to ROOM_DARKNESS_FLOOR
  (walls: ROOM_DARKNESS_WALL_FLOOR) by ROOM_DARKNESS_FAR, with heights weighted by ROOM_DARKNESS_HEIGHT_WEIGHT. The
  dancer, the LED floor, the beams and the self-lit tubes are unchanged, so AC3 and AC4 are untouched.
- Walls sample a seeded procedural brick texture; the ground and ceiling keep the concrete. The choice is per face in
  the same shader, so the shell stays one draw (C3's draw bounds unchanged).

## D17 (2026-12-10, user feedback with a reference photo): one hard spotlight on the dancer

The user asked for the light to be set specifically on the dancer, like a single stage spotlight in the dark, with the
LED floor still glowing but more subtly.

- `DancerSpotlight` (`dancingCharacterSpotlight.ts`, owned by `ClubSet`): a steady, narrow warm-white `SpotLight` from
  nearly overhead (SPOT_SOURCE), no shadow, plus one additive mesh holding the visible shaft and the pool on the floor.
  It never flashes, so the photosensitivity budget (AC4) is unchanged.
- The beam and pool are one mesh, one more draw. The room e2e's mean draws per frame vary with what is on screen when
  it samples: 19 to 23 in standard (C3's bound is 23) and 45 to 53 in enhanced (bound 56) across runs on 2026-12-10.
  At its peak the standard look sits on the bound, so it has no room for anything else without removing a draw first.
- The key light drops from 2 to 0.7 and the hemisphere fill from 0.35 to 0.15. The LED tiles' calm and dancing levels
  drop from 0.45 / 0.9 to 0.22 / 0.5, so the floor glows under the pool instead of competing with it.
