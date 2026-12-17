# Pin wall visualizer from the lab
> wf-plan plan `pin-wall-visualizer` revision 1 | status **final** | lane full | risk R1 | base dab95e4f6350 | updated 2026-12-16T00:30:43.350Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Request

> in a new worktree, not the main checkout, I want to implement the pin wall visualization that is currently in the lab into a real, fully fleshed out visualization.  I really like the look of it right now, but the wall needs to fill the full field of view, just like how cubes does.  since we wont be able to see the depth if we look at it straight on, I want to break up the wall into 4 triangular quadrants, where they are all angled slightly towards the center. This way we get a very interesting visualization, and dont lose the depth of the pin wall.  I also want to have an enhanced graphics mode that adds extra interest to the visualization

## Problem

The pin wall exists only as a DEV-only lab prototype (app/features/visualizers-lab/pin-wall/) with a fixed camera that does not fill the screen, no controls and no enhanced look. Users of the deployed app cannot open it, and viewed straight on a flat wall would hide the pin depth that makes it interesting.

**Users:** Visitors of the deployed app who pick an audio source and open visualizers; The repo owner, who tunes and maintains visualizers with the debug harness

**Evidence:**
- context-brief.md: pinWallPrototype.ts L70-72 fixed camera, fov 42, resize only sets aspect
- context-brief.md: prototypes.ts L2-11 registers it only in the DEV /lab
- User request in this session

## Goals

- Ship pin wall as a first-class visualizer (route, landing card, controls, e2e and visual coverage) that keeps the current lab look
- Fill the full field of view at any aspect ratio, like cubes, re-fitting on resize
- Split the wall into four triangular quadrants (top, right, bottom, left) meeting at the screen center, each tilted inward (recessed funnel) so pin depth stays visible head-on
- Add an enhanced graphics mode: bloom with emissive pin-tip glow, PBR metal pins with environment reflections and soft shadows, seam light and beat ripples from the center
- Graduate the prototype: remove it from the lab registry, no duplicate code

## Non-goals

- Changing the hub, rhythm tracker or signal mapping semantics beyond what the quadrant layout needs
- Upgrading three.js or adding new runtime dependencies
- Reworking other visualizers or the shared enhanced-graphics store
- Mobile-specific UI beyond the existing quality tiers

## Success metrics

- All CI gates green: format, lint, typecheck, 95% coverage, build, size budget, Lighthouse, e2e including the new visual baselines
- Owner sign-off in npm run dev: look matches the lab, quadrant depth reads head-on, enhanced mode adds visible interest
- No WebGL context or GPU leaks on round trips (existing e2e round-trip spec)

## Constraints

- Work in a new git worktree with its own npm ci; no junctions/symlinks; remove with npm run worktree:remove (AGENTS.md)
- Follow add-visualizer skill and cubes/trio-color-wave as reference; named exports; logic outside React; no per-frame allocation; refs for changing values
- Enhanced look follows architecture.md section 8: enhancedGraphicsStore, lazy dynamic import, off by default
- three.js r186 pinned, addons only from three/addons
- Bundle budget .size-limit.json; enhanced code must be lazy so the entry chunk does not grow
- PR title is a Conventional Commit, feat(pin-wall): ... (minor bump)

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | an audio source is chosen on / | the user opens the Pin Wall card | /pin-wall renders exactly one canvas; a unit test with the real PerspectiveCamera shows the wall and backing plates cover every frustum corner and edge-midpoint ray at 16:9, 21:9, 4:3 and 9:16; an e2e smoke check finds no flat background-coloured 8x8 window at the canvas corners |
| AC2 | the pin wall page is open | the viewport changes between 16:9 and 9:16, including a burst of 20 resize events | the wall re-fits without a scene rebuild, re-layout runs at most once per animation frame, spring heights are remapped by normalized position where pins overlap, and no WebGL-context warning or console error is logged |
| AC3 | the fixed straight-on camera | the scene renders | the wall is four triangular wedges whose apexes coincide in 3D at the screen center (unit-tested), adjacent wedge edges meet along each diagonal, and at the default Depth a fully extended corner pin's tip is offset at least 6 px on screen from its base |
| AC4 | audio is playing | bass, beats and spectrum change | pins extend and spring with the same signal mapping and colours as the lab prototype, across all four quadrants |
| AC5 | the pin wall page | the user changes controls, including Depth, or drags and scrolls on the canvas | the scene updates live; across a Depth change the pin count and flat positions are identical and heights continuous (unit-tested); pointer and wheel input never move the camera; there is no camera lock or reset view |
| AC6 | enhanced graphics is turned on | the pin wall renders | luminance in a tip-glow region is higher than with enhanced off, a ripple frame differs from a no-beat frame, and toggling on and off logs no console or shader errors (e2e); environment-reflective metal, seam lights and full-tier shadows are checked manually; under reduced motion ripples and glow pulses are damped (integration test with matchMedia); turning it off restores the base look and frees the enhanced resources |
| AC7 | the production build | the lab registry and build output are inspected | the pin wall is no longer a lab prototype, e2e/lab.spec.ts is updated, and the enhanced code is in a lazy chunk with size and Lighthouse budgets passing |
| AC8 | the full CI suite | format, lint, typecheck, test:coverage, build, size, lighthouse and test:e2e run | all pass, including new visual baselines for the pin wall settings panel and landing card, and the landing card image exists in AVIF/WebP |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | Quadrant orientation and control | Recessed funnel; a single Depth control sets the center recess, and each wedge's tilt is derived so all four apexes meet at one point (side wedges tilt less on wide screens) | user | Critic F1: one shared angle cannot close the funnel at non-square aspect |
| D2 | Enhanced mode content | Bloom plus pin-tip glow, PBR metal and soft shadows, seam light and beat ripples; ideators may add more | user | User selected all options |
| D3 | Lab prototype after graduation | Remove it from the lab | user | No duplicate code |
| D4 | Camera | Fixed straight-on camera that fills the screen; no orbit, no camera lock or reset view (landing entry sets cameraControls false so the shared e2e camera test skips) | user | User chose to prevent orbiting entirely after the critic showed orbit reveals the wall edges |
| D5 | Where to work | A new git worktree, not the main checkout | user | Stated in the request |
| D6 | Enhanced toggle mechanism | Shared enhancedGraphicsStore with a lazy dynamic-imported look, as in architecture.md section 8 | repo-fact | Existing pattern used by cubes, bass-ink, spinning-vortex |
| D7 | Fill maths and camera | Fixed perspective camera with fov 50 at a fixed distance (cubes values as the start); extent ray-cast onto the wedge planes at the maximum Depth so the pin set does not change with Depth | repo-fact | cubes useCubesScene L35-36; critic pass 2 F1 and F4 |
| D8 | Route and name | Route /pin-wall, title Pin Wall; the Pin Wall string is deliberately removed from LAB_MARKERS in e2e/lab.spec.ts | planner assumption (confirm) | Matches the lab name |
| D9 | Pin density at full screen | Full tier: pitch set so a 16:9 view shows about 96 columns across (the lab density); the full cap is the count at 21:9 plus max-Depth overscan, written as a number in pinWallBudget; beyond the cap pitch scales by sqrt(count/cap). Low tier (also CI) uses a coarser pitch by an explicit scale factor | user | User accepted coarser low tier; numbers per critic pass 2 F4 |
| D10 | Framing confirmation | Confirmed as written in problem, goals, non-goals and ACs | user | Full-lane checkpoint |
| D11 | Tier source after leaving the lab | Use the app-level render budget the other visualizers use (lib/three render budget), not lab core; pin-wall imports nothing from visualizers-lab | repo-fact | Critic F3: the lab budget is DEV-only |
| D12 | Reduced motion | Under prefers-reduced-motion the base kick ring and key-light flash and the enhanced ripples and glow pulses are damped | planner assumption (confirm) | Critic F9 and pass 2 F10; bass-ink precedent |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | Promote the lab pin wall into app/features/visualizers/pin-wall using one InstancedMesh per quadrant via per-instance transforms in a single mesh, reuse pure field/signal modules, fit from fov like cubes, and add one lazy in-place enhanced look. | 5 | 3 | 4 | 3 | 5 | yes | 4 |
| O2 | robust | Graduate pin wall into visualizers/pin-wall with a pure, unit-tested quadrant layout module that owns fit maths and one shared InstancedMesh, plus a lazy enhanced look that attaches and disposes in place. | 5 | 4 | 3 | 4 | 5 | yes | 4.2 |
| O3 | experience | Ship /pin-wall with a fitted four-quadrant funnel wall, a full control panel with live updates and reset, and an enhanced mode that fades in/out smoothly with clear loading and fallback states. | 4 | 3 | 2 | 5 | 5 | yes | 3.6 |
| **O4** (chosen) | hybrid | O2's pure tested quadrant layout and single shared InstancedMesh with tilt-aware overscan, plus O3's rebuild-free resize and control updates, tier-gated shadows, and enhanced mode that keeps the base look visible while its chunk loads and reverts cleanly on load failure. Sources: O2, O3, O1. | 5 | 4 | 3 | 5 | 5 | yes | 4.35 |

## Decision

**O4**: O2's pure tested quadrant layout and single shared InstancedMesh with tilt-aware overscan, plus O3's rebuild-free resize and control updates, tier-gated shadows, and enhanced mode that keeps the base look visible while its chunk loads and reverts cleanly on load failure. Sources: O2, O3, O1.

O2's pure layout module and single mesh carry the risk; O3 adds the rebuild-free resize and loading behaviour that make AC2 and AC5 hold without flicker. O1 is cheaper but leaves the overscan and resize details to chance.

**Approach:**
- New worktree with its own npm ci; capture lab reference screenshots first; git mv the lab pin-wall pure modules into app/features/visualizers/pin-wall/, delete pinWallPrototype.ts and its registry entry and the lab.spec.ts marker in the same slice, replace LabBudget with the app render budget
- pinWallLayout.ts (pure): extent ray-cast at the maximum Depth so the pin set is fixed per aspect; one Depth gives per-wedge tilts so apexes coincide; an exclusion band near each diagonal sized from reach and the angle between normals, with extension attenuated toward the seam; backing plates meet on the shared diagonal
- Live-count field, springs and colours; Depth rewrites only base matrices and normals; resize re-lays out at most once per frame and remaps springs by normalized xy
- PinWall scene class with one InstancedMesh, backing wedge plates, fitted lights and the lab background; fixed straight-on camera like spinning-vortex, no orbit view
- Page, controls (Depth plus lab parameters), route /pin-wall, landing card with cameraControls false and a placeholder image, e2e smoke checks
- Lazy enhanced look: per-instance emissive tip attribute via onBeforeCompile, environment map, full-tier shadows, seam strips, pure ripple input, reduced-motion damping
- Card image, visual baselines, PR; worktree removed only after merge

## Design

Graduate the lab pin wall into app/features/visualizers/pin-wall/ as a standard visualizer with a fixed straight-on camera (no orbit). A pure layout module fits the wall to the perspective frustum by ray casting and splits it into four triangular wedges (top, right, bottom, left). One Depth value recesses the center; each wedge's tilt is derived from it so all four apexes coincide. All pins live in one InstancedMesh with precomputed base matrices; the per-frame update extends pins along their wedge normal using the lab's signal mapping and spring field on normalized flat-grid coordinates. Four backing plates, fitted lights and the lab background keep the lab look. An optional lazy enhanced look adds bloom with per-pin tip glow, an environment map, full-tier shadows, seam lights and beat ripples.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| pinWallLayout | fitWall and buildQuadrants, pure | app/features/visualizers/pin-wall/pinWallLayout.ts |
| pinWallField, pinWallSignals, pinWallColors, pinWallSection, pinWallBudget | Moved from the lab; live count and app render budget | app/features/visualizers/pin-wall/ |
| PinWall scene class | Owns mesh, backing plates, lights, background; update(dt, frame), setDepth(), relayout(aspect), dispose() | app/features/visualizers/pin-wall/pinWallScene.ts |
| usePinWallScene | Wires useThreeScene with a fixed camera (spinning-vortex precedent, no orbit view), refs, rAF-coalesced resize, enhanced store | app/features/visualizers/pin-wall/usePinWallScene.ts |
| pinWallPage, pinWallConfig | Page, control definitions and defaults | app/features/visualizers/pin-wall/ |
| pinWallEnhanced | Lazy enhanced look | app/features/visualizers/pin-wall/enhanced/ |
| Route, landing card, card image | Registration | app/routes.ts, app/routes/, app/features/landing/visualizations.ts, scripts/card-images/recipes.ts, public/visualization-images/ |

### Contracts (freeze before dependent work)

- **C1 fitWall** (pure function): fitWall(camera params, aspect, maxDepth): extent found by casting frustum corner and edge-midpoint rays onto each wedge plane at the maximum Depth, plus one pitch; independent of the current Depth
- **C2 buildQuadrants** (pure function): buildQuadrants({extent, pitch, cap, out}) fixes the pin set (flat normalized xy, wedge index) for an aspect; setDepth(depth, out) writes base matrices and normals only. Wedge tilt = atan(depth / half-extent of its axis) so apexes coincide. Pins in a diagonal band sized from reach times sin of the angle between neighbouring normals are skipped and extension is attenuated toward the seam; tips of the two nearest pins across each diagonal stay at least one pin diameter apart at full extension (unit-tested). Depth range fixed in S1, wide enough for Q1 tuning
- **C3 PinWallEnhanced** (class interface): createPinWallEnhanced(ctx) returns {update(dt, frame), resize(w, h), render(), dispose()}. Tip glow via a per-instance emissive attribute and onBeforeCompile; ripple(distance, t) is pure and added to heights before the spring step; reduced motion damps ripples and glow pulses; dispose restores the base material and frees composer, targets, PMREM and lights. S2 ships a no-op seam
- **C4 Pin wall controls and route** (UI and route): /pin-wall route; landing card pin-wall with cameraControls false; controls are Depth plus the lab parameters; no camera lock or reset view

### Data

No persistent data beyond the shared enhancedGraphicsStore and control values pattern.

### UX

Fixed straight-on full-screen view; Depth control live; enhanced toggle keeps the base look until the chunk loads.

### Accessibility

Controls via the shared ControlPanel; axe check in e2e; reduced motion damps enhanced ripples and glow pulses.

### Security and privacy

Client-side only; no new data or network.

### Observability

PerformanceStats overlay as in other visualizers; debug:viz harness works with --viz pin-wall.

### Rollout and rollback

Single PR feat(pin-wall) from the worktree branch; Cloudflare preview URL checked; revert the merge to roll back.

## Test strategy

- **Unit:** pinWallLayout: coverage of frustum rays with a real PerspectiveCamera at 16:9, 21:9, 4:3, 9:16; apexes coincide; plates meet on the diagonals; single ownership; seam tip separation at full extension; pin count and flat xy unchanged across Depth; corner tip offset at least 6 px at default Depth; 16:9 full-tier count in the expected range; cap and low-tier scale. Springs: live count, remap by normalized xy. Scene class with the renderer fake: update writes only extension, dispose frees all. Enhanced: ripple pure function, damping, dispose. Import check: nothing from visualizers-lab.
- **Integration:** usePinWallScene with renderWithProviders: mount, resize burst coalesced to one re-layout per frame, Depth change, pointer and wheel do not move the camera, reduced-motion matchMedia damping, unmount frees resources under StrictMode.
- **End-to-end:** Generic specs cover the card (camera test skips via cameraControls false). pin-wall spec: corner smoke check at 16:9 and 9:16; enhanced tip-glow luminance higher than off, ripple frame differs, no console or shader errors on toggle. lab.spec.ts marker removed. Visual baselines via the Update visual snapshots workflow.
- **Manual:** npm run dev: compare with the lab look before removal (screenshot the lab first), check edges at several window sizes and ultrawide, tilt range, enhanced mode, console for WebGL warnings; npm run debug:viz with --viz pin-wall on a local track.
- **Non-functional:** npm run size and npm run lighthouse after build; confirm enhanced code is in its own chunk; frame rate check on low tier.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | Seam gaps or crossing pins along the diagonals | medium | medium | Coincident apexes by construction, reach-sized diagonal band with attenuated extension, unit tests for tip separation, plate seams and single ownership |
| K2 | Background visible at edges | low | medium | Ray-cast fit against the perspective camera, fixed camera, e2e pixel probes at two aspects |
| K3 | Low tier looks coarser than the lab | high | low | Accepted by the user (D9); scale factor recorded in the budget |
| K4 | Bloom and shadows make software-WebGL e2e slow or flaky | medium | medium | Enhanced is off by default; enhanced e2e only toggles and checks errors; shadows only on full tier |
| K5 | Entry or total JS budget grows | low | medium | Run build and size at the end of S2 and S3 and record headroom; enhanced is a dynamic import |
| K6 | Lab look lost during the move | low | high | Capture reference screenshots of /lab?p=pin-wall before deleting; reuse the moved modules unchanged; compare in dev |
| K7 | Relief too subtle head-on at the default Depth | medium | medium | AC3 6 px tip-offset test sets the default; Q1 tunes it in dev |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Worktree, graduate modules, pure quadrant layout: Create the worktree with npm ci and capture lab reference screenshots; move the pure modules with their specs, delete the prototype, its registry entry and the lab.spec.ts marker; switch to the app render budget with live counts; add pinWallLayout (C1, C2) and budget numbers with exhaustive specs; all gates green |  | AC3, AC7 | C1, C2 | R1 | M | app/features/visualizers/pin-wall/pinWallLayout.ts, app/features/visualizers/pin-wall/pinWallLayout.test.ts, app/features/visualizers/pin-wall/pinWallField.ts, app/features/visualizers/pin-wall/pinWallBudget.ts, app/features/visualizers-lab/pin-wall/pinWallPrototype.ts, app/features/visualizers-lab/core/prototypes.ts, e2e/lab.spec.ts |
| S2 | Scene class and fixed-camera hook: PinWall scene class (mesh, backing plates, fitted lights, background, Depth, relayout with spring remap, base reduced-motion damping) and usePinWallScene with fixed camera, rAF-coalesced resize and an enhanced no-op seam, with unit and integration tests | S1 | AC3, AC4, AC5 | C1, C2 | R1 | M | app/features/visualizers/pin-wall/pinWallScene.ts, app/features/visualizers/pin-wall/usePinWallScene.ts |
| S3 | Page, controls, route, card and e2e: pinWallPage and pinWallConfig with Depth and lab controls, route /pin-wall, landing card with cameraControls false and a placeholder image, pin-wall e2e smoke checks, build and size baseline | S2 | AC1, AC2, AC5, AC7 | C4 | R1 | M | app/features/visualizers/pin-wall/pinWallPage.tsx, app/features/visualizers/pin-wall/pinWallConfig.ts, app/routes/pinWall.tsx, app/routes.ts, app/features/landing/visualizations.ts, e2e/pin-wall.spec.ts |
| S4 | Enhanced graphics look: Lazy pinWallEnhanced (C3) with tip-glow attribute, environment map, full-tier shadows, seam lights, pure ripples, reduced-motion damping, store hookup, enhanced e2e probes, size check | S3 | AC6, AC7 | C3 | R1 | L | app/features/visualizers/pin-wall/enhanced/pinWallEnhanced.ts, app/features/visualizers/pin-wall/enhanced/pinWallEnhanced.test.ts, app/features/visualizers/pin-wall/usePinWallScene.ts, e2e/pin-wall.spec.ts |
| S5 | Card image, baselines, PR: Final card recipe and AVIF/WebP image, all gates (size, lighthouse, e2e), feat(pin-wall) PR, visual baselines via the workflow; remove the worktree with npm run worktree:remove only after merge | S4 | AC8 | C4 | R1 | S | scripts/card-images/recipes.ts, public/visualization-images/pin-wall.png |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | Fine-tune the default Depth in dev within the range fixed in S1 | repo owner during S2 manual check | no |

## Critic pre-mortem

Passes: 2. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | high | Depth is said to update only base matrices and normals and to keep spring state (AC5, O4 approach, S2). But C1 sizes the wall extent by ray-casting frustum rays onto the tilted wedge planes, so the required extent depends on Depth. A deeper recess pushes the planes farther away, so the grid has to grow. Changing Depth then changes the pin set and count, so it needs a re-layout and a spring reset. That is the pop the AC5 continuity test is meant to prevent. The unit test can pass on the heights array while the on-screen result still pops, because pin indices map to different positions. | Changed: extent sized at maximum Depth so the pin set is fixed per aspect; Depth only rewrites matrices; AC5 asserts identical count and flat xy |
| F2 | high | K1 and C2 only skip pins within half a pitch of a diagonal. Pins extend along their own wedge normal, and in the inward funnel the normals of the two wedges at a seam converge. In the lab, PIN_LENGTH is 1.6 and REACH is 1.2 against a pitch of 0.1 (pinWallPrototype.ts L10-13, L27), so reach is about 12 pitches. The tips of neighbouring pins from the two wedges converge by roughly 2*ext*sin(angle between normals). That is several pitches at the 6 px or greater tilt that AC3 forces. Fully extended pins near each diagonal interpenetrate, and the long pin bodies behind the plane cross as well. The half-pitch skip band does not stop that, and no test covers it. Only pin-centre ownership is tested. | Changed: reach-sized diagonal band plus attenuation, tip-separation unit test, plates meet on the diagonal (C2, K1) |
| F3 | high | The AC1 and AC2 pixel probe asserts that corners and edge midpoints are not the scene background. The plan keeps the lab colours: background 0x06080b, backing plate 0x07090c, and dark metal pins under a low ambient light (pinWallPrototype.ts L30, L56, L66). A corner pixel can land in a gap between pins and show the near-identical backing colour. A pixel on a dim pin can also be near-black. The probe therefore gives false fails, and if a tolerance is added to fix those, it gives false passes when the fit is wrong. Edge coverage is the main K2 mitigation, so this matters. | Changed: coverage gated by a unit test with the real camera at four aspects; e2e is a smoke check for flat background windows (AC1) |
| F4 | high | D9 and goal 1 say the full tier keeps the lab pitch and size. The lab pitch is WALL_WIDTH/cols in world units (0.1), which has no meaning on screen until a camera distance and fov are fixed. D7 fits from fov, distance and aspect but gives no values. The pin count is therefore free: the apparent pin size and the 'cap raised to cover 21:9 plus overscan' are both unspecified, and the same applies to what the cap does beyond that. The pattern functions use normalized units (y spans -1..1, ring radius, 7*r cosine rings in pinWallField.ts), so the look also changes with pin density. 'Keeps the lab look' (goal 1, AC4, K6) cannot be falsified. The coverage gate also never tests it. | Changed: D7 fixes camera from cubes values, D9 fixes pitch at about 96 columns across 16:9, numeric cap, beyond-cap scaling, count unit test |
| F5 | high | S1 moves pinWallField, Signals, Budget and Colors into visualizers/pin-wall, changes the budget type away from LabBudget, and adds live-count parameters to stepSprings, fillHeightField and fillPinColors. But the lab registry entry and pinWallPrototype.ts stay until S2. The prototype imports './pinWallBudget', './pinWallField' and so on from the old folder (pinWallPrototype.ts L4-7). It passes LabBudget and a full-length array. After S1 it either does not compile or needs edits that are in no S1 draft_paths (the prototype and prototypes.ts are only listed in S2). S1 therefore cannot be a green, verifiable slice, and typecheck and the lab specs fail between S1 and S2. | Changed: S1 deletes the prototype, registry entry and lab marker after taking reference screenshots |
| F6 | medium | The design components list usePinWallScene as wiring 'useThreeScene, createOrbitView', but D4, AC5 and C4 say there is no orbit, no camera lock and no reset view. The spinning-vortex precedent (useSpinningVortexScene.ts L65) does without an orbit view. An orbit view left in the hook would let a drag reveal the wall edges and break AC1. It would also require the camera-lock controls that cameraControls false removes. The plan contradicts itself on what S2 builds. | Changed: no orbit view, spinning-vortex fixed-camera precedent, test that input never moves the camera |
| F7 | medium | Resize deliberately resets springs and re-lays out (O4 approach, C2). Fullscreen toggles, mobile browser chrome and window-edge drags all fire many resizes, so the wall repeatedly drops to flat and re-springs. AC2 only checks that 'the wall re-fits without a scene rebuild' and has no pop or rate criterion. The D9 low tier with its changing cap can also change the count on each aspect change. Re-layout during a continuous drag also has no debounce stated (O2 had an rAF debounce, O4 dropped it). | Changed: re-layout coalesced per frame, springs remapped by normalized xy, AC2 resize-burst clause |
| F8 | medium | AC6 e2e luminance probe: 'differs from enhanced off' passes on any change, including a broken bloom, a lost environment map or a black frame. It does not show that tip glow, seam lights or ripples are visible. Under software WebGL (K4) the enhanced material patch via onBeforeCompile can silently fail to compile on a three.js update, and a shader compile error would show as a console error only. The enhanced e2e uses the low tier, where shadows are off. Reduced-motion damping is covered in unit tests only (D12 planner-assumption), so its integration with the real hook is untested. | Changed: directional AC6 checks (tip-glow luminance up, ripple frame differs), shader and console error check, reduced-motion integration test |
| F9 | medium | S2 holds scene class, hook, page, controls, route, card, lab removal, lab.spec edit, enhanced seam, e2e probes and the size baseline, and the size is L with six ACs. S3 then edits the same files (pinWallScene.ts, usePinWallScene.ts) and the same e2e spec. S4 lists e2e/visualizers.ts, which derives its entries from VISUALIZATIONS (e2e/visualizers.ts L15-18), so it probably needs no edit, and S4 also removes the worktree before the visual-snapshot workflow has committed baselines to the PR branch. If baselines need a fix, the worktree is gone. Q1 depth tuning is non-blocking, but the default Depth is baked into S1 tests (AC3 6 px). | Changed: split into five slices, worktree removed after merge, e2e/visualizers.ts dropped, Depth range wide for Q1 |
| F10 | low | D12 (reduced motion damps only enhanced ripples and glow pulses) and D8 (route and name) are planner assumptions. The base look already has beat-driven bass-wave and flash behaviour (kick ring, snare scan, key light intensity in frame.keyIntensity). Reduced motion is not addressed in the base mode, even though the bass-ink spec in recent commits covers it. The 'Pin Wall' marker leaves LAB_MARKERS in lab.spec.ts but the title will now be in the build, so the marker edit has to be made at the same time (it is, in S2), and 'Pin Wall' must not remain in the lab test's expected strings elsewhere. | Changed: D12 damps the base kick ring and key flash too; D8 records the LAB_MARKERS removal |

## Hand-off

A wf-build draft DAG with 5 task(s) and 4 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `ecda96c3e8813543`).
