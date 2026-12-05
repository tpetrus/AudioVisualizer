# Dancing character boiler room backdrop
> wf-plan plan `dancer-boiler-room` revision 1 | status **final** | lane full | risk R2 | base 2d33a343b3e0 | updated 2026-12-04T21:09:15.934Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Request

> I want to add a beautiful, visual interest to the background of the dancing-character workflow. Right now, the background is black with some stars. I want it to mimic the boiler room aesthetic, where it is industral and has rgb line sticks all over the walls and ceiling. This can be either custom made, or use existing assets online, but i suspect it will have to be built by hand

## Problem

The dancing-character visualizer's surroundings are a flat near-black background with fog (standard mode) or a night-sky dome with stars (enhanced mode). Beyond the LED floor there is nothing to look at, so the scene feels empty. The user wants the backdrop to evoke a Boiler Room set: a dark industrial room whose walls and ceiling are covered in RGB LED tube sticks that move with the music.

**Users:** Viewers of the dancing-character visualizer, on ordinary laptops (standard graphics) and stronger machines (enhanced graphics); The repo owner, who maintains the scene code and the landing card image

**Evidence:**
- context-brief.md: ClubSet in dancingCharacterClub.ts L166-219 sets scene.background to CLUB_BACKGROUND #07080f and fog; no room geometry beyond the floor, frame, cones and spill lights
- context-brief.md: EnhancedLook draws a sky dome from the qwantani_night_puresky JPG (dancingCharacterEnhanced.ts L117-143, L339-343), the likely source of the stars

## Goals

- Replace the black/starfield surroundings with a stylised industrial room (walls, ceiling, industrial props such as beams or pipes) built procedurally in three.js, in both graphics modes
- Cover the walls and ceiling with RGB LED tube sticks that react to the beat and bass the dancer already uses, sharing the floor's colour scheme
- Make the enhanced mode richer (glow or bloom, finer detail) while standard mode stays cheap enough for ordinary hardware and software-WebGL e2e
- Keep every existing guarantee: flash cap and reduced motion, no per-frame allocation, full disposal, bundle budget

## Non-goals

- No toggle back to the stars or sky: the room replaces them completely
- No Boiler Room logos, branding, DJ booth, crowd or other detailed set dressing
- No downloaded 3D models or textures unless one is clearly better and properly licensed (CC0); the default is hand-built geometry
- No change to the dancer, dances, bass gate or rhythm tracker
- No new user-facing setting beyond what the existing controls already cover

## Success metrics

- In npm run dev, from every camera angle the dancer is framed by visible lit walls and ceiling, with no black void or stars
- The tubes visibly pulse or chase on beats of a kick track and stay calm on a quiet passage
- npm run size stays within .size-limit.json without loosening it, or the PR states an intended increase
- No new e2e failures, page errors or WebGL-context warnings; frame rate in standard mode not noticeably lower than today on the dev machine

## Constraints

- three.js r186 pinned; addons only from three/addons; no new npm dependency
- Logic in classes and pure functions; per-frame values via refs; no per-frame allocation; every GPU object disposed by its owner (AGENTS.md rules 2-5)
- Flashes stay under CLUB_MAX_FLASHES_PER_SECOND = 3 and respect reduced motion (dancingCharacterConfig.ts L219, dancingCharacterScene.ts L173)
- Bundle budget: total JS gzip 400 kB, entry 133 kB (.size-limit.json)
- 95% unit coverage over app/**; e2e on software WebGL is CPU-bound
- Any added asset needs a CREDITS.md entry

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | the dancing-character visualizer in standard graphics | the scene renders and the camera orbits through its full configured range | a dark industrial room encloses the floor. A unit test derived from the camera config asserts that the room's half-extents exceed the maximum orbit distance, that the farthest wall lies inside both the room fog's far distance (ROOM_FOG_NEAR and ROOM_FOG_FAR, or fog false on the tubes) and camera.far, that the nearest wall stays beyond camera.near at the closest orbit, and that the camera's elevation range stays between floor and ceiling. So no view shows a flat void or a star field |
| AC2 | the dancing-character visualizer in enhanced graphics | the scene renders | the same room replaces the starry sky dome, with added glow on the tubes, and the floor reflection and shadows still work |
| AC3 | a synthetic 120 bpm kick with bass above CLUB_FLASH_BASS_THRESHOLD, a beat with no bass, and silence | ClubSet.update steps the room | on silence every tube's level settles inside the idle band ROOM_IDLE_MIN..ROOM_IDLE_MAX (about 0.05..0.2) and never drops to 0. On the kick, the total level (base plus flash) of the wall and ceiling tubes peaks at least 2 times its trough within each beat, because beat-locked pulses come from the limiter flash. On a beat with no bass, the sweeps and chases keep moving but the room does not pulse. With reduced motion, the kick ratio is at least ROOM_REDUCED_MOTION_MIN_RATIO (about 1.3). Colours come from the floor's palette (rainbow or chosen colours) with the room's own patterns |
| AC4 | continuous loud bass, a 180 bpm beat-phase signal, or reduced motion | ClubSet.update steps the floor and the room together | the combined luminance is the instance-count-weighted mean of the Rec.709 luma of every floor tile and room tube instance colour, the floor ripple included. A large jump is a rise of more than FLASH_JUMP_THRESHOLD (a fraction of full scale, about 0.1) within 1 frame. A unit test finds at most 3 large jumps in any 1 s window. Outside the limiter's flash, the room's mean luminance moves at most ROOM_MAX_LUMA_STEP per frame. Reduced motion lowers the flash strength and makes chases slow fades. In enhanced mode, bloom threshold and strength are tuned so the glow does not visibly widen the flashing area (manual check) |
| AC5 | the visualizer is opened and left repeatedly | the round-trip e2e runs | the room's geometries, materials and any render targets are disposed, the WebGL context is released and there are no console errors or context warnings |
| AC6 | the change is built | npm run size, npm run test:coverage and npm run test:e2e run | all pass without loosening a budget. A unit test proves BoilerRoom.update allocates nothing: buffer identity stays the same across calls and spied constructors are not called. Tube counts and draw calls stay within the config ceilings: ROOM_TUBES_STANDARD of at most 160, ROOM_TUBES_ENHANCED of at most 400, at most 6 added draw calls in standard mode and at most 10 in enhanced mode. The Reflector excludes the tube layer via layers. The e2e trackRenderedFrames draw count and longestGapMs stay within 25% of the baseline recorded before S2 |
| AC7 | the landing page | the dancing-character card image is recaptured with npm run cards:capture and npm run images | the card shows the new room |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | Should the LED sticks react to the music? | Yes, beat-reactive using the rhythm and bass signals the dancer already consumes | user | Most alive; ties the room to the track |
| D2 | Replace the stars always or make it a setting? | Replace completely; no toggle | user | User answered 'replace completely' |
| D3 | How does the room relate to enhanced graphics? | Room in both modes; enhanced adds glow/bloom and finer detail | user | Works on all machines, enhanced still earns its cost |
| D4 | How faithful to Boiler Room? | Stylised evocation: concrete walls, beams or pipes, dense RGB tube grid on walls and ceiling, haze; no branding | user | Recommended balance of look and cost |
| D5 | Where does the room code live? | Inside the dancing-character feature, owned by or alongside ClubSet, driven from DancingCharacterScene.update | repo-fact | ClubSet already owns background, fog and the reactive floor (dancingCharacterClub.ts L166-219, dancingCharacterScene.ts L437) |
| D6 | Downloaded assets or hand-built? | Hand-built procedural geometry by default | planner assumption (confirm) | Tubes and boxes are trivial procedurally, keep the bundle small and avoid licence work; the user expected hand-built |
| D7 | Do visual baselines need regenerating? | No. The settings-panel baseline hides the canvas, so only the landing card image changes | repo-fact | Verified by the lead: e2e/visual.spec.ts L24 and L80 pass stylePath HIDE_CANVAS to every settings-panel shot |
| D8 | Is the framing (problem, goals, non-goals, ACs) right? | Yes, proceed | user | Full-lane checkpoint confirmed |
| D9 | Tube colours: mirror the floor or own patterns? | Same palette as the floor (rainbow or chosen colours) with the tubes' own chase and sweep patterns | user | Unified palette, more depth |
| D10 | Risk class after the critic's photosensitivity finding? | R2: the room enlarges the flashing area, a material behaviour change on a safety guarantee | planner assumption (confirm) | Critic F1. Bounded and reversible, but the photosensitivity cap is a sensitive boundary |
| D11 | How do tubes stay under the flash cap? | Split each tube's level into a slow base (idle breathe, sweep, chase, bass swell), clamped so the room's mean luminance moves at most ROOM_MAX_LUMA_STEP per frame, plus a flash term that only the ClubSet limiter output can drive | planner assumption (confirm) | Critic F1: the raw beat and bass must not bypass the limiter |
| D12 | How does bloom keep the enhanced look's tone mapping and antialiasing? | The RenderPass draws into a HalfFloat target with MSAA samples 4. OutputPass applies AgX and the sRGB output once. The self-lit materials that were toneMapped false (tiles, seams, tubes, reflector glass) are re-tuned so their saturation survives, checked by a before and after screenshot of floor saturation and tube edges. If they cannot match, ship the additive halo instead | planner assumption (confirm) | Critic F2. Three r186 applies renderer tone mapping only when drawing to the screen |
| D13 | How do flash strength and reduced motion reach the room? | ClubSet passes one pre-scaled flash (limiter level times flashStrength, as the floor gets it). A new ClubSet.setReducedMotion is called next to setFlashStrength at dancingCharacterScene.ts L173 | planner assumption (confirm) | Critic F12: avoids applying the strength twice; the flag has no other source today |
| D14 | How does the async enhanced look plug into rendering? | The dancer hook returns a SceneHandle whose render and resize always exist and delegate to the look when it is live, otherwise renderer.render and the standard resize. Renderer tone mapping is applied only while the composer is not live, so AgX is never applied twice | planner assumption (confirm) | Critic F14: useThreeScene reads handle.render each frame (useThreeScene.ts L101-110), and the look loads later by dynamic import |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | Add a RoomShell class beside ClubSet that builds walls, ceiling, beams and two InstancedMeshes of emissive LED tubes, driven by the same club.update call; enhanced mode drops the sky dome and adds glow via a cheap additive halo layer instead of a composer. | 5 | 4 | 4 | 3 | 5 | yes | 4.25 |
| O2 | robust | A separate BoilerRoom class beside ClubSet builds the room from a few InstancedMeshes, with pure pattern and shared-limiter functions driving the tubes, plus an opt-in bloom pass in enhanced mode and full disposal. | 3 | 3 | 2 | 4 | 4 | yes | 3.05 |
| O3 | experience | A procedural BoilerRoom owned by ClubSet: instanced LED tubes on walls and ceiling with a calm idle breathe, beat-phase chases and a bass swell, a shared flash budget with the floor, and enhanced-only bloom plus finer detail. | 4 | 3 | 3 | 5 | 4 | yes | 3.7 |
| **O4** (chosen) | hybrid | Hybrid of O3 (experience), O2 (robust) and O1 (minimal). A procedural BoilerRoom (walls, ceiling, beams, pipes, instanced LED tubes) is owned by ClubSet. Pure layout and pattern functions drive the tubes: an idle breathe, beat-phase chases and sweeps, and a bass swell. ClubSet passes one limiter-derived flash scale to both floor and room, so the limiter is not refactored. In enhanced mode the sky dome is removed and an EffectComposer bloom is added, following the bass-ink pattern. The O1 additive halo is the fallback if bloom fails on cost or clashes with the Reflector. | 4 | 3 | 3 | 5 | 4 | yes | 3.7 |

## Decision

**O4**: Hybrid of O3 (experience), O2 (robust) and O1 (minimal). A procedural BoilerRoom (walls, ceiling, beams, pipes, instanced LED tubes) is owned by ClubSet. Pure layout and pattern functions drive the tubes: an idle breathe, beat-phase chases and sweeps, and a bass swell. ClubSet passes one limiter-derived flash scale to both floor and room, so the limiter is not refactored. In enhanced mode the sky dome is removed and an EffectComposer bloom is added, following the bass-ink pattern. The O1 additive halo is the fallback if bloom fails on cost or clashes with the Reflector.

O1 scores highest on fit and effort, but its faked halo glow falls short of D3 (enhanced mode visibly richer, with bloom), and it has no idle state for silence. O4 keeps O1's no-refactor shared flash scale and keeps O1's halo as the fallback. It takes O3's idle breathe and per-surface patterns, and O2's pure pattern module for testability. This costs about one size step more effort, which the visual goal justifies.

**Approach:**
- Add dancingCharacterRoomPatterns.ts with pure functions: layoutTubes (wall and ceiling tube transforms into preallocated arrays) and tubeLevel(index, group, beatPhase, bass, time, reducedMotion) for idle breathe, wall sweep, ceiling chase and bass swell. The palette is sampled from the floor's colour function (rainbow or chosen colours). No three.js dependency; unit-tested.
- Add a BoilerRoom class in dancingCharacterRoom.ts. A BackSide box gives dark concrete walls and ceiling, sized to enclose the full camera orbit. Beams and pipes are an InstancedMesh with MeshStandardMaterial, so the spill lights tint them. Tubes are one unlit InstancedMesh with instanceColor. update() writes colours in place with no allocation; dispose() frees everything.
- ClubSet constructs and owns BoilerRoom and calls room.update from ClubSet.update with the same limiter output and flashStrength it applies to the floor. Room and floor share one 3 per second budget, and reduced motion scales both. Background and fog become the room's haze tone, tuned so the far walls stay visible.
- EnhancedLook drops the sky dome, the sky JPG load and the sky asset with its CREDITS entry. It calls room.setDetail('enhanced') for denser, thinner tubes and haze, and it owns an EffectComposer (RenderPass, UnrealBloomPass, OutputPass, following bassInkPost.ts L184-202 and bassInkEnhanced.ts L185-213) that the dancer hook renders through while enhanced mode is on. Composer and render targets are disposed with the look. Check the Reflector and shadows under bloom; if they clash or e2e slows too much, fall back to the additive halo layer from O1.
- Recapture the dancer card (npm run cards:capture -- --viz dancing-character --install, then npm run images) and confirm npm run size against the budget.

## Design

A new BoilerRoom inside the dancing-character feature replaces the flat background (standard mode) and the sky dome with stars (enhanced mode). ClubSet owns the room and drives it from the existing ClubSet.update(beatPhase, bass, danceWeight, dt), so it needs no new rhythm wiring. The room is a dark concrete box sized to enclose the camera's full orbit, with instanced beams and pipes and a dense grid of instanced RGB LED tubes on the walls and ceiling. Pure functions compute each tube's level from beat phase, bass and time: a dim idle breathe, sweeps on the walls, chases on the ceiling and a bass swell. The palette is the floor's (D9). Room flashes are multiplied by the same limiter output as the floor, so room and floor share one 3 per second cap and reduced motion scales both. In enhanced mode EnhancedLook removes the sky, raises the room's detail and renders through a bloom composer. If the bloom proves too costly or clashes with the Reflector, an additive halo layer replaces it.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| roomPatterns | Pure tube layout, per-tube level and palette sampling | app/features/visualizers/dancing-character/dancingCharacterRoomPatterns.ts |
| BoilerRoom | Room geometry, tube instances, per-frame colour writes, setDetail, dispose | app/features/visualizers/dancing-character/dancingCharacterRoom.ts |
| ClubSet (edit) | Owns and updates BoilerRoom with the shared flash scale and palette; haze background and fog | app/features/visualizers/dancing-character/dancingCharacterClub.ts |
| Room config | Room size, tube counts per detail level, idle level, gains, colours | app/features/visualizers/dancing-character/dancingCharacterConfig.ts |
| EnhancedLook (edit) | Sky removed; bloom composer owned and disposed; enhanced room detail | app/features/visualizers/dancing-character/enhanced/dancingCharacterEnhanced.ts |
| Scene hook (edit) | Renders through the look's render path when enhanced mode provides one | app/features/visualizers/dancing-character/useDancingCharacterScene.ts |

### Contracts (freeze before dependent work)

- **C1 tubeLevel and layoutTubes** (pure function): layoutTubes(detail, out): fills preallocated position, rotation and length arrays for wall and ceiling tubes within the ROOM_TUBES_STANDARD or ROOM_TUBES_ENHANCED ceiling and returns the count. tubeBase(index, group, beatPhase, bass, time, reducedMotion): number in ROOM_IDLE_MIN..1, the slow pattern (idle breathe, wall sweep, ceiling chase, gentle bass swell); with reducedMotion it gives slow fades only. tubeLevel(base, flash): number in 0..1, where flash is already scaled by flashStrength. Only flash may move the mean by more than ROOM_MAX_LUMA_STEP per frame.
- **C2 BoilerRoom** (class API): new BoilerRoom(scene); update(beatPhase, bass, dt, flash, reducedMotion, palette): void, with no allocation per call. It slew-limits the mean of the base levels to ROOM_MAX_LUMA_STEP per frame. setDetail('standard' | 'enhanced') rebuilds the tube layout, delivered in S2. setGlow('none' | 'halo') adds or removes an additive halo InstancedMesh that shares the tubes' instance colours (the fallback glow). Tubes and halo sit on ROOM_TUBE_LAYER so the Reflector can skip them. dispose() removes every object it added and frees its geometries and materials.
- **C3 Shared flash budget** (behaviour): ClubSet.update computes flash = limiter level times flashStrength once per frame and passes that same value to the floor and to BoilerRoom.update. ClubSet.setReducedMotion(boolean), called next to setFlashStrength at dancingCharacterScene.ts L173, is forwarded to the room. The large jumps of floor and room together, as defined in AC4, stay within CLUB_MAX_FLASHES_PER_SECOND.
- **C4 Enhanced render path** (class API): EnhancedLook gains render(): void and setSize(width, height, pixelRatio). The dancer hook's SceneHandle has stable render and resize closures that delegate to the look while its composer is live, otherwise to renderer.render and the standard resize (D14). The composer follows bassInkEnhanced: a constructor try/rollback that frees passes on a throw, bloom skipped when the drawing is tiny, a render-scale step-down driven by the existing FrameRateMonitor, resize handling, and dispose() freeing the composer and its targets. The colour pipeline follows D12; renderer tone mapping applies only while the composer is not live. If the go/no-go chooses the halo, EnhancedLook calls room.setGlow('halo'), adds no composer, and C4's render path is not built.
- **C5 Sky removal** (behaviour): Enhanced mode no longer creates the sky dome or loads the qwantani sky texture. The asset, its CREDITS entry and the ENHANCED_SKY_* config are deleted. The e2e asset filter (e2e/enhanced-graphics.spec.ts L74) drops qwantani. docs/plans/dancer-enhanced-graphics/contracts.md C2 is revised. PMREM environment lighting stays. Enhanced mode calls room.setDetail('enhanced').

### Data

No persisted data. The sky JPG asset and its CREDITS.md entry are removed. All room assets are procedural.

### UX

The room is visible from every orbit angle, dark enough that the dancer stays the focus. Tubes breathe dimly on silence, sweep and chase on beats and swell on bass. They use the floor palette but their own patterns. Enhanced mode adds glow and denser tubes. No new settings.

### Accessibility

Photosensitivity: the 3 per second flash cap is shared with the floor, and reduced motion lowers flash strength and swaps chases for slow fades.

### Security and privacy

None: client-side rendering only, with no new network requests (the sky JPG fetch is removed).

### Observability

PerformanceStats shows the frame rate. Check it in dev in both modes. Optionally run debug:viz on a kick track to watch the reaction.

### Rollout and rollback

Ships to production on merge to main through Cloudflare Workers Builds; check the PR preview URL first. Roll back with a Cloudflare rollback or a revert PR. Title: feat(dancing-character): boiler room backdrop (minor bump).

## Test strategy

- **Unit:** dancingCharacterRoomPatterns.test.ts covers layout counts against the ceilings, the idle band on silence, the base slew limit, and reduced-motion slow fades. dancingCharacterRoom.test.ts covers the AC1 geometry checks (orbit, fog far, camera near and far, elevation), buffer identity and no constructor calls in update, setDetail, setGlow halo on and off, layers, and dispose. dancingCharacterClub.test.ts covers the AC3 cases (kick ratio at least 2, a no-bass beat with no pulse, the reduced-motion ratio), the AC4 jump count with the defined luma formula under continuous bass and 180 bpm, a single pre-scaled flash, and setReducedMotion forwarding. dancingCharacterEnhanced.test.ts covers the sky being gone, the composer built, resized, rolled back on a throw, skipped when tiny and disposed, and the halo path calling setGlow. Coverage stays at or above 95%.
- **Integration:** useDancingCharacterScene.test.ts covers the handle's render and resize delegation across the loading, ready, rolled-back and fell-back-to-standard transitions, tone mapping applied once, and the FrameRateMonitor step-down reaching the look.
- **End-to-end:** npm run test:e2e, with these updates. Before S2, record a trackRenderedFrames baseline (draws per frame, longestGapMs) for the dancer in standard and enhanced modes and assert against it in S2 and S4. e2e/enhanced-graphics.spec.ts L74 no longer expects qwantani. Check that expectCanvasRendering (e2e/fixtures.ts L209) still passes with the darker scene. Round trips release the context with no console errors or warnings. The settings-panel baselines hide the canvas (D7).
- **Manual:** Before S2, record today's frame time in both modes in npm run dev. After S2, S3 and S4, orbit through the full range in both modes on a kick track, a quiet track and silence. Check that the dancer stays readable against the wall behind them, toggle reduced motion, and check that the bloom does not widen the flashing area. The exit criterion of S4 is the user's look-and-feel approval in npm run dev, before S5's capture.
- **Non-functional:** npm run size within .size-limit.json; npm run build; Lighthouse is unaffected (it only covers /).

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | Bloom clashes with the Reflector, the shadows or the tone mapping of self-lit materials, or costs too much frame time | medium | medium | S3 opens with a measured go/no-go (Q1). Bloom must keep enhanced frame time within 20% of the baseline, not trip the FrameRateMonitor fallback during 60 s of play, and pass the D12 saturation and aliasing check. Otherwise ship the additive halo. |
| K2 | Many tube instances plus bloom slow software-WebGL e2e into timeouts | medium | medium | Tube and draw-call ceilings (AC6). Measure the e2e baseline before S2. Bloom only in enhanced mode. |
| K3 | Bright walls dilute the dancer's contrast or make the room look busy | medium | medium | Dark concrete tone, capped tube brightness, fog tuned in the browser, and the user's look approval at the end of S3 |
| K4 | Room flashes bypass the limiter and break the photosensitivity cap | low | high | D11 and C1-C3: a base slew limit plus a flash term from the shared limiter only, with a unit test counting combined large jumps under continuous bass and a 180 bpm beat |
| K5 | The bloom widens the bright area beyond what the instance-colour flash metric sees | medium | medium | Bloom threshold and strength are tuned so glow stays local to the tubes. The AC4 manual check runs in enhanced mode on continuous bass. |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Pure tube layout and patterns: Freeze the C1-C5 signatures, then implement layoutTubes, tubeBase and tubeLevel with the room config constants (ceilings, idle band, ROOM_MAX_LUMA_STEP, FLASH_JUMP_THRESHOLD, room fog, layer). Unit-tested for layout, the idle band, the base slew limit and reduced motion. The combined AC4 count is tested in S2 |  | AC3, AC6 | C1 | R2 | S | app/features/visualizers/dancing-character/dancingCharacterRoomPatterns.ts, app/features/visualizers/dancing-character/dancingCharacterRoomPatterns.test.ts, app/features/visualizers/dancing-character/dancingCharacterConfig.ts |
| S2 | BoilerRoom in standard mode, owned by ClubSet: First record the frame-time and trackRenderedFrames baselines and check expectCanvasRendering. The room shell, beams, pipes and reactive tubes replace the black background in standard mode. They share the floor's pre-scaled flash, take reduced motion through setReducedMotion, and use the floor's palette. setDetail, setGlow and layers land here, and everything is disposed | S1 | AC1, AC3, AC4, AC5, AC6 | C2, C3 | R2 | M | app/features/visualizers/dancing-character/dancingCharacterRoom.ts, app/features/visualizers/dancing-character/dancingCharacterRoom.test.ts, app/features/visualizers/dancing-character/dancingCharacterClub.ts, app/features/visualizers/dancing-character/dancingCharacterClub.test.ts |
| S3 | Enhanced mode: remove the sky, use room detail: Remove the sky dome, the sky asset, its CREDITS entry and the ENHANCED_SKY_* config. Drop qwantani from the e2e filter, revise docs/plans/dancer-enhanced-graphics/contracts.md and call room.setDetail('enhanced'). This is reviewable and revertable on its own, with no bloom yet | S2 | AC1, AC5 | C5 | R2 | S | app/features/visualizers/dancing-character/enhanced/dancingCharacterEnhanced.ts, app/features/visualizers/dancing-character/enhanced/dancingCharacterEnhancedConfig.ts, app/features/visualizers/dancing-character/enhanced/dancingCharacterEnhanced.test.ts, app/features/visualizers/dancing-character/assets/CREDITS.md, e2e/enhanced-graphics.spec.ts, docs/plans/dancer-enhanced-graphics/contracts.md |
| S4 | Enhanced glow: bloom or halo: Start with the go/no-go (Q1, K1). If it passes, the bloom composer goes in through the handle delegation (C4, D12, D14), with the Reflector skipping the tube layer. If it fails, call room.setGlow('halo') and record the outcome in the plan before writing code. Exit: the user approves the look in npm run dev in both modes | S3 | AC2, AC4, AC5, AC6 | C4, C2 | R2 | M | app/features/visualizers/dancing-character/enhanced/dancingCharacterEnhanced.ts, app/features/visualizers/dancing-character/enhanced/dancingCharacterEnhanced.test.ts, app/features/visualizers/dancing-character/useDancingCharacterScene.ts, app/features/visualizers/dancing-character/useDancingCharacterScene.test.ts |
| S5 | Recapture the landing card: Confirm which graphics mode the card recipe captures (scripts/card-images/recipes.ts), then recapture so the dancer's landing card shows the new room, and confirm the size budget | S4 | AC7, AC6 |  | R2 | S | public/visualization-images/, scripts/card-images/recipes.ts |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | Bloom go/no-go at the start of S4: does it keep enhanced frame time within 20% of the baseline, avoid the FrameRateMonitor fallback for 60 s, stay within the AC6 draw and gap limits and pass the D12 saturation check? If not, the halo (C2 setGlow) ships and the plan records it before code. | implementer, confirmed by the user in npm run dev | no |

## Critic pre-mortem

Passes: 2. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F11 | high | AC3 and D11/C2 pull against each other. AC3 requires the wall and ceiling tubes' MEAN level to show a peak-to-trough ratio of at least 2 within each beat, but D11/C2 slew-limit the mean of the base levels to ROOM_MAX_LUMA_STEP per frame, and sweeps and chases are mean-neutral by construction (a travelling bar keeps the average flat). So the only term that can lift the mean by 2x within a beat is the flash term. That term comes from stepFlashLimiter (dancingCharacterClub.ts L70-79), which fires only when bass >= CLUB_FLASH_BASS_THRESHOLD (0.5) and at least CLUB_MIN_FLASH_INTERVAL_SECONDS (about 0.353 s) after the last flash. At 180 bpm (0.333 s per beat), some beats get no flash. Under reduced motion the strength is lowered, so the ratio probably cannot hold. The AC3 unit test is therefore either unachievable as written or passes only because of the flash term, and the plan does not say which. It also leaves unsaid that on a beat without bass the room does not pulse at all (chase only). | Fixed: AC3 now measures total level on a 120 bpm kick with bass above the gate, states that pulses come from the limiter flash, and adds a no-bass beat case (chase only, no pulse) and a reduced-motion ratio. |
| F12 | medium | C1/C2/C3 pass both `flash` and `flashStrength` to the room, but ClubSet already computes flash = limiter.level * flashStrength (dancingCharacterClub.ts L448). C1's tubeLevel(base, flash, flashStrength) 'adds the limiter's flash times flashStrength', so the strength is applied twice. That squares the reduced-motion scaling, or leaves it ambiguous which value the unit test treats as truth. ClubSet also has no reduced-motion boolean today, only setFlashStrength (L441); scene.ts L173 turns the flag into a strength and drops it. C2 needs a boolean (tubeBase takes reducedMotion), and the plan does not say how ClubSet gets it (constructor option, setter, or derived from flashStrength). | Fixed: one pre-scaled flash passes to floor and room (C1, C2, C3); D13 adds ClubSet.setReducedMotion, called next to setFlashStrength. |
| F13 | medium | AC4's 'large luminance jump' has no definition: no threshold constant, no formula for combined floor-plus-room luminance (area weighting, instance colours versus rendered pixels), and no window. The test is therefore tunable until it passes. The floor's ripple (rippleAt, dancingCharacterClub.ts L462) follows beatPhase directly and is not limiter-gated, so at 180 bpm it adds beat-rate swings that the counted metric may or may not include. The metric also reads pre-render instance colours, so it cannot see bloom (S3) spreading tube glow over a larger lit area, which is the quantity photosensitivity guidance cares about. | Fixed: AC4 defines combined luminance (instance-weighted Rec.709 luma of tiles and tubes, ripple included), FLASH_JUMP_THRESHOLD and a 1 s window; K5 and a manual enhanced check cover bloom spread. |
| F14 | medium | C4 integration is under-specified for the async look. useThreeScene reads `handle.render` every frame from the object the hook returns at setup (app/hooks/useThreeScene.ts L101-110, `render` is a SceneHandle member, not an option). In the dancer hook the enhanced look arrives later through a dynamic import (useDancingCharacterScene.ts L233-236) and can fail, falling back to standard. 'The hook passes the active look's render' has no way to work unless the handle gets a stable render closure that delegates to `look?.render` and falls back to renderer.render(scene, camera). The same applies to `handle.resize` for look.setSize and the pixel ratio (the hook sets one at L61, and a composer needs it too). Until the chunk loads the scene is drawn directly, then switches to the composer mid-session, so the tone-mapping and tube-aliasing change shows up as a visible pop. The integration test names only the 'enhanced on' and 'off' cases. | Fixed: D14 and C4 specify stable handle render and resize closures that delegate to the look when live, single tone mapping, and tests of the loading, ready, rolled-back and fallback transitions. |
| F15 | medium | The enhanced cost is not bounded by any AC. AC6 gives a draw-call ceiling only for standard mode (at most 6 added). In enhanced mode the Reflector floor re-renders the whole scene for the mirror, which now includes up to 400 tubes, beams and the room shell, and bloom adds its mip-chain passes at full size. K1/K2 name 'clash' and 'frame time', but only manually, and the baseline is the dev machine's PerformanceStats. The success metric 'standard frame rate not noticeably lower' and the 10% and 20% limits are noisy and unrepeatable, and nothing exists in e2e even though e2e/fixtures.ts already offers trackRenderedFrames (draw counts and longestGapMs). | Fixed: AC6 adds an enhanced draw-call ceiling of 10, the Reflector skipping the tube layer, and an e2e trackRenderedFrames baseline with a 25% limit. |
| F16 | medium | The halo fallback named in D12, K1 and Q1 has no contract, tests or slice work. C4 describes only the composer path, S3's draft paths and test strategy assume the composer, and O1's halo needs a second instanced layer and probably a setGlow-style API on BoilerRoom that C2 does not list. If the S3 go/no-go fails, the fallback is built from scratch in the same slice with no frozen contract, and AC2's 'added glow' test is not defined for it. Q1 is marked blocking:false although S3's start (go/no-go) and exit (user approval) block S4. | Fixed: C2 adds setGlow('halo') as the fallback contract with tests; S4 records the go/no-go outcome before code. Q1 stays non-blocking for the plan because both outcomes have frozen contracts. |
| F17 | low | Slice acceptance mapping is loose. S1 lists AC4 in acceptance_refs, but the AC4 test (combined floor plus room jumps) lives in dancingCharacterClub.test.ts in S2, and S1 only tests base slew and levels. S3 carries the sky removal, the e2e filter change, the contract-doc revision, the hook change, the composer and the look-and-feel gate in one M slice, so a failed go/no-go makes rework land in a slice with many unrelated edits. The sky removal and the contract revision are independent of bloom and could land earlier and reduce S3's blast radius. | Fixed: S1 no longer claims AC4; the sky removal and contract doc are split into S3, separate from the glow work in S4. |
| F18 | low | AC1's unit test checks room half-extents against the maximum orbit distance and the far walls against the fog far distance, but not the camera's far clip plane, nor that the nearest wall stays beyond the camera near plane at the closest orbit. A room that fits the fog can still clip at the camera far plane or cut through the orbit at a different aspect ratio. The ceiling height relative to the dancer and camera elevation range is not asserted either. | Fixed: the AC1 test adds camera.far, camera.near at the closest orbit, and the elevation range between floor and ceiling. |

## Hand-off

A wf-build draft DAG with 5 task(s) and 5 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `13ef488811bc5fd6`).
