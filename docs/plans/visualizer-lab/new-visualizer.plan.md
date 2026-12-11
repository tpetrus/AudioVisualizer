# Visualizer concept lab: four basic prototypes
> wf-plan plan `new-visualizer` revision 1 | status **final** | lane full | risk R1 | base 2fc397743f8d | updated 2026-12-11T18:46:08.598Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Request

> I want to brainstorm a new visualization to add. Help me come up with some visually stunning visuals that are unique to what already exists. Give me a 3-4 ideas, and then have me choose

## Problem

Four new visualizer concepts for EDM DJ sets came out of brainstorming: Subterranean Cathedral (raymarched flight down an endless crystal nave), Tidepool Loom (GPU fluid oil-on-water pool), Pin Wall (steel pin-art relief wall) and Mercury Foundry (liquid-chrome ferrofluid blob). Their specs are options O1-O4 of this plan. The owner cannot judge from text which look best, or whether more than one is worth keeping. He needs a basic, running version of each, reacting to real music, to compare side by side before committing to a full visualizer.

**Users:** The app owner (developer) comparing concepts in npm run dev with his own EDM tracks

**Evidence:**
- User: build a basic version of each so I can visualize what they would look like and decide whether to keep more than one
- Repo pattern: dev-only code is reached through import.meta.env.DEV-guarded lazy imports (app/features/audio/devFileSource.ts, DevScope in root.tsx), so production drops it

## Goals

- A dev-only lab page that lets the owner switch between four basic prototypes, one per concept, on the current audio source
- Each prototype shows its concept's non-enhanced look with every music layer wired (bassline/bass/tempo as dominant motion, plus kick, snare, hats, lead and section change on separate visual channels)
- Prototypes are structured so a chosen one can later be promoted to a full visualizer with minimal rework (scene hook + pure signal mapping + mesh/shader modules)
- Production build and bundle are unchanged by the lab

## Non-goals

- Enhanced (GPU-heavy) looks, bloom or post-processing for the prototypes
- Landing cards, card images, visual baselines or production routes for the prototypes
- Polished tuning, settings panels beyond a minimal one, or final art direction
- Changing the existing four visualizers, the audio hub, rhythm tracker or bass gate
- Choosing the winner: that is the owner's call after viewing

## Success metrics

- Owner can open each of the four prototypes in npm run dev on one audio source and tell them apart at a glance
- On an EDM track, the owner can point to the bassline motion, kick hit, snare, hats, lead and a section change in each prototype, with the LabSignals readout confirming each signal was active
- size-limit --json delta versus main under 1 kB gzip per entry
- All repo gates pass: format, lint, typecheck, 95% coverage, build, size, Lighthouse, e2e

## Constraints

- three.js r186 pinned; addons from three/addons; no new dependency
- Lab code reachable only through an import.meta.env.DEV-guarded lazy import, as devFileSource and DevScope do, so the production build drops it
- Follow repo conventions: named exports only (route modules excepted), logic outside React, no per-frame allocation, every GPU resource disposed, shared pieces reused (useThreeScene, createOrbitView, disposeScene, useLatestRef, useControlValues/ControlPanel)
- Audio only through useAudioHub / useAudioHubLayers and useRhythm; hub.update() once per frame
- Unit coverage stays at 95% over app/** (vitest.config.ts) without excluding lab files
- Theme rules from brainstorming still hold: no galaxy, space, nebula or starfield

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | npm run dev is running and an audio source is chosen | the owner opens the lab route | a lab page shows a switcher for the four prototypes and renders the selected one in exactly one canvas |
| AC2 | the lab is open | the owner switches between prototypes repeatedly | only one WebGL context is live at a time, the previous scene's resources are disposed, and the console shows no errors or too-many-contexts warnings |
| AC3 | a production build (npm run build) | the lab route is requested, or build/client is searched for the lab's rendered strings | the route ends on /, none of the strings Mercury Foundry, Tidepool Loom, Pin Wall, Subterranean Cathedral or the data-lab attribute value appear in build/client, and size-limit --json before (main) and after shows a delta under 1 kB gzip on each of Entry JS, Total JS and CSS, recorded in the PR description |
| AC4 | the Subterranean Cathedral prototype and an EDM track | music plays with the beat tracker locked | the camera travels one rib per beat, the bassline heaves the walls, kick strobes the ribs, snare lights fissures, hats sparkle, lead tints light shafts, and a section change swaps the architecture variant |
| AC5 | the Tidepool Loom prototype and an EDM track | music plays | the bassline sloshes a large swirling current, kick sends a shockwave ring, snare injects crack streaks, hats add glints, lead draws a dye filament, and a section change flips the palette, with no simulation blow-up over a 5-minute run |
| AC6 | the Pin Wall prototype and an EDM track | music plays | the bassline drives a slow travelling relief on tempo, kick pushes a radial ring, snare sweeps a scan line, hats glint pin tips, lead draws a coloured contour, and a section change retracts the wall and raises a new pattern |
| AC7 | the Mercury Foundry prototype and an EDM track | music plays | the bassline swells the blob and grows spikes, kick sends a surface ripple, snare flashes seams, hats sparkle, lead tints a colour band, and a section change crossfades the palette |
| AC8 | the branch is complete | CI runs | format, lint, typecheck, 95% coverage, build, size, Lighthouse and e2e pass with no new visual baselines needed |
| AC9 | any prototype is running on a 128+ BPM track | kicks, snares, section changes and palette flips occur | no prototype produces more than 3 global brightness flashes per second, enforced by one shared cap in the lab signal layer and covered by a unit test |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | What should the visualizer react to most? | EDM DJ sets: bassline, bass and tempo first; every part of the music visible through separate layered elements | user | User round 1 |
| D2 | How heavy can it be? | Enhanced mode may push the GPU hard; a non-enhanced mode exists | user | User round 1 |
| D3 | Preferred style? | No preference; ideas should span different styles | user | User round 1 |
| D4 | Which signals feed the layers? | Hub bands/onsets/beat/section/bassPresence and the hub layers (bassline, kick, snare, hats, lead, dominant, beat) | repo-fact | docs/agents/architecture.md and hub layer types, per context brief |
| D5 | Theme direction? | A unique theme that steps outside the box; no galaxy, space or nebula theme like bass-ink | user | User framing checkpoint |
| D6 | Choose one concept or prototype several? | Prototype all four basic versions to compare, then decide which to keep | user | User pivot after reviewing O1-O4 |
| D7 | Where do the prototypes live? | Dev-only lab route with a switcher; no landing cards, no production exposure | user | Round 3 |
| D8 | How basic is each prototype? | Non-enhanced look plus every music layer wired; no enhanced mode | user | Round 3 |
| D9 | What happens to the code afterwards? | Merged to main as dev-only lab code passing all gates; winners promoted to real visualizers in later plans, the rest deleted | user | Round 3 |
| D10 | How is lab code kept out of production? | import.meta.env.DEV-guarded lazy import, the existing devFileSource / DevScope pattern | repo-fact | app/features/audio/devFileSource.ts, app/features/dev-scope/scopeTypes.ts |
| D11 | Accept the cost of merging prototype code to main? | Yes: each prototype meets the 95% coverage gate, the PR is titled feat(lab): ... (minor bump) and deploys the /lab redirect stub to production | planner assumption (confirm) | Follows from D9 (merge as lab); docs/test/ci titles are rejected for app/** changes per AGENTS.md |
| D12 | What drives each prototype's dominant motion? | Ungated sub/bass bands plus beatPhase and barPhase; the salience-gated hub layers (bassline, kick, snare, hats, lead) drive accents only | planner assumption (confirm) | Critic F9: gated layers read 0 on a steady bassline, which would make a concept look dead for signal reasons |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O5 | minimal | Four self-contained prototype folders under features/visualizers-lab, each a scene hook plus a pure signal mapper, behind one thin /lab route that redirects in production and lazy-imports the lab only under import.meta.env.DEV; switching remounts a keyed canvas. | 5 | 4 | 2 | 3 | 5 | yes | 3.85 |
| O6 | robust | A dev-only lab built on a small shared contract (one LabSignals snapshot, a LabPrototype create/update/dispose interface, one shared render budget) mounted by a single host that keys one canvas per prototype, so four concepts are comparable on identical inputs and leak-proof by construction. | 4 | 3 | 2 | 4 | 5 | yes | 3.45 |
| **O7** (chosen) | hybrid | Hybrid of O5 and O6: O5's thin DEV-guarded /lab route, keyed-remount switcher and per-concept folders, plus O6's shared LabSignals snapshot (filled once per frame by the host) and shared pickLabBudget, so the four prototypes are compared on identical inputs. Drops O6's dev-server Playwright spec (the repo's e2e runs only against the build); instead a build e2e asserts /lab redirects and no lab marker is in build/client. | 5 | 4 | 2 | 4 | 5 | yes | 4 |

Dropped options: O1, O2, O3, O4.

## Decision

**O7**: Hybrid of O5 and O6: O5's thin DEV-guarded /lab route, keyed-remount switcher and per-concept folders, plus O6's shared LabSignals snapshot (filled once per frame by the host) and shared pickLabBudget, so the four prototypes are compared on identical inputs. Drops O6's dev-server Playwright spec (the repo's e2e runs only against the build); instead a build e2e asserts /lab redirects and no lab marker is in build/client.

O7 keeps O5's minimal wiring (highest fit) and adds O6's shared signal snapshot and budget, which directly serve the goal of comparing four concepts on identical input. It drops O6's dev-server e2e, which would need a second Playwright setup outside the repo's build-based e2e.

**Approach:**
- Route: route('/lab', 'routes/labPage.tsx') in app/routes.ts inside requireAudioLayout; labPage.tsx clientLoader redirects to / unless import.meta.env.DEV; default export lazily imports ~/features/visualizers-lab/LabPage only under import.meta.env.DEV (DevScope shape in root.tsx), so the build drops the lab chunk.
- Host: LabPage renders a 4-button switcher (aria-pressed) and <LabCanvas key={id}>; LabCanvas uses useThreeScene, calls hub.update() once per frame, fills one preallocated LabSignals via readLabSignals, then calls the active prototype instance's update(signals, dt). Keyed remount disposes the old instance and renderer before the next mounts: one live context.
- Contract: LabPrototype { id, label, create(ctx: { scene, camera, renderer, budget }): LabInstance }, LabInstance { update(s, dt), resize(w, h), dispose() }. Each concept folder exports a LabPrototype plus a pure mapSignals(s, out) for its own uniforms or instance data.
- Shared pickLabBudget({ isSoftware, floatRT }) returns per-concept caps (cathedral render scale and march steps, tidepool grid and Jacobi count, pin count, sphere detail), reusing the software-renderer detection bass-ink/renderBudget.ts uses.
- Concepts follow the brainstorm specs (design.components): Mercury Foundry, Pin Wall, Subterranean Cathedral, Tidepool Loom, non-enhanced only.
- Coverage: readLabSignals, pickLabBudget, every mapSignals, pin height field and spring step, section-variant selection and sim clamp parameters are pure and unit-tested; each prototype gets a fake-renderer create/update/dispose test asserting every created geometry, material and render target is disposed. No coverage excludes.
- AC3 check: e2e/lab.spec.ts (runs against the build) asserts /lab ends on / and that no file in build/client contains the marker string LAB_PROTOTYPE_MARKER exported from LabPage.

## Design

A dev-only /lab page hosts four basic, non-enhanced prototypes of the brainstormed concepts behind a switcher. A thin route module redirects to / in production and lazily imports the lab only under import.meta.env.DEV. The host owns the frame loop: it mounts useAudioHubLayers and calls layersReader.update() once per frame (which also updates the hub), converts the useThreeScene delta from ms to seconds clamped to 1/30 once, fills one shared LabSignals (with a shared flash-rate cap), then calls the active prototype's update. Each prototype returns its own camera and may own its render order, mapped onto useThreeScene's SceneHandle. Dominant motion comes from sub/bass bands plus beat and bar phase; gated layers are accents. A small DEV readout on the lab page shows LabSignals bars (bass, bassline, kick, snare, hats, lead, section) so a quiet channel is visible as a signal fact. Concept specs (non-enhanced parts only): (1) Mercury Foundry: chrome icosphere, MeshPhysicalMaterial with onBeforeCompile displacement in a RoomEnvironment white studio; bass swells and grows needle spikes, beat/bar phase rotates the spike field; kick radial ripple plus scale punch; snare emissive seam lines; hats fresnel sparkle; lead tints an iridescent band; section crossfades palette. (2) Pin Wall: InstancedMesh steel pins (about 6k, about 2.5k on software) at an oblique camera, warm key and cold rim light; bass drives 2-3 travelling relief waves locked to tempo and barPhase; kick radial spring ring; snare horizontal scan sweep lighting tips; hats tip glints on top rows; lead coloured contour line; section retracts flat for a beat then raises a new pattern (ridge, spiral, tiles, rings). (3) Subterranean Cathedral: fullscreen-triangle SDF raymarch into a reduced-scale render target, then upscaled (own render()); camera travels one rib per beat; bass heaves walls and vault; barPhase slow twist; kick strobes ribs outward; snare orange fissures; hats cyan frost sparkle; lead stained-glass light-shaft hue; section swaps architecture variant (pillars, spires, arches) over about 1 s. (4) Tidepool Loom: half-float ping-pong 2D fluid (velocity, dye, height) at 256 grid and 20 Jacobi (128 and 8 on software) with value clamps; when detectFloatTargets reports no float or half-float color buffers, the lab shows a 'Tidepool Loom needs float render targets on this GPU' notice instead of the sim (no 8-bit encoding); bass drives a rotating gyre and tempo slosh; kick radial pressure ring; snare thin streaks; hats capillary ripples shown as glints; lead dye filament on a Lissajous path; section flips palette and flushes the pool. No theme uses space, galaxy, nebula or starfield.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| labPage route | Registers /lab in requireAudioLayout; clientLoader redirects to / unless DEV; default export is always a function component that renders the DEV-only lazy LabPage in Suspense or returns null | app/routes.ts, app/routes/labPage.tsx |
| LabPage | Switcher (shared Button, aria-pressed), selected id and ?p=, LabSignals readout, float-target notice, renders keyed LabCanvas; root carries data-lab | app/features/visualizers-lab/LabPage.tsx |
| LabCanvas | useThreeScene host: mounts useAudioHubLayers, one layersReader.update() per frame, ms to clamped seconds, readLabSignals, maps LabInstance onto SceneHandle | app/features/visualizers-lab/LabCanvas.tsx |
| lab core | LabSignals and readLabSignals with flash cap, LabPrototype types, detectFloatTargets, pickLabBudget, prototypes registry, dispose-ledger test helper | app/features/visualizers-lab/core/ |
| Mercury Foundry prototype | Concept 1 (design overview) | app/features/visualizers-lab/mercury-foundry/ |
| Pin Wall prototype | Concept 2 (design overview) | app/features/visualizers-lab/pin-wall/ |
| Subterranean Cathedral prototype | Concept 3 (design overview) | app/features/visualizers-lab/cathedral/ |
| Tidepool Loom prototype | Concept 4 (design overview) | app/features/visualizers-lab/tidepool-loom/ |

### Contracts (freeze before dependent work)

- **C1 LabSignals** (internal TS type + function): Mutable preallocated struct: sub, bass, bassline, kickStrength, kickAge, snareStrength, snareAge, hats, lead, leadHue, brightness, beatPhase, barPhase, tempo, locked, sectionCount, sectionAge, flashBudget. readLabSignals(hub, layers, rhythmState, dtSeconds, out): void, allocation-free, called after layersReader.update(). leadHue is derived from layers.brightness plus a slow hue walk; sectionAge is a timer reset when section.changeCount changes; kick and snare envelopes and section pulses pass through a shared flash cap (at most 3 global flashes per second, modelled on bass-ink/brightnessGovernor.ts) that prototypes must use for any scene-wide brightness change. Additive-only until S4 merges.
- **C2 LabPrototype** (internal TS interface): { id, label, create(ctx: { scene, renderer, budget }): LabInstance }; LabInstance { camera: PerspectiveCamera; update(signals: LabSignals, dtSeconds: number): void; render?(): void; resize(width: number, height: number, pixelRatio: number): void; dispose(): void }. LabCanvas maps it onto useThreeScene's SceneHandle (camera, update, render, resize, dispose) and does the ms to clamped seconds conversion once. dispose frees every geometry, material, texture and render target the instance created. Additive-only until S4 merges.
- **C3 lab budget** (internal pure functions): detectFloatTargets(renderer): { halfFloat: boolean, float: boolean } from rendererContext plus getExtension checks; pickLabBudget({ isSoftware, halfFloat, float }) returns a base tier; each concept owns its own budget type and maps the tier to its numbers (render scale and steps, grid and Jacobi, pin count, sphere detail) inside its own folder, registered through prototypes.ts. isSoftwareRenderer and rendererContext are imported from ~/lib/three/renderBudget, not from bass-ink.
- **C4 /lab route** (route): Inside requireAudioLayout. In production clientLoader redirects to /; the module has no static import of app/features/visualizers-lab and its default export is always a component.

### Data

None persisted. Selected prototype is component state outside the frame loop; per-frame values live in LabSignals and instance buffers.

### UX

Dev-only page: a compact row of four switcher buttons built from Button in ~/components/ui with design tokens (no raw button, no colour literals, per eslint.config.js), each with aria-pressed, over the full-size canvas, plus a small LabSignals readout. Optional ?p=<id> query selects the initial prototype. The page root carries data-lab="visualizer-lab".

### Accessibility

Switcher uses the shared Button with aria-pressed and visible focus. All prototypes share one flash cap: at most 3 global brightness flashes per second (AC9).

### Security and privacy

No new data, network or storage. Lab code is excluded from production by the DEV guard.

### Observability

Existing PerformanceStats can be shown on the lab page to compare frame cost per prototype.

### Rollout and rollback

Merged to main as dev-only code; production gains only the /lab redirect stub. Promotion of a chosen concept is a separate later plan; unchosen prototypes are deleted then.

## Test strategy

- **Unit:** readLabSignals (envelopes, decay, leadHue derivation, sectionAge reset, flash cap at 3 per second, allocation-free reuse), detectFloatTargets with fake contexts, pickLabBudget tiers and each concept's tier mapping, each concept's mapSignals, Pin Wall height field and spring step, Tidepool clamp parameters, Cathedral section-variant selection. Each prototype: fakeThree create/update/render/resize/dispose with a dispose ledger asserting every created GPU object is disposed.
- **Integration:** jsdom LabPage test: switching prototypes unmounts the previous LabCanvas (dispose called once per switch), one canvas present, ?p= honoured, Tidepool notice shown when float targets are absent. labPage route test uses vi.stubEnv('DEV', false) to cover the production redirect and the null render.
- **End-to-end:** e2e/lab.spec.ts against the build, reusing the file walker from e2e/dev-scope.spec.ts: /lab ends on /, and no file under build/client contains any of the four prototype labels or the data-lab value. While writing it, run the same grep once over the dev output as a positive control to prove the strings are findable. Existing suites stay green with no new visual baselines.
- **Manual:** npm run dev with an EDM track from .debug-in. Per prototype, a checklist: bass motion visible on a steady bassline; kick hit; snare; hats; lead; one section change (use the readout to confirm each signal fired). Leave Tidepool Loom running 5 minutes. Exit criterion of S4: cycle all four prototypes 8 times with the console open and see no errors or too-many-contexts warnings (CI cannot see real context counts, as fakeThree replaces the renderer).
- **Non-functional:** size-limit --json on main and on the branch, delta under 1 kB gzip per entry, both recorded in the PR; PerformanceStats near 60 fps per prototype on the owner's desktop GPU.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | Tidepool fluid sim blows up, saturates or looks muddy, or float targets are unavailable | medium | medium | dt clamped once in LabCanvas, value clamps, dye decay, per-layer dye channels; notice instead of the sim when detectFloatTargets reports none; 5-minute manual soak |
| K2 | Raymarched Cathedral is too slow at full resolution or on laptops | medium | low | Render at reduced scale into a target and upscale; step cap from pickLabBudget |
| K3 | Lab code leaks into the production bundle through a static import | low | medium | DEV-guarded lazy import only; e2e marker grep over build/client; npm run size comparison |
| K4 | Shader-heavy prototypes push coverage under 95% | medium | medium | Keep logic in pure modules, GLSL as string constants, thin hooks; dispose-ledger tests per prototype |
| K5 | Pin Wall reads like the existing cubes grid | medium | low | Oblique camera, thin steel pins, relief rather than bars; it is a prototype, so the owner judges |
| K6 | A concept is judged on dead gated layers rather than its look | medium | medium | Dominant motion from ungated bands and phases (D12); LabSignals readout and per-AC checklist |
| K7 | Coverage and release cost is spent on code that is mostly deleted after the comparison | high | low | Accepted by D9/D11; keep prototypes small and logic in pure modules so promotion reuses most tests |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Lab shell, shared contracts and Mercury Foundry: Route stub with production redirect, LabPage switcher (shared Button) and LabSignals readout, keyed LabCanvas host mapping LabInstance onto SceneHandle with one layersReader.update() and one clamped dt per frame, LabSignals reader with shared flash cap, detectFloatTargets and pickLabBudget, dispose-ledger helper, e2e/lab.spec.ts with string markers and a positive control, size-limit before/after evidence, and the Mercury Foundry prototype as the first concept. |  | AC1, AC2, AC3, AC7, AC8, AC9 | C1, C2, C3, C4 | R1 | L | app/routes.ts, app/routes/labPage.tsx, app/features/visualizers-lab/LabPage.tsx, app/features/visualizers-lab/LabCanvas.tsx, app/features/visualizers-lab/core/, app/features/visualizers-lab/mercury-foundry/, e2e/lab.spec.ts |
| S2 | Pin Wall prototype: Add the Pin Wall concept: instanced pins, pure relief field and spring step, layer channels and section pattern swap, registered in the lab. | S1 | AC6, AC8 | C1, C2, C3 | R1 | M | app/features/visualizers-lab/pin-wall/, app/features/visualizers-lab/core/prototypes.ts |
| S3 | Subterranean Cathedral prototype: Add the raymarched Cathedral concept: fullscreen SDF shader at reduced render scale, tempo-locked travel, layer channels with flash-safe strobe, section architecture swap, registered in the lab. | S2 | AC4, AC8 | C1, C2, C3 | R1 | M | app/features/visualizers-lab/cathedral/, app/features/visualizers-lab/core/prototypes.ts |
| S4 | Tidepool Loom prototype: Add the Tidepool Loom concept: half-float ping-pong fluid with clamps, float-target notice fallback, layer forces, palette flip on section change, registered in the lab; 5-minute stability soak; then the lab exit check: cycle all four prototypes 8 times in npm run dev with no console errors or context warnings. | S3 | AC5, AC8 | C1, C2, C3 | R1 | L | app/features/visualizers-lab/tidepool-loom/, app/features/visualizers-lab/core/prototypes.ts |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | After viewing, which prototypes are promoted to full visualizers (with enhanced looks, cards and baselines), and which are deleted? | app owner | no |

## Critic pre-mortem

Passes: 1. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | high | C2 (LabPrototype.create(ctx {scene, camera, renderer, budget}) / LabInstance {update, resize, dispose}) does not match useThreeScene (app/hooks/useThreeScene.ts). The hook's SceneContext has no camera: the setup must RETURN a PerspectiveCamera in the SceneHandle, and a scene that needs its own pass order must supply handle.render. Cathedral (reduced-scale target then upscale, S3) and Tidepool (multi-pass ping-pong, S4) need to own render order and a render target, but C2 has no render() or camera hand-back. update() also receives milliseconds (delta/1000 is done in each existing scene, e.g. useTrioColorWaveScene.ts:268) while the plan talks in seconds (dt clamp 1/30), and resize() gets CSS pixels, not drawing-buffer size. C2 is frozen in S1 against Mercury only, the simplest consumer (standard material, plain renderer.render), so S3 and S4 will have to amend the frozen contract. | Changed C2: LabInstance returns its camera, takes dtSeconds, has optional render() and resize(w, h, pixelRatio); LabCanvas maps it onto SceneHandle and converts and clamps dt once. |
| F2 | medium | The host loop is specified as 'hub.update() once per frame, then readLabSignals' (O7 approach, LabCanvas component, C1). Layer values (bassline, kick, snare, hats, lead, dominant) only advance when AudioHubLayersReader.update() is called (app/features/audio/hub/layers/types.ts:61-65, layerReader.ts:159-161); that call updates the hub itself, and hub.update(now) is idempotent for the same time (audioHub.ts:154-176). A host that follows the plan literally and calls only hub.update() leaves every layer at 0 or stale, so all four prototypes would look unreactive on the layer channels. C1 also lists leadHue, which no hub or layer field supplies, and sectionAge, which has to be derived from section.changeCount. | Changed C1 and design: LabCanvas mounts useAudioHubLayers and calls layersReader.update() once per frame (covers hub.update); leadHue and sectionAge are defined derivations with unit tests. |
| F3 | medium | AC3 and the e2e grep key on 'LAB_PROTOTYPE_MARKER exported from LabPage'. The minifier mangles an exported identifier, so only the string VALUE survives in the build, and an exported constant nothing uses is tree-shaken out. Everything the spec checks can stay green while the lab leaks (a vacuous pass). The existing precedent, e2e/dev-scope.spec.ts:11, greps real runtime strings ('av.dev.scope', 'Visualizer probes'), not identifiers. The spec reading build/client is feasible (dev-scope.spec.ts does it), and no existing spec walks all routes or checks every route for a canvas: e2e/visualizers.ts derives routes from VISUALIZATIONS, so /lab is not picked up by deep-links or visual specs. | AC3 and e2e now grep rendered strings (four prototype labels and the data-lab value) with dev-scope.spec.ts's walker, plus a one-off positive control. |
| F4 | medium | The AC3 and success-metric claim 'npm run size shows growth no larger than the route stub (well under 1 kB gzip)' is not observable. .size-limit.json holds only absolute limits (entry 133 kB, total 410 kB, CSS 8.75 kB) and prints totals against them, with no delta. The brief lists current sizes as unknown. The route stub also adds to the manifest-*.js chunk, which counts in the 'Entry JS' budget, not only to 'Total JS'. | AC3 and metrics now use size-limit --json before and after with a per-entry delta under 1 kB gzip recorded in the PR. |
| F5 | medium | The switcher is specified as '4 aria-pressed buttons / real buttons'. eslint.config.js:44 bans a raw <button> in app/**/*.tsx (use Button from ~/components/ui) and bans color literals in className (:72-77). UI_GUARD_EXEMPT (:81) exempts only app/features/dev-scope/**, not the lab. S1 would fail `npm run lint` on the first pass. Also, O7 says to reuse the software detection from 'bass-ink/renderBudget.ts', but that file only re-exports isSoftwareRenderer from ~/lib/three/renderBudget, so a lab-to-bass-ink import would create a needless cross-feature dependency. | Switcher uses Button from ~/components/ui with design tokens; software detection imported from ~/lib/three/renderBudget. |
| F6 | medium | Photosensitivity safety is specified only for the Cathedral kick strobe ('no full-frame white flashes above 3 Hz'). Other prototypes have the same hazards with no rule: Tidepool section flush and palette flip plus kick shockwave, Pin Wall snare scan sweeping all tips plus a retract, Mercury kick scale punch, snare seams and hats sparkle, Cathedral snare fissures. The repo already has the rule and implementation for this: bass-ink/brightnessGovernor.ts ('no more than maxPerSecond global flashes'). Unit tests are listed for the Cathedral strobe only. The lab runs on real EDM at 128 BPM and above for the owner, and promotion later inherits whatever is built. | Added AC9 and a shared flash cap (3 per second) in readLabSignals that every prototype uses, with a unit test. |
| F7 | medium | The Tidepool low-tier fallback is not implementable as written. pickLabBudget takes {isSoftware, floatRT} (C3), but nothing in the repo or the plan detects float render-target support: app/lib/three/renderBudget.ts has only isSoftwareRenderer and rendererContext, and no component owns an EXT_color_buffer_float or half-float probe. K1 offers an 'UnsignedByte low-tier fallback', but the sim stores signed velocity and height, which an 8-bit unsigned target cannot hold without an encode/decode step the plan never mentions. The design text also contradicts itself (half-float at 256 grid, then '128 and 8 on software or without float targets', which still assumes a float target). Hidden-tab frame gaps (rAF pause, then a huge delta) are clamped only for Tidepool, while Pin Wall springs and the signal envelopes are not. | Added detectFloatTargets to C3 with a unit test; no-float behaviour is a Tidepool notice, no 8-bit encoding; dt clamp moved to LabCanvas for all prototypes. |
| F8 | medium | Contracts are frozen before their dependents exist. S1 freezes C1, C2 and C3 on one consumer (Mercury). C3 names all four concepts' budget fields (cathedral {renderScale, steps}, tidepool {grid, jacobi}, pinWall {pins}, mercury {detail}) and C1 fixes the signal set before S2-S4 are designed, so each later slice will amend 'frozen' shared files. S2, S3 and S4 all list app/features/visualizers-lab/core/prototypes.ts as a draft path (and implicitly C3), so any parallel run would conflict. S1 is also the largest slice by content (route, host, three contracts, helper, e2e, size evidence, one prototype) yet is sized M. AC2's 'one live context' is only proven under fakeThree (app/test/fakeThree.ts replaces WebGLRenderer), so the dispose-ledger tests check the plan's own calls, not real context count. | C1-C3 are additive-only until S4 merges; each concept owns its budget type; S2, S3, S4 run serially; S1 resized to L; 8-cycle console check is S4's exit criterion. |
| F9 | medium | The goal is a fair visual comparison on real EDM, but AC4-AC7 are verified only by eye, with no procedure and nothing to separate 'the prototype is weak' from 'the signal was gated off'. Hub layers are salience-gated and read 0 until a layer clearly stands out from its own history (layers/types.ts:13-23); lead is a heuristic that 'must never drive a primary pulse' (:25-26). Success metric 1 wants bassline/bass/tempo as the dominant motion, but a steady sustained bassline can read near 0 on the gated bassline layer. The owner could reject a concept because of the gate, not the look. | D12: dominant motion from ungated bands and phases, gated layers as accents; added a LabSignals readout and a per-AC manual checklist. |
| F10 | low | Two unexamined consequences of D9 and D10. (1) Merging throwaway code to main means each prototype must reach the 95% coverage gate and the PR ships as app/** (a 'docs', 'test' or 'ci' title is rejected by the version check, AGENTS.md 'Versioning and releases'), so it is a feat/minor bump and a production deploy that carries the route stub. The L-sized coverage work goes into code that is mostly deleted afterwards. (2) The labPage unit test of the clientLoader redirect: vitest runs with import.meta.env.DEV true, so the production branch is unreachable unless the test stubs it (vi.stubEnv('DEV', false)). The O5 wording 'default export is const Lab = ... : null' would also put a null default export on the route in production. | D11 records the accepted coverage and feat-version cost; route test uses vi.stubEnv; default export is always a component. |

## Hand-off

A wf-build draft DAG with 4 task(s) and 4 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `405bcc71ee99d789`).
