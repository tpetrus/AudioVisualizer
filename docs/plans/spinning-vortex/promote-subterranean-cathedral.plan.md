# Promote Subterranean Cathedral to a full visualizer
> wf-plan plan `promote-subterranean-cathedral` revision 1 | status **final** | lane full | risk R2 | base d8a983cfe987 | updated 2026-12-12T00:23:13.823Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Request

> "Promote Subterranean Cathedral from the lab to a full visualizer". The plan should cover:
>    - A real route and landing card, following .agents/skills/add-visualizer/SKILL.md. That means a card image (npm run cards:capture with a recipe), new visual baselines, and the e2e specs, which pick up new visualizers automatically.
>    - Settings with useControlValues/ControlPanel, camera lock and fullscreen like the other visualizers.
>    - An enhanced look (the lab explicitly left this out), and how heavy it may be on the GPU.
>    - Tuning on your EDM tracks: how much the walls heave, rib spacing, colors, how quickly the architecture changes per section.
>    - Bundle size: total JS has only 567 B of room left, so a new visualizer will need the limit raised in that PR, with a reason.
>    - Two Cathedral follow-ups from the review: the GLSL edge cases (smoothstep with reversed edges) and float precision over long sessions. Folding them into this plan is cheaper than running them separately.. Also, one of the transitions has columns smacking you in the face, we should resolve this. PR #233 is up right now and will be merged, so start plan off of that PR

## Problem

Subterranean Cathedral exists only as a DEV-only lab prototype (app/features/visualizers-lab/cathedral/): users of the production app cannot open it, it has no settings, camera lock, fullscreen or enhanced look, it was tuned only on software WebGL with the e2e click track, and the review left known defects: reversed smoothstep edges (undefined in GLSL), unbounded time and travel uniforms that lose float precision over long sessions, and a section transition that drives columns into the camera.

**Users:** Listeners of the production app who pick an audio source and open a visualizer; The repo owner tuning visualizers on local EDM tracks

**Evidence:**
- context-brief.md: cathedralShaders.ts:67,:142,:158 reversed smoothstep; cathedralSignals.ts:58 and labSignals.ts:68,:112 unbounded accumulators; cathedralShaders.ts:82-87 spire on the flight axis
- docs/plans/visualizer-lab/outcome.md: promotion order puts Cathedral first; 567 B total-JS headroom

## Goals

- Ship the Cathedral prototype as a regular visualizer named Spinning Vortex at /spinning-vortex: route, landing card with captured image, settings, camera lock, reset view and fullscreen, covered by the existing e2e and visual suites
- Add an opt-in enhanced look, lazy-loaded like cubes and bass-ink, no heavier than the existing enhanced looks
- Keep the current audio reaction as is (owner likes it); tune only audio-reactive pieces this work adds, such as the enhanced look's reaction
- Fix the reversed smoothstep edges, wrap time and travel so long sessions keep precision, and keep columns out of the camera's path in every transition
- Raise the total-JS size limit by the measured growth, with the reason in the PR

## Non-goals

- Promoting any other lab concept
- Changing the shared rhythm/hub pipeline or other visualizers
- Upgrading three.js or adding post-processing dependencies
- Keeping a Cathedral entry in the lab (it is removed)
- Effects costlier than the existing enhanced looks (volumetrics, SSAO)
- Retuning the existing wall heave, rib spacing, colors or section-change speed

## Success metrics

- All CI gates green on the one feat PR, with Total JS raised by the measured delta rounded up to 0.25 kB
- No surface within CLEARANCE_RADIUS of the camera path in any variant or blend (unit test on SDF sign)
- Outside the clearance volume, debug:viz screenshots at the same track times match the lab build within a mean per-pixel difference of 2 of 255
- Enhanced frame time no worse than cubes enhanced on the same GPU

## Constraints

- Follow .agents/skills/add-visualizer/SKILL.md and AGENTS.md rules (named exports, logic outside React, refs not state, dispose everything, no per-frame allocation, 95% coverage)
- three.js r186 pinned; GLSL must run on WebGL2 and software WebGL in CI
- Total JS limit in .size-limit.json has 567 B headroom; the raise goes in the same PR with a reason
- Visual baselines regenerated with the Update visual snapshots workflow on the PR branch
- Starts from PR #233 (feat/visualizer-lab) merged into main
- Kick glow stays a faint local lift, not a flash (outcome.md)

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | an audio source is chosen on / | the user opens the Spinning Vortex card | /spinning-vortex renders one canvas reacting to the audio as the lab Cathedral does, and a deep link without audio redirects like the other visualizers |
| AC2 | the landing page | it loads | a Spinning Vortex card shows an AVIF/WebP image produced by npm run cards:capture --install from a recipe in scripts/card-images/recipes.ts |
| AC3 | the visualizer is open | the user changes Speed, Brightness, Glow or Quality, or toggles fullscreen | the scene updates without rebuilding through useControlValues/ControlPanel; there is no orbit, and camera lock and reset view are not shown (a visualizations.ts capability flag makes the e2e skip those checks for this visualizer only) |
| AC4 | the enhanced graphics toggle | the user turns it on | a lazily loaded enhanced chunk adds the enhanced look, turning it off frees its GPU resources, and the base route chunk does not include it |
| AC5 | the Cathedral shaders | they are reviewed or unit-tested | no smoothstep has edge0 >= edge1 (the three sites are rewritten as 1.0 - smoothstep(lo, hi, x) or equivalent with the same visual) |
| AC6 | a session running for hours | beatPosition and time grow | each periodic shader term gets its own uniform wrapped on the CPU in float64 (rib travel mod RIB_SPACING, beam phase travel*0.05 mod 2pi, time phases mod 2pi, glint tick floor(time*8) mod N), each unit-tested against an unwrapped float64 reference, and a debug:viz screenshot pair across a forced wrap differs by no more than the stated tolerance |
| AC7 | every architecture variant, steady or blending | the camera flies along its swaying path | no surface lies within CLEARANCE_RADIUS (a number recorded in spinningVortexConfig and the PR after confirming the offending variant in npm run dev) of the camera path, measured in the twisted frame; the unit test asserts the SDF is positive inside that radius for all variant pairs and blend steps |
| AC8 | the lab prototype's constants (rib spacing, heave, colors, variant blend timing, kick glow) | the visualizer is promoted | they move unchanged into a config module, and any new audio-reactive parameter (enhanced look) is tuned on at least three .debug-in EDM tracks via npm run debug:viz and approved by the owner |
| AC9 | the feat PR | CI runs | format, lint, typecheck, coverage, build, size (limit raised by the measured growth with a reason in the PR), e2e and new visual baselines all pass, and the lab no longer lists the Cathedral |
| AC10 | the enhanced toggle is on | the enhanced chunk fails to load, or the user turns it off or leaves the page while it loads | the basic look keeps running, the import is aborted through its AbortSignal with nothing leaked, and the flash cap and kick-glow limit hold with enhanced on |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | How heavy may the enhanced look be? | No heavier than existing enhanced looks (cubes, bass-ink): bloom/tone mapping/fog class effects at their resolution | user | consistency and safety on laptops |
| D2 | What happens to the lab entry? | Removed from the lab after promotion | user | one copy of the code |
| D3 | How to fix columns flying into the camera? | A camera clearance zone applied to every variant and blend | user | keeps the transition, fixes it generally |
| D4 | PR shape? | One feat PR containing fixes, promotion, enhanced look, tuning and the size-limit raise | user | one review, baselines regenerated once |
| D5 | Base branch? | Start from main after PR #233 merges | user | stated in the request |
| D6 | Name, route and folder? | Display name Spinning Vortex, route /spinning-vortex, folder app/features/visualizers/spinning-vortex/ | user | owner renamed it; kebab-case per convention |
| D7 | Where does the enhanced look live? | A lazy enhanced/ chunk like cubes/enhanced/loadCubesEnhanced.ts, using EnhancedGraphicsToggle | repo-fact | existing pattern keeps the base chunk small |
| D8 | Tune the existing reaction on EDM tracks? | No; keep the current behavior. Tune only audio-reactive pieces added in this work | user | owner likes how it works now |
| D9 | How does camera control work given the march ignores the three.js camera? | No orbit; the fixed forward flight stays, and camera lock and reset view are hidden for this visualizer | user | keeps the look and the clearance guarantee; a deliberate deviation from the other visualizers |
| D10 | Which settings does the panel have? | Speed, Brightness, Glow and Quality. Defaults equal today's look; Glow and Brightness max out at the lab values; Speed scales the per-frame increment of the phase accumulator, not the total; Quality is auto/low/high, with auto taken from the existing cathedralBudget tier | user | like cubes, without breaking flash safety or wrap continuity |
| D11 | Where does the shared signal code the lab owns (labSignals, flashCap, labTypes) go? | git mv to app/features/visualizers/hub-signals/ as non-lab shared code; the lab prototypes re-import it from there | planner assumption (confirm) | production code must not depend on the DEV-only lab folder |
| D12 | What is the enhanced pipeline? | When enhanced is on, the march writes linear HDR to a HalfFloat target, then bloom (reusing the bass-ink post code) and the blit's gamma apply; no post fog, since the march already applies fog and there is no depth. The loader copies loadCubesEnhanced(signal, importer) returning ok and the Look, and never rejects | planner assumption (confirm) | bloom on clamped, gamma-encoded LDR barely shows; the cubes loader contract has the abort path |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | git mv the lab Cathedral into visualizers/spinning-vortex, clone the cubes page/hook/controls/enhanced-chunk pattern, apply three small GLSL/CPU fixes, and raise the size limit by the measured growth, all in one PR. | 5 | 3 | 4 | 3 | 4 | yes | 3.9 |
| O2 | robust | Move the Cathedral into visualizers/spinning-vortex with pure, unit-tested modules for config, period wrapping and a CPU clearance model shared with the GLSL, plus a lazy enhanced chunk, all in one PR. | 4 | 4 | 3 | 3 | 4 | yes | 3.65 |
| O3 | experience | Promote as Spinning Vortex with a cubes-style panel (few, plain-named controls), a graceful lazy enhanced toggle, a clearance fix that keeps transitions smooth, and card/landing/fullscreen states identical to sibling visualizers. | 4 | 4 | 3 | 5 | 4 | yes | 3.95 |
| **O4** (chosen) | hybrid | O2's pure, unit-tested config, phase-wrapping and clearance modules plus O3's small cubes-style control panel, eased clearance mask and safe enhanced-toggle states; O1's git-mv move keeps history and the reaction code untouched. | 5 | 4 | 3 | 5 | 4 | yes | 4.25 |

## Decision

**O4**: O2's pure, unit-tested config, phase-wrapping and clearance modules plus O3's small cubes-style control panel, eased clearance mask and safe enhanced-toggle states; O1's git-mv move keeps history and the reaction code untouched.

O4 takes O2's tested modules (the review defects stay fixed), O3's sibling-consistent UX and O1's history-preserving move. It replaces the single LCM wrap period, which does not exist for sin at arbitrary frequencies, with per-phase float64 wrapping on the CPU. O1 is cheaper but leaves the fixes untested and the panel unspecified.

**Approach:**
- git mv app/features/visualizers-lab/cathedral/* to app/features/visualizers/spinning-vortex/ (O1), rename to spinningVortex*, move the shared lab signal code to hub-signals (D11), delete the lab registration and its tests; constants move unchanged into spinningVortexConfig.ts
- Page, scene hook and controls on the cubes pattern with Speed, Brightness, Glow and Quality whose defaults equal the lab values (D10), fullscreen and EnhancedGraphicsToggle; no orbit, camera lock and reset hidden (D9)
- spinningVortexPhase.ts: float64 accumulators on the CPU, one wrapped uniform per periodic shader term (C2); the shader never sees raw time or travel
- Three reversed smoothstep sites rewritten as 1.0 - smoothstep(lo, hi, x), with a source-scan test for literal edges
- spinningVortexClearance.ts: eased smax against a camera-path cylinder in the twisted frame, applied after the variant blend, mirrored on the CPU and sign-tested across every variant pair and blend step
- Lazy enhanced chunk: HDR half-float march target plus bass-ink bloom, cubes loader contract with abort (D12); only its reaction is tuned on 3 .debug-in tracks
- Recipe, cards:capture --install, npm run images, visualizations.ts entry, size-limit raise by the measured delta, baselines via the workflow

## Design

One feat PR on main after PR #233. The lab Cathedral moves to app/features/visualizers/spinning-vortex/ as Spinning Vortex. The reaction maths and constants are unchanged (D8). Three correctness fixes land in pure modules with tests, then a lazy enhanced look, the landing card and the budget raise.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| SpinningVortexPage / useSpinningVortexScene / spinningVortexControls | Page under RequireAudio; useThreeScene, fullscreen, useControlValues and ControlPanel (D10); no orbit view (D9); values through refs; disposes the render targets, materials and the fullscreen quad, and resizes the target when Quality changes | app/features/visualizers/spinning-vortex/ |
| spinningVortexShaders / spinningVortexSignals / spinningVortexVariants / spinningVortexBudget | Moved lab modules; shaders take wrapped phase uniforms and the clearance term; smoothstep edges ordered | app/features/visualizers/spinning-vortex/ |
| spinningVortexConfig | Unchanged lab constants, control ranges, CLEARANCE_RADIUS and softness, injected into the GLSL | app/features/visualizers/spinning-vortex/spinningVortexConfig.ts |
| spinningVortexPhase | Float64 accumulators and one wrapped uniform per periodic shader term (C2) | app/features/visualizers/spinning-vortex/spinningVortexPhase.ts |
| spinningVortexClearance | CPU twin of the blended variant SDF and the eased camera-path cylinder (C3) | app/features/visualizers/spinning-vortex/spinningVortexClearance.ts |
| hub-signals | Shared signal reading and the flash cap moved out of the lab (D11); the lab re-imports it | app/features/visualizers/hub-signals/ |
| enhanced/loadSpinningVortexEnhanced | Lazy HDR target and bass-ink bloom Look with the cubes loader contract and abort (C4, D12) | app/features/visualizers/spinning-vortex/enhanced/ |
| Registration | app/routes.ts, app/routes/spinningVortex.tsx, visualizations.ts entry with the camera-controls capability flag, CARD_RECIPES entry, public/visualization-images/spinning-vortex.*, lab registry entry and e2e lab marker removed | app/, e2e/, scripts/card-images/recipes.ts, public/ |

### Contracts (freeze before dependent work)

- **C1 Route and landing entry** (route): /spinning-vortex under RequireAudio; visualizations.ts entry spinning-vortex titled Spinning Vortex with AVIF/WebP card; CARD_RECIPES key spinning-vortex
- **C2 Wrapped phase uniforms** (module API): advancePhases(state, dtSeconds, beatPosition, speed, out: PhaseUniforms): void keeps float64 accumulators and writes uRibTravel in [0, RIB_SPACING), uBeamPhase in [0, 2pi), uTimePhase in [0, 2pi), uGlintTick integer in [0, N); the shader no longer receives raw uTime or uTravel. The full term list is re-derived from MARCH_FRAGMENT at implementation time
- **C3 Clearance SDF parity** (module API): sceneDistance(p, variantA, variantB, blend): number on the CPU mirrors GLSL map() including clearance = smax(d, CLEARANCE_RADIUS - length(p.xy - pathXY(p.z)), CLEARANCE_SOFTNESS) with pathXY in the twisted, swaying frame; the GLSL constants are injected from spinningVortexConfig. The test asserts the sign (no surface) inside the radius
- **C4 Enhanced loader** (module API): loadSpinningVortexEnhanced(signal: AbortSignal, importer?) resolves to ok true with a Look (apply, resize, dispose) or ok false; it never rejects and honours abort, like loadCubesEnhanced
- **C5 Size budget** (config): .size-limit.json Total JS (which counts lazy chunks too) raised by the measured delta rounded up to 0.25 kB; the PR states the base route, enhanced chunk and total deltas

### Data

No persisted data beyond the existing control-values storage pattern used by other visualizers.

### UX

Card on the landing page with the other visualizers. The panel has Speed, Brightness, Glow and Quality (D10), plus fullscreen and the enhanced toggle. There is no orbit, and camera lock and reset view are hidden (D9). Columns and spires keep clear of the flight path in every variant, steady or blending.

### Accessibility

Reuses ControlPanel and EnhancedGraphicsToggle, which are labelled and covered by the axe e2e check; no new interactive primitives.

### Security and privacy

Client-only rendering; no new network access or data.

### Observability

PerformanceStats as on other visualizers; npm run debug:viz telemetry and screenshots, with the tracks, times and screenshots attached to the PR for the owner's approval of the enhanced reaction and the unchanged base look.

### Rollout and rollback

Single PR merged to main and deployed by Cloudflare Workers Builds; check it first on the PR preview URL (load /spinning-vortex by URL on a real GPU, enhanced on and off). Rollback: Cloudflare dashboard or npx wrangler rollback, then revert the PR. The smoke suite runs after deploy.

## Test strategy

- **Unit:** spinningVortexPhase: each wrapped term matches an unwrapped float64 reference over a simulated 4 h session, and a Speed change mid-session causes no jump. spinningVortexClearance: SDF sign is positive inside the radius for every variant pair and blend step. A source scan finds no smoothstep with literal edge0 >= edge1, and the shader contains the config constants. Signals mapping matches the lab values. Controls clamp at the lab maximums. The enhanced loader covers ok, ok false, abort and unmount during the import. Coverage stays at 95%.
- **Integration:** The page and hook render with renderWithProviders in jsdom: controls update the refs without a scene rebuild; unmount frees the render target, material and enhanced resources.
- **End-to-end:** The existing specs pick up the visualizations.ts entry; a capability flag skips the lock and reset checks for this visualizer. e2e/lab.spec.ts drops the Cathedral marker. Visual and e2e runs use the low-tier budget so software WebGL stays inside the timeouts (record the timing in the PR). New baselines come from the Update visual snapshots workflow.
- **Manual:** npm run dev on a GPU: open /spinning-vortex, play through every section change and confirm no column reaches the camera. Toggle enhanced on and off and watch for leaks. Compare debug:viz screenshots against the lab build at the same track times. The owner approves the enhanced reaction on 3 .debug-in EDM tracks. The /lab page no longer lists the Cathedral.
- **Non-functional:** npm run size for the measured growth; check the enhanced chunk is lazy (absent from the route chunk); frame time of enhanced versus cubes enhanced on the same machine; Lighthouse budget on / stays green.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | The clearance trims the spires along the axis in the steady spire variant, not only during transitions, and changes that variant's look | high | medium | Eased smax, a radius chosen from screenshots, the owner reviews the spire variant; outside the clearance the diff threshold applies |
| K2 | A phase-wrap mistake causes a visible jump | low | medium | Per-phase wrapping and a continuity test against a float64 reference |
| K3 | The CPU and GLSL clearance drift apart | medium | medium | Keep the constants in config and inject them into the GLSL source from the same module; a test checks the shader string contains the config-derived values |
| K4 | Size growth: Total JS counts lazy chunks, so the route chunk, shaders, tested modules and enhanced chunk all count against 567 B of headroom | high | low | Reuse bass-ink post code and cubes patterns; raise by the measured delta rounded up to 0.25 kB with the reason and per-chunk deltas in the PR |
| K5 | Enhanced look too heavy on laptops | low | medium | Same cost class as cubes/bass-ink (D1), reduced-resolution bloom, Quality auto tier, off by default |
| K6 | PR #233 changes the lab files before merge, invalidating line references | medium | low | Start the build from main after #233 merges and re-locate the smoothstep and accumulator sites by search, not line number |
| K7 | The e2e helpers assume every visualizer has camera lock and reset | medium | low | A capability flag in visualizations.ts read by e2e/visualizers.ts, defaulting to true so the other visualizers keep their checks |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Move to spinning-vortex with route, page and controls: Precondition: confirm PR #233 is merged, branch from main, re-locate the smoothstep and accumulator sites by search (if not merged, stack on feat/visualizer-lab and retarget). Then git mv the Cathedral and the shared lab signal code (D11), register /spinning-vortex and the landing entry with the capability flag, build the page, hook and D10 controls, and remove the lab entry, its registry line and the e2e lab marker |  | AC1, AC3 | C1 | R2 | M | app/features/visualizers/spinning-vortex/, app/features/visualizers/hub-signals/, app/routes.ts, app/routes/spinningVortex.tsx, app/features/landing/visualizations.ts, app/features/visualizers-lab/, e2e/lab.spec.ts, e2e/visualizers.ts |
| S2 | Shader correctness: smoothstep, phase wrapping, clearance: First confirm the offending variant in npm run dev and fix CLEARANCE_RADIUS. Then order the smoothstep edges, replace raw time and travel with per-term wrapped uniforms (C2), and add the eased clearance with its CPU twin, sign test and debug:viz wrap check | S1 | AC5, AC6, AC7 | C2, C3 | R1 | M | app/features/visualizers/spinning-vortex/spinningVortexShaders.ts, app/features/visualizers/spinning-vortex/spinningVortexPhase.ts, app/features/visualizers/spinning-vortex/spinningVortexClearance.ts, app/features/visualizers/spinning-vortex/spinningVortexConfig.ts |
| S3 | Lazy enhanced look: HDR half-float march target, bass-ink bloom and the cubes loader contract with abort (D12, C4). Tune the enhanced reaction and get the owner's approval on 3 .debug-in tracks; keep the frame time no worse than cubes enhanced and the flash cap held | S1 | AC4, AC8, AC10 | C4 | R1 | M | app/features/visualizers/spinning-vortex/enhanced/ |
| S4 | Card image, size budget and baselines: CARD_RECIPES entry, cards:capture --install, npm run images, raise Total JS by the measured growth with a reason, open the PR and regenerate visual baselines | S2, S3 | AC2, AC9 | C1, C5 | R2 | S | scripts/card-images/recipes.ts, public/visualization-images/, .size-limit.json, e2e/visual.spec.ts-snapshots/ |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q2 | Which .debug-in track and time make the best card frame? | owner during S4 | no |

## Critic pre-mortem

Passes: 1. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | high | AC3 and S1 assume createOrbitView lock/reset works as in cubes, but the Cathedral march ignores the three camera. cathedralPrototype.ts:31-32 says 'the shader reads only its fov and aspect'. MARCH_FRAGMENT hardcodes ro = (uSway, 0) and rd = normalize(uv*uTan, 1). Orbit, lock and reset would do nothing as written. Making them work needs a new view rotation or position uniform in the shader. That interacts with the clearance cylinder (C3 assumes the camera is on the flight path) and with 'base look unchanged'. The plan lists none of this. | User decided D9: no orbit, lock and reset hidden; AC3 rewritten; capability flag and e2e change added to S1 (K7). |
| F2 | high | C2/AC6 phase wrapping is incomplete. The shader has uTravel/uTime uses that a single 'mod REPEAT_LENGTH' or 'fract(t*f)' cannot cover. (a) The beams term sin(... + uTravel*0.05) has period 2pi/0.05 = 125.66, which is not a multiple of RIB_SPACING 4. Wrapping travel to the rib repeat makes the beams jump at every wrap. (b) The glint seed hash31(cell + floor(uTime*8.0)) needs an integer tick counter, and fract(t*8) discards exactly that. (c) sin(... + uTime*0.3) needs its phase mod 2pi. C2 says 'the shader reconstructs motion only from these, so the image at t and t+k*period is identical', which is false for (a) and (b) as specified. AC6 still describes the rejected single common-period design, which contradicts O4. | Adopted: C2 and AC6 now give each periodic term its own wrapped uniform (rib travel, beam phase, time phase, glint tick), each tested against a float64 reference. |
| F3 | high | The clearance fix rests on an unverified inference, and its radius is undefined. Q1 is non-blocking, yet it decides the radius and the shape. In variantSdf the spire (id 1) sits at x=0 for p.y > -0.2 with radius up to about 0.45. The camera is at y about 0 with sway of 0.2/0.1. So the camera flies through spires in the steady spire variant, not only during a transition. A cylinder around the axis will trim every spire, and the radius CLEARANCE_RADIUS is never given a number, so AC7 'set clearance radius' cannot be reviewed. The SDF is also scaled by 0.7 and 0.8 and is evaluated after the uTwist rotation. pathXY(p.z) in C3 must be in that twisted frame, and the test claims 'surface distance >= R' from non-Euclidean values. | Q1 removed; S2 starts by confirming the variant and fixing the radius, AC7 records it, the test asserts SDF sign, pathXY is in the twisted frame, and K1 is raised to high. |
| F4 | high | The enhanced look (S3/C4/D1) is not implementable as described. The march writes clamp(col)^0.4545 (LDR, gamma-encoded) into a 0.33-0.5 scale render target, then blits. There is no depth buffer, so a post 'fog' cannot be computed, and the march already bakes in exp fog. Bloom on clamped, gamma-encoded LDR output barely differs from the base look and would amplify the flash strobe. The cubes pattern is a scene-based Look class. Its real contract is loadCubesEnhanced(signal: AbortSignal, importer) returning {ok, Look}, never rejecting, with abort handling. C4 instead defines Promise<{apply, dispose}>, which is not the pattern it says it mirrors and has no abort path for toggle-off or unmount during the load. 'Same cost class' (D1) has no measurable bound. | D12 specifies an HDR half-float target with bass-ink bloom and no post fog; C4 copies the cubes loader with AbortSignal and ok false; frame-time budget in success metrics; flash check in AC10. |
| F5 | medium | Production code will depend on the DEV-only lab, and the plan does not say what happens to it. The promoted visualizer 'reuses labSignals read path as is'. labSignals.ts, flashCap.ts and labTypes.ts stay under app/features/visualizers-lab/core, which AGENTS.md:96 describes as DEV-only. Also e2e/lab.spec.ts:13 LAB_MARKERS lists 'Subterranean Cathedral' and scans the production build for lab-only strings. It, and the prototypes.ts registry, are not in S1 draft_paths. Flash safety (FlashCap) lives in that same shared code. | D11 moves the shared lab signal code to app/features/visualizers/hub-signals/; e2e/lab.spec.ts and the registry are in S1. |
| F6 | medium | Several acceptance and success criteria are not observable. AC6 and the metric 'after a simulated 4-hour session ... the image matches the start' are tested only on CPU. That cannot show the GPU image has no seam, which is the actual defect, and the CPU-twin parity (K3) is only a string-contains test. AC7 likewise tests only the CPU copy of an SDF that today exists only in GLSL, so the twin is a new full port that nothing proves equal to the shader. AC8 owner approval has no recorded artifact, and 'base look unchanged' (metric 3) has no threshold. | Partly adopted: debug:viz wrap screenshot check in AC6, diff threshold for the unchanged look in success metrics, PR artifacts for owner approval. accepted: no automated GPU pixel test for CPU/GLSL parity; the constants are injected from one module instead. |
| F7 | medium | The panel (Speed, Brightness, Glow, Quality auto/low/high) is a planner addition in design.ux and O3. It is not in decisions and was not asked for. Speed risks breaking wrap continuity if it scales beatPosition*RIB_SPACING, because changing it mid-session jumps the travel. Glow and Brightness can exceed the 'faint local lift' limit (KICK_GLOW_MAX 0.12) and the flash cap. 'Quality auto' implies tier detection beyond cathedralBudget, and Quality changes the render-target size at runtime (resize and dispose path). | User decided D10 with Speed on the accumulator increment, clamped Glow and Brightness, Quality auto from the budget tier. |
| F8 | medium | The base is not settled. base_revision d8a983cf is on feat/visualizer-lab, which is still PR #233 (not merged). D5 says start from main after merge, but S1 has depends_on [] and no precondition or gate. K6 treats this as low impact. If #233 is squash-merged, git mv history and the line references in the brief go stale. A late #233 edit to the cathedral files also lands in files being moved. | S1 now starts with the merge precondition and a re-search of the sites. |
| F9 | low | The size reasoning is partly wrong. K4's mitigation says the lazy enhanced chunk keeps size down, but .size-limit.json Total JS counts all build/client/assets/*.js including lazy chunks (brief, Constraints). Laziness only helps the Entry limit. C5 rounds the raise up to 0.5 kB while the goals say 'raised only by the measured growth', so the two conflict. Total growth (route chunk, shaders, enhanced chunk, unit-tested modules) against 567 B headroom is certain to need a raise. | K4 and C5 corrected: lazy chunks count toward Total JS; rounding is 0.25 kB in both places. |
| F10 | low | AC1 and AC2 cover the happy path only. There is no criterion for WebGL context loss or unavailability, the enhanced chunk failing while the toggle is on (the plan says 'toggle reset' but the cubes loader only returns ok:false and keeps the basic look), unmount during an in-flight enhanced import, or reduced motion and flash exposure now that the strobe ships to production users. The software-WebGL e2e run of a 96-step march, with visual baselines at several viewports, has no stated timing or flake budget. | AC10 added for enhanced failure, abort, unmount and the flash cap; e2e uses the low-tier budget with its timing recorded. accepted: WebGL context loss is already covered by the shared useThreeScene behavior. |

## Hand-off

A wf-build draft DAG with 4 task(s) and 5 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `fd3fc74a540d294c`).
