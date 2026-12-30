# Cat visualizer concepts for the lab
> wf-plan plan `lab-cat-visualizers` revision 1 | status **final** | lane full | risk R2 | base 5463275b9e7e | updated 2026-12-30T18:59:42.338Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Request

> I want to create some more visualizations in the lab, these ones specifically centered around cats. Come up with 3 or 4 different concepts for me, and then I want to implement POCs in the lab

## Problem

The lab holds only two prototypes, neither with a character or subject. The owner wants cat-themed concepts to compare on real music before deciding whether any deserves promotion to a full visualizer.

**Users:** The app owner, judging concepts in the dev-only lab with their own tracks on a real GPU

**Evidence:**
- app/features/visualizers-lab/core/prototypes.ts registers only tidepool-loom and mercury-foundry
- The context brief found no cat-related code, models or docs in the repository
- docs/plans/visualizer-lab/outcome.md: the owner judges prototypes and promotes them through separate plans

## Goals

- Four playable cat POCs in the lab switcher: Night Eyes, Liquid Cat, Alley Choir and Yarn Chase
- Each reads as cats at a glance and has its own distinct link between music and motion
- Stylish visuals first, with humor coming from how the cats move
- Each POC can be tuned by eye with a few live sliders in the lab
- Each POC is good enough to judge for promotion and cheap enough to delete

## Non-goals

- Routes, landing cards, full visualizer settings (saved values, enhanced look), card images or visual baselines for any cat concept
- Sliders for Tidepool Loom or Mercury Foundry
- Downloaded models, textures or other third-party assets
- Realistic fur or anatomy
- Promoting a concept, or changing how Tidepool Loom, Mercury Foundry or any shipped visualizer looks or is wired
- Changes to audio analysis, the rhythm tracker, HubSignals or the SetDirector rules and tuning

## Success metrics

- The owner can pick a promotion order after playing the same tracks through all four
- The owner names each scene as cats, and each main reaction as musical, without being told

## Constraints

- Each concept implements LabPrototype and LabInstance (core/labTypes.ts) and is registered in core/prototypes.ts
- The lab stays dev-only: no static production import, and knownViolations stays empty
- Dominant motion comes from sub, bass, beatPhase, barPhase or beatPosition; gated layers are accents and lead never drives the main pulse
- Scene-wide brightness changes only through signals.flash
- No allocation in update(); everything disposeScene does not reach is freed in dispose()
- Lab code, shader strings in .ts files included, counts toward the 95 percent coverage gate
- three.js stays at r186 and no dependency is added
- No imports across visualizer folders; shared code moves to a shared place

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | the dev server at /lab with an audio source | the owner uses the switcher or opens ?p= with the id of a merged cat POC (night-eyes, alley-choir, yarn-chase or liquid-cat) | that POC renders in one canvas with no page or console errors, and the two existing prototypes still work |
| AC2 | Night Eyes is playing | bass rises, beats pass, and a shape change starts (a drop or a song change, as in bass ink) | pupils widen with bass, blinks travel through the pairs in time with the beat, and at the shape change every pair turns to the camera, then drifts away again |
| AC3 | Liquid Cat is playing | bass rises, beats pass, hats play, and a shape change starts | the body sags and spreads with bass, jiggles on each beat in proportion to the bass, shows fine ripples on hats, and reforms into another of four poses (loaf, sit, stretch, curl), with ears and tail recognizable in each settled pose |
| AC4 | Alley Choir is playing | different parts of the music are active | each cat's mouth and chest follow its own assigned signal, tails sway once every four beats, ears flick on hats, and a cat whose signal is silent still sways and hums with a small beat-timed mouth movement |
| AC5 | Yarn Chase is playing | bass and hats play, a kick lands, a build raises the tension, and a shape change starts | the thread carries big slow waves from bass and fine jitter from hats, a paw bats it on the kick, the tangle grows with the build tension, the thread winds back into a ball at the shape change, and a cat (eyes, ears and a paw that tracks the thread) stays visible and moving even without kicks |
| AC6 | any cat POC with music that is steady, silent, has no tempo lock, or gains or loses the lock | it runs for 30 seconds | it keeps moving calmly, with no frozen scene, jump or non-finite value |
| AC7 | any cat POC with kicks faster than three per second | scene-wide brightness is computed | it changes only through signals.flash, and kick or snare accents stay local |
| AC8 | any cat POC | it is resized, or switched away from and back repeatedly | the view fits the canvas, every GPU resource it created is released, and no WebGL context warning appears |
| AC9 | a production build | the build checks and lab e2e spec run | no cat POC code or label is in the output, /lab redirects home, and format, lint, typecheck, coverage, build and size all pass |
| AC10 | a cat POC is merged | the owner opens its note in docs/plans/lab-cat-visualizers | it says what to watch for, which signal drives what, the slider defaults, and leaves a place for chosen slider values and the verdict |
| AC11 | a cat POC is open in the lab | the owner moves one of its sliders or presses reset | the scene changes on the next frame without being rebuilt, reset restores the defaults, values survive switching to another prototype and back, and prototypes without sliders show no panel and behave as before |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | Which concepts are built? | Night Eyes, Liquid Cat, Alley Choir and Yarn Chase | user | The user picked all four proposed concepts |
| D2 | What mood do they share? | Stylish, a little funny | user | Selected in round 1 |
| D3 | How are the cats made? | All in code, with shapes and shaders only | user | Selected in round 1; avoids licenses and rigs |
| D4 | Where do the POCs plug in? | The existing LabPrototype contract and LAB_PROTOTYPES registry, one folder per concept | repo-fact | core/labTypes.ts and core/prototypes.ts |
| D5 | What triggers the big moments (eyes turning, yarn winding up, a new Liquid Cat pose)? | The same logic as bass ink's shape changes: a SetDirector transition, which starts on a drop or shortly after a song change | user | Round 3. HubSignals.sectionCount is only a song-change counter, so it could not serve alone |
| D6 | Is the framing right? | Yes, plus live sliders in the lab for each cat POC | user | Round 2; the lab has no controls today, so this adds a shared piece |
| D7 | What shapes the yarn thread? | Waves driven by bass and hats, not the raw waveform | user | Round 2; HubSignals stays unchanged |
| D8 | How is the work delivered? | One PR per concept; the shared slider support ships in the first one | user | Round 2 chose one PR per concept; bundling the slider support with the first concept is the planner's reading |
| D9 | Are slider values kept? | Kept per prototype while the lab page is open; a page reload resets them | planner assumption (confirm) | The owner compares by switching, so tuning must survive a switch; keepers are written into the note and the code defaults |
| D10 | How much of bass ink's shape-change logic is broken out? | The decision logic is already shared (SetDirector and EnergyTracker, used by bass ink and cubes). A small shared ShapeChanges class adds the wiring around them for the lab; bass ink and cubes keep their own wiring | planner assumption (confirm) | The user asked to break it out if it makes sense. Rewiring two shipped visualizers would add regression risk for a few saved lines |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | Draw three cats as 2D SDF shaders on a shared fullscreen quad (Yarn Chase adds a ribbon thread), with optional range sliders built from existing UI pieces. | 4 | 4 | 3 | 3 | 5 | yes | 3.75 |
| O2 | robust | Four self-contained cats, each using the simplest suitable rendering, with pure tested signal mappers and a typed, optional slider contract. | 3 | 4 | 2 | 4 | 5 | yes | 3.4 |
| O3 | experience | Four code-drawn cats, each using the renderer that keeps it most readable, tuned through a small lab-specific slider panel that stays out of the picture. | 4 | 3 | 2 | 5 | 5 | yes | 3.6 |
| **O4** (chosen) | hybrid | O3's distinct look per cat and hideable slider panel, on O2's tested pure motion helpers, with O1's optional update argument so existing prototypes and specs need no edits. | 5 | 4 | 2 | 5 | 5 | yes | 4.15 |

## Decision

**O4**: O3's distinct look per cat and hideable slider panel, on O2's tested pure motion helpers, with O1's optional update argument so existing prototypes and specs need no edits.

O4 keeps O3's distinct looks, which make the comparison worthwhile, and O2's pure tested motion code. The optional update argument from O1 avoids editing existing specs, and a perspective camera respects LabInstance, which O2's orthographic camera did not. The extra effort over O1 buys four visibly different concepts instead of four flat shader quads.

**Approach:**
- Lab host: optional LabPrototype.controls and an optional third update argument carrying slider values and the shape-change state; slider values are kept per prototype; LabControls reuses ControlInput and SettingRow with Reset and Hide
- Shape changes: a small shared ShapeChanges class wires the existing EnergyTracker and SetDirector, as bass ink does
- Shared cat code stays small: pure motion helpers in core/cat, and a perspective camera fit
- Night Eyes: instanced quads with SDF eyes, with blink and pupil values computed on the CPU
- Alley Choir: flat ShapeGeometry silhouettes moved by transforms
- Yarn Chase: one preallocated ribbon shaped in the vertex shader, plus a silhouette cat with a paw
- Liquid Cat: one quad with a smooth-union 2D SDF, given a glossy look by deriving a normal from the distance field

## Design

Each cat is a LabPrototype in its own folder: a pure signal mapper (HubSignals, dt, slider params and shape-change state in, a preallocated values object out), a scene factory that writes those values to uniforms, attributes and transforms, and a controls constant. The lab host gains two optional inputs for prototypes: slider values and the shape-change state, which comes from the same EnergyTracker and SetDirector bass ink uses. All beat-timed motion reads beatPosition, which never goes backwards, rather than beatPhase or barPhase, which can jump when the tempo lock changes. NIGHT EYES: instanced quads, one per cat, placed by seed at varied depths and sizes; the shader draws a faint eared head, two irises and slit pupils. Pupil size and blink openness per pair are computed on the CPU into a preallocated instance attribute, so the tested numbers are the drawn ones. Pupils follow smoothed max(sub, bass); a blink front crosses the crowd once per beat; a shape change drives a turn-to-camera envelope of about two seconds; one cat always blinks late. LIQUID CAT: one camera-facing quad with a 2D distance field of smooth-joined primitives; loaf, sit, stretch and curl are four parameter tables, matching the four formations SetDirector picks among, and a transition eases to its next formation. Bass sags and widens the base, a jiggle on each beat scales with bass, hats add small ripples masked off the ears and tail, and a normal derived from the field gives the glossy shading. ALLEY CHOIR: five flat silhouettes on a fence before a large moon, big to small, sing sub, bass, snare, lead and hats; mouth and chest follow the signal over a small beat-timed hum, tails sway once every four beats, ears flick on hats, and all hop slightly on a kick. YARN CHASE: a silhouette cat with glowing eyes sits behind one ribbon of fixed segment count, its eyes and idle paw tracking the thread. The ribbon's vertex shader blends a spiral ball with a loose path; bass adds travelling waves, hats add jitter, build tension raises the tangle, a kick swings the paw and dents the thread locally, and a shape change winds the ball up and lets it unravel.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| useLabParams | Slider values kept per prototype id in LabPage state, with setValue, reset and a latest-value ref | app/features/visualizers-lab/useLabParams.ts |
| LabControls | Top-right panel of sliders with current values, Reset and Hide/Show; renders nothing without controls | app/features/visualizers-lab/LabControls.tsx |
| LabCanvas change | Steps ShapeChanges from a REACTION_ANALYSER tap and the rhythm tracker's state, and passes one reused LabFrame as the third update argument | app/features/visualizers-lab/LabCanvas.tsx |
| ShapeChanges | Owns an EnergyTracker, a SetDirector and their clamped clock; exposes the cue and seconds since the latest transition | app/features/visualizers/shared/reactions/shapeChanges.ts |
| Cat motion helpers | Transition envelope, beat jiggle, idle sway, perspective fit distance; reuses followLevel from energyEnvelope.ts | app/features/visualizers-lab/core/cat/catMotion.ts |
| Night Eyes | Concept 1 | app/features/visualizers-lab/night-eyes/ |
| Alley Choir | Concept 2 | app/features/visualizers-lab/alley-choir/ |
| Yarn Chase | Concept 3 | app/features/visualizers-lab/yarn-chase/ |
| Liquid Cat | Concept 4 | app/features/visualizers-lab/liquid-cat/ |
| Concept notes | What to watch for, signal map, sliders, chosen values, verdict; one file each so PRs do not conflict | docs/plans/lab-cat-visualizers/ |

### Contracts (freeze before dependent work)

- **C1 Lab prototype inputs** (TypeScript interface): LabPrototype gains `readonly controls?: readonly RangeControl[]` (a module-level constant). LabInstance.update becomes `update(signals: Readonly<HubSignals>, dtSeconds: number, frame?: Readonly<LabFrame>): void`, where LabFrame is `{ params: Readonly<Record<string, number>>; shape: Readonly<ShapeChangeState> }`, one object reused every frame. LabCanvasProps gains `paramsRef?`. A cat uses its slider defaults and a resting shape state when frame is absent, so existing prototypes and specs need no edits. A slider change never remounts the canvas.
- **C2 Cat motion helpers** (TypeScript module): Pure functions with no three.js scene access: transitionEnvelope(ageSeconds, attack, hold, release) returning 0..1, and 0 before the first transition; beatJiggle(beatPosition, amount); idleSway(time, seed); fitDistance(width, height, fov, aspect). All return finite values for non-finite input.
- **C3 ShapeChanges** (TypeScript class): `step(bassLevel: number, rhythm: ReactionRhythm, dtSeconds: number): Readonly<ShapeChangeState>` and `resetSource()`, which resets only the energy, as cubes does. ShapeChangeState is `{ cue: Readonly<DirectorCue>; transitionAge: number }`, with transitionAge at SIGNAL_NEVER before the first transition. It uses the default reactionConfig, so its transitions match bass ink's for the same input.

### UX

Prototype ids: night-eyes, liquid-cat, alley-choir, yarn-chase. Three sliders each: Night Eyes (cats, pupil reach, blink amount); Liquid Cat (sag, ripple, gloss); Alley Choir (mouth, chest, sway); Yarn Chase (wave, jitter, tangle). The cat count slider changes the drawn instance count up to a fixed maximum, so nothing is rebuilt. The panel sits top right, clear of the switcher and readout, and can be hidden for clean viewing.

### Accessibility

Sliders use the shared labelled Range and Button. Brightness across the whole scene moves only with signals.flash. In Night Eyes, the lit iris area is compensated as pupils widen and at most a quarter of the pairs may be closed at once, so the crowd never pulses as one light.

### Security and privacy

No new data, network access, assets or dependencies.

### Observability

The existing lab readout shows each signal, which separates a quiet signal from a broken reaction.

### Rollout and rollback

Dev-only at every step. Four PRs titled feat(lab), merged in order: sliders with Night Eyes, then Alley Choir, Yarn Chase and Liquid Cat. Rollback is removing the folder, its registry line, its e2e marker and its note. Work starts from origin/main in a separate worktree with its own npm ci, because the main checkout has unrelated uncommitted audio changes.

## Test strategy

- **Unit:** Pure mappers and motion helpers: response direction and bounds, frame-rate independence, silence, steady bass, lock gained and lost, a barPhase jump, long beatPosition and shape changes. ShapeChanges: a bass cut and return starts a transition, a song change starts one, steady music starts none, and it matches a directly wired EnergyTracker and SetDirector on the same input. Night Eyes asserts closed-pair share and total lit area on the instance attribute it draws. Fast kicks must not change any scene-wide brightness value.
- **Integration:** Per prototype with app/test/labThree.ts: create, run frames, resize, tear down, and expect no undisposed GPU objects, including on the low tier. LabPage and LabControls in jsdom: a slider reaches the next update without a remount, reset restores defaults, values survive a switch and return, and no panel appears without controls.
- **End-to-end:** Add each label to LAB_MARKERS in e2e/lab.spec.ts so the production build is checked. The suite runs against the production build, so it cannot render the POCs.
- **Manual:** Merge gate for every PR, run by whoever builds the slice in npm run dev on a real GPU and confirmed by the owner. Play a steady four-on-the-floor track, a track with a breakdown and drop, and a quiet one; check each acceptance reaction, including one drop; move every slider; resize to a narrow window; switch prototypes ten times. Attach a screenshot of the cat and a note of a clean console (no shader errors or WebGL context warnings) to the PR. For Night Eyes, also check for flashing at the maximum cat count and a fast tempo.
- **Non-functional:** No allocation in update(). Watch the frame rate in the browser's performance tools at pixel ratio 2; the low tier uses fewer cats, segments and shader steps.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | A silhouette does not read as a cat, above all Liquid Cat between poses | medium | high | Get the still poses right before adding motion; keep ears and tail crisp, morphs short and holds long |
| K2 | Shaders fail to compile or look wrong while unit tests pass, because node tests never run them | medium | medium | The manual dev check on a real GPU is required in every PR |
| K3 | Gated signals leave some choir cats or the paw idle for long stretches | medium | medium | The hum, the tracking paw and eyes, sway and thread waves all run on ungated signals |
| K4 | Many glowing eyes changing together act as a scene-wide flash | medium | high | Compensate lit area, stagger blinks, compute both on the CPU so tests cover the drawn values, and check by eye at the maximum count |
| K5 | The four PRs conflict in the registry and e2e marker list | medium | low | Merge in order; keep one note file per concept |
| K6 | A steady track with no drop or song change never shows the big moments | medium | medium | This matches bass ink by the owner's choice; beat and bass motion carry such tracks, and judging uses a track with a breakdown and drop |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Lab host: sliders and shape changes: Prototypes can declare range sliders and receive bass ink's shape-change state each frame, with existing prototypes unchanged; ships in PR 1 |  | AC11 | C1, C3 | R2 | M | app/features/visualizers/shared/reactions/shapeChanges.ts, app/features/visualizers-lab/core/labTypes.ts, app/features/visualizers-lab/useLabParams.ts, app/features/visualizers-lab/LabControls.tsx, app/features/visualizers-lab/LabCanvas.tsx, app/features/visualizers-lab/LabPage.tsx |
| S2 | Night Eyes: The first cat POC and the shared motion helpers, playable in the lab with sliders and a concept note; completes PR 1 | S1 | AC1, AC2, AC6, AC7, AC8, AC9, AC10, AC11 | C1, C2, C3 | R1 | M | app/features/visualizers-lab/core/cat/catMotion.ts, app/features/visualizers-lab/night-eyes/, app/features/visualizers-lab/core/prototypes.ts, e2e/lab.spec.ts, docs/plans/lab-cat-visualizers/night-eyes.md |
| S3 | Alley Choir: Five silhouette singers, playable with sliders and a concept note; PR 2 | S2 | AC1, AC4, AC6, AC7, AC8, AC9, AC10, AC11 | C1, C2 | R1 | M | app/features/visualizers-lab/alley-choir/, app/features/visualizers-lab/core/prototypes.ts, e2e/lab.spec.ts, docs/plans/lab-cat-visualizers/alley-choir.md |
| S4 | Yarn Chase: Reactive thread, a watching cat with a paw, and ball wind-up, playable with sliders and a concept note; PR 3 | S3 | AC1, AC5, AC6, AC7, AC8, AC9, AC10, AC11 | C1, C2, C3 | R1 | M | app/features/visualizers-lab/yarn-chase/, app/features/visualizers-lab/core/prototypes.ts, e2e/lab.spec.ts, docs/plans/lab-cat-visualizers/yarn-chase.md |
| S5 | Liquid Cat: Four readable still poses first, then sag, jiggle, ripple and morphs, playable with sliders and a concept note; PR 4 | S4 | AC1, AC3, AC6, AC7, AC8, AC9, AC10, AC11 | C1, C2, C3 | R1 | L | app/features/visualizers-lab/liquid-cat/, app/features/visualizers-lab/core/prototypes.ts, e2e/lab.spec.ts, docs/plans/lab-cat-visualizers/liquid-cat.md |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | Which cats, if any, are promoted to full visualizers? | App owner, after playing all four | no |
| Q2 | Should cat motion respect the reduced-motion setting? No lab prototype does today. | App owner, at promotion | no |

## Critic pre-mortem

Passes: 1. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | high | D5 treats sectionCount as a stand-in for a drop or section change. It is the song-change counter (hubSignalTypes.ts; hubSignals.ts takes snapshot.section.changeCount, which is RhythmState.songChangeCount). rhythmAnalyzer.ts raises it on source or silence resets and on timbre or tempo boundaries, where a chorus can trigger it only as a false alarm. Within one track it may never fire, or fire unpredictably. AC2 (all pairs turn to camera), AC5 (thread winds into a ball) and part of AC3 are headline reactions the owner would rarely or never see, including on the manual test track 'bass-heavy with section changes'. Unit tests that fake sectionCount would still pass. | Fixed. The user chose bass ink's shape-change logic (D5). ShapeChanges (C3) wires the shared SetDirector, so drops within a track trigger AC2, AC3 and AC5; song changes do too. |
| F2 | high | Liquid Cat has no beat-locked motion. Its drivers are bass level (sag), gated hats (ripples) and a morph every 32 beats (16 s at 120 BPM). sub and bass are lightly smoothed levels that stay up on a steady bassline, so on a steady loud track the cat is likely to sit sagged and nearly still. This works against success metric 2 ('each main reaction as musical') and AC6 ('keeps moving calmly'). AC3 never asks for any reaction to the beat. | Fixed. AC3 and the design add a jiggle on each beat scaled by bass. |
| F3 | medium | beatPhase and barPhase are not continuous. hubSignals.ts switches them between fract(beatPosition) and the tracker's values when lock or meter is gained or lost, and a downbeat correction can move barPhase. The Night Eyes blink front (beatPhase) and the tail and body sway of Alley Choir (barPhase) would snap or double-fire, against AC6 'no jump'. C2's follower is a level follower and does not cover wrapping phases. | Fixed. Beat-timed motion reads beatPosition only; lock changes and a barPhase jump are tested. |
| F4 | medium | C2 phraseIndex = floor(beatPosition / 32) counts from when the reader started (each mount or switch), and hubSignals.ts pulls beatPosition only toward the beat phase, never the bar. Liquid Cat's 'new phrase' morph (AC3) will usually start on an arbitrary beat of an arbitrary bar and look unrelated to the music. | Fixed. Phrase counting is gone; poses change on SetDirector transitions. |
| F5 | medium | Yarn Chase's only stated cat element is a silhouette paw that acts on the gated kickStrength. The rest is thread and ball. K3's mitigation keeps the thread waving but does nothing for the paw, so on parts with no detected kick the scene may not read as cats (goal 2, success metric 2). | Fixed. AC5 requires a visible cat whose eyes and paw track the thread without kicks. |
| F6 | medium | Alley Choir gives three of its five singers gated signals (snare, lead, hats), which read 0 on steady parts, and no singer gets the kick. K3 is rated high likelihood, but breathing and sway do not open mouths, so the owner may judge a choir with most mouths shut. | Fixed. AC4 adds a beat-timed hum under each singer's signal, and the design adds a hop on kicks. |
| F7 | medium | K4 (high impact) and the test strategy promise unit assertions on the closed-pair share and total lit area, but the design does not say where per-pair blink openness and iris compensation are computed. With a mapper that writes uniforms over instanced quads, they would naturally live in the shader, which node tests never run (K2). A TypeScript copy of the maths could pass while the rendered crowd pulses. | Fixed. Blink and pupil values are computed on the CPU into the drawn instance attribute, with a manual flash check. |
| F8 | medium | AC1 'no page or console errors', AC8 'no WebGL context warning' and shader compilation have no automated check, because e2e runs on the production build and unit tests use a fake renderer. The manual real-GPU check is 'required in every PR', but the plan does not say who runs it or what evidence a PR must carry, so a broken shader can be merged with all gates green. | Fixed. The dev check is a merge gate with an owner, a screenshot and a console note in each PR. |
| F9 | low | S2 to S5 each list AC1 and AC10, but AC1 names all four ids and AC10 starts 'given all four POCs are merged'. PRs 1 to 3 cannot satisfy them as written. | Fixed. AC1 and AC10 are phrased per merged POC. |
| F10 | low | D9 drops slider values on every prototype switch or reload, while the owner compares cats by switching and 'chosen defaults are written into code'. With only Reset and Hide in the panel, tuning has to be noted by hand before each switch. | Fixed. Values are kept per prototype while the page is open, and notes have a place for chosen values. |

## Hand-off

A wf-build draft DAG with 5 task(s) and 3 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `12d3a07fe03253db`).
