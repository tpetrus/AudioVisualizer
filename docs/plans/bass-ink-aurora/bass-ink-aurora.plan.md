# Aurora effect for bass-ink
> wf-plan plan `bass-ink-aurora` revision 2 | status **final** | lane full | risk R1 | base 3ef0b06cde86 | updated 2026-12-04T18:18:37.066Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Request

> I want to add an aurora, like the northern lights, effect to the bass-ink visualization.  The intent is to add more depth and interest to the visualization. We should brainstorm the best ways to work with the data we have to make it obvious, but subtle enough that it doesnt take away from the bass-ink itself.

## Problem

Bass-ink renders an additive ink cloud on a flat black background, so the scene has no sense of depth or atmosphere beyond the cloud itself. The user wants a northern-lights style aurora behind the ink that adds depth and interest, reacts visibly to the music, yet stays subordinate to the bass-driven ink.

**Users:** Viewers watching bass-ink in the standard look; Viewers using the enhanced graphics look on capable hardware; Visitors browsing the landing page, who see the bass-ink card image

**Evidence:**
- useBassInkScene.ts:109 sets a solid black scene.background; the only scene content is cloud, core, dust and spray (:262)
- bassInkPost.ts composer is trails, light ceiling, bloom (threshold 0.55) and output; the enhanced look adds passes via setExtraPasses (:128)
- docs/agents/audio-presentation-audit.md:44-61: bass-ink already pulses on steady bass, so a second bass pulse would compete
- HubLayers (app/features/audio/hub/layers/types.ts:27-50) expose slow mid, high, lead and brightness signals suited to shaping, not primary pulses

## Goals

- Add an aurora curtain layer behind the bass-ink cloud that adds visible depth and atmosphere
- Make the aurora clearly music-reactive through mid/high energy and slow phrase-level motion, distinct from the ink's bass reaction
- Keep the ink the focal point: the aurora is dimmer, slower and lower contrast than the ink and does not trigger bloom on its own
- Offer the aurora as a bass-ink setting, on by default, in both the standard and enhanced looks, with a richer version in the enhanced look
- Update the landing card image for bass-ink to show the aurora

## Non-goals

- Changing how the ink cloud, dust, spray or core react to bass
- Adding aurora to any other visualizer or making a shared app-wide sky system
- Changing the audio hub, rhythm tracker or any signal computation
- Adding user-tunable aurora parameters beyond an on/off toggle
- Upgrading three.js or adding a dependency

## Success metrics

- In side-by-side dev viewing on a few tracks, the aurora is noticed within seconds and its motion visibly changes between quiet and busy mid/high passages
- The ink remains the brightest and fastest-moving element in every sampled frame; the aurora alone and under the ink stays below the active look's bloom threshold after the grade
- No measurable frame-time regression in the standard look (PerformanceStats within noise), no enhanced-level step-down caused by the aurora, and no new per-frame allocations
- size-limit and Lighthouse budgets pass without loosening

## Constraints

- Named exports only; logic in classes and pure functions outside React; per-frame values via refs (AGENTS.md rules 1-3)
- No allocation per frame; every GPU resource disposed by its owner (rules 4-5)
- three.js r186 pinned; no new dependencies
- Must render without the composer when the software renderer is used (bassInkPost.ts:86-88)
- Must not add a second bass-driven pulse (audit doc)
- Coverage stays at or above 95%; specs beside files
- JS bundle under 395.5 kB gzip; Lighthouse performance at least 0.9
- Settings panel change requires regenerating the bassink settings-panel visual baseline via the Update visual snapshots workflow

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | bass-ink open with the aurora setting on (the default), on a real GPU | audio plays and the camera orbits or the viewer drags the view | the aurora stays behind the ink cloud at every camera angle, never occludes it, and is below the active look's bloom threshold after grading, with the centre masked so the ink does not visibly bloom more (manual check with debug:viz shots; the cap value is unit-tested against both thresholds) |
| AC2 | the aurora is visible | mid/high energy rises and falls across a track | the aurora's brightness and/or motion change measurably with that energy (unit-tested mapping from hub signals to aurora uniforms), while a steady bass-only input leaves the aurora near its resting state |
| AC3 | the aurora is visible | bars pass | the aurora drifts slowly with bar or phrase phase rather than flashing on individual beats |
| AC4 | bass-ink's control panel | the viewer unchecks the aurora setting | the aurora disappears immediately, the scene looks as it did before this feature, and re-checking brings it back without a reload |
| AC5 | the enhanced graphics look is active | the aurora is on | the rich aurora variant (more layers and a ray octave) is shown, its layer or octave count steps down with the enhanced level, and when the enhanced look is off or fails it returns to the standard variant (variant selection unit-tested; visuals checked manually on a GPU) |
| AC6 | the software renderer (composer skipped) | bass-ink renders with the aurora on | the scene still renders one canvas with the aurora and the e2e suite passes with no console errors or WebGL-context warnings |
| AC7 | the user leaves bass-ink or StrictMode double-mounts | the scene is torn down | all aurora geometries, materials and textures are disposed and no per-frame allocations were introduced |
| AC8 | the landing page | it loads | the bass-ink card image shows the aurora, recaptured with cards:capture and regenerated with npm run images |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | Always on or a setting? | A bass-ink control-panel setting, on by default | user | Viewers can return to the plain ink. |
| D2 | What drives the aurora? | Mid/high energy plus slow bar/phrase phase; the ink keeps ownership of the bass | user | Complements the ink rather than duplicating its bass pulse. |
| D3 | Colour source? | Muted, desaturated tints derived from the bass-ink palette | user | Reads as one scene with the ink. |
| D4 | Landing card image? | Recapture the bass-ink card to show the aurora | user | Card matches what viewers see. |
| D5 | Standard look, enhanced look or both? | Both: a standard aurora, and a richer variant in the enhanced graphics look | user | Confirmed at the framing checkpoint: both looks, enhanced richer. |
| D6 | How is the aurora drawn relative to the ink? | A separate curtain group parented to the camera, screen-aligned planes at increasing distance, renderOrder -1, depthWrite off, so it stays behind the orbiting cloud at every angle | repo-fact | Camera orbits the cloud and three.js sorts transparent objects by depth (critic F6); scene.background is black (useBassInkScene.ts:109). |
| D7 | Can the aurora rely on the composer? | No; the software renderer skips it, so the aurora must be visible from the mesh alone | repo-fact | bassInkPost.ts:86-88. |
| D8 | Intensity slider? | No; on/off only, subtlety tuned in config | user | Keeps the panel lean. |
| D9 | Which hub signal feeds the aurora's mid/high energy? | hub snapshot.bands mid and high bands (refreshed every frame in both Focused and full-spectrum modes), normalised by a slow adaptive peak in mapAurora, with a free-running drift so the resting aurora is never static | user | Confirmed by the user at the end of planning. HubLayers mid/high are updated only when Focused is on and are salience-gated to 0 on steady material (critic F2); raw bands avoid both. |
| D10 | How does the aurora follow phrase phase? | From snapshot.beat.barPhase when locked, slew-limited, falling back to free-running time when unlocked; section change is derived from section.changeCount | repo-fact | No phrasePhase or sectionChanged field exists (critic F1); barPhase is undefined when unlocked. |
| D11 | Where is the enhanced variant switched? | In useBassInkScene after updateEnhanced: curtain.setVariant(enhancedLook?.enabled ? 'rich' : 'standard'), idempotent; bassInkEnhanced.ts is not touched | repo-fact | bassInkEnhanced is lazily loaded and knows nothing of the scene's meshes (critic F3). |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | One self-contained AuroraCurtain class (a single fullscreen-ish ShaderMaterial mesh added before the cloud, depth off) driven by a pure hub-to-uniforms mapper, with a 'layers' count switch for the enhanced look and one new 'Aurora' checkbox. | 5 | 4 | 4 | 3 | 5 | yes | 4.25 |
| O2 | robust | A pure auroraSignals mapper turns hub mid/high/phase signals into a preallocated uniform struct that drives an owned AuroraCurtain mesh (added before the cloud, depth off, capped luminance below bloom), with an enhanced variant that scales layers by render scale. | 5 | 4 | 3 | 3 | 5 | yes | 4.05 |
| O3 | experience | A two-layer additive curtain mesh behind the ink, shaped by slow mid/high energy and bar/phrase phase, tinted from the desaturated palette, with parallax against the camera orbit and eased fades on toggle and song change. | 4 | 3 | 3 | 5 | 5 | yes | 3.8 |
| O4 | contrarian | Drop the world-space curtain mesh: draw the aurora as one fullscreen-quad fragment shader (a screen-space sky band) added first with depth off, using a tiny 2D noise ribbon function, so the same single draw serves standard and enhanced (more octaves) and needs no composer. | 4 | 4 | 4 | 2 | 5 | yes | 3.8 |
| **O5** (chosen) | hybrid | O2's structure (pure mapper, shader-enforced luminance cap, bass excluded, single owner) combined with O3's viewer mapping (layered world-space curtains with camera parallax, breathing slew, mid to height, high to fold ripple, phrase-phase sway, centre mask, song-change cross-fade). The toggle stays instant. | 5 | 4 | 3 | 5 | 5 | yes | 4.35 |

## Decision

**O5**: O2's structure (pure mapper, shader-enforced luminance cap, bass excluded, single owner) combined with O3's viewer mapping (layered world-space curtains with camera parallax, breathing slew, mid to height, high to fold ripple, phrase-phase sway, centre mask, song-change cross-fade). The toggle stays instant.

O5 scores highest. It keeps O2's structural safety, where the ink stays focal because the shader caps luminance and bass inputs are excluded, which a reviewer can verify. It adds O3's layered parallax and breathing mapping, which deliver the depth and visible music reaction the user asked for. O4 is cheaper but gives up parallax depth, the main goal. O1 meets the ACs but is the least expressive.

**Approach:**
- auroraConfig.ts: luminance cap (about 0.35, below bloom threshold 0.55), rest level, asymmetric slew (rise about 0.8 s, fall about 2 s), layer counts (standard 2, enhanced 4), palette desaturation, parallax factors, centre-mask radius.
- auroraMapping.ts: pure mapAurora(input, state, out) writing a preallocated AuroraUniforms. intensity = rest + span * slew(0.6*mid + 0.4*high); height from smoothed mid; fold ripple frequency from smoothed high; sway from continuous bar/phrase phase; hue drift of a few degrees from heavily smoothed hub brightness. Bass bands, gateBass and onsets are never inputs, so steady bass leaves the aurora at rest and beats never flash it.
- auroraCurtain.ts: class owning layered PlaneGeometry and one ShaderMaterial (additive, transparent, depthWrite off). Value-noise vertical curtains with top/bottom fade and a screen-centre mask so the cloud area stays clear. Palette tints are desaturated from the bass-ink palette. The final colour is clamped to uMaxLuma in the shader, summed over layers. Methods update(uniforms, cameraAzimuth), setVariant('standard'|'rich'), setEnabled(boolean), resize, dispose.
- Depth: layers at different z; far layers offset less with camera azimuth than near ones (parallax).
- useBassInkScene.ts: construct the curtain and add it before the cloud (add order is draw order); each frame read hub values via refs, call mapAurora then curtain.update; dispose in the existing teardown.
- Song or section change: cross-fade palette tints and dip to rest over about 2 s. User toggle is instant (mesh.visible) to meet AC4.
- Enhanced: bassInkEnhanced.ts calls setVariant('rich') on enable and 'standard' on disable; the rich variant adds 2 layers and a faint ray-streak octave; the existing render-scale step-down reduces fill cost.
- bassInkControls.ts: 'Aurora' checkbox default on; regenerate the settings-panel baseline; update the card recipe, run cards:capture --install and npm run images.

## Design

A layered aurora curtain (AuroraCurtain) is parented to the camera and drawn first (renderOrder -1), so it always sits behind the orbiting bass-ink cloud. A pure mapper (mapAurora) turns the hub's mid/high bands, adaptively normalised, plus slew-limited bar phase into preallocated uniforms; a free-running drift keeps it alive at rest. The shader clamps summed luminance to a per-look cap computed by a pure, tested function, and masks the screen centre so the ink stays focal. Bass bands, gateBass and onsets are never inputs. Tints follow the live palette each frame. A checkbox (default on) toggles it instantly and skips its per-frame work when off; the scene switches a rich variant while the enhanced look is enabled and uses a 1-layer variant on the software renderer.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| auroraConfig | Tunables: per-variant luminance caps, rest level, slew rise/fall, layer and octave counts per variant and enhanced level, software cap, desaturation, parallax factors, centre mask | app/features/visualizers/bass-ink/aurora/auroraConfig.ts |
| mapAurora and auroraCap | Pure mapping with one-pole asymmetric slew, adaptive band normalisation, barPhase slew with time fallback, section-change detection; pure cap function per look | app/features/visualizers/bass-ink/aurora/auroraMapping.ts |
| AuroraCurtain | Owns layered geometry and ShaderMaterial; update, setTints, setVariant, setEnabled, dispose | app/features/visualizers/bass-ink/aurora/auroraCurtain.ts |
| Scene wiring | Parent to camera, per-frame mapper and update via refs, tints from paletteShown, variant after updateEnhanced, software variant, teardown | app/features/visualizers/bass-ink/useBassInkScene.ts |
| Controls | 'Aurora' boolean, default true | app/features/visualizers/bass-ink/bassInkControls.ts |

### Contracts (freeze before dependent work)

- **C1 mapAurora** (pure function): mapAurora(input: AuroraInput { midBand, highBand, brightness, barPhase: number | undefined, sectionChangeCount, cameraAzimuth, dt }, state: AuroraState, out: AuroraUniforms { intensity, height, ripple, sway, hueShift, tintMix, parallax }): void. Deterministic, no allocation. tintMix is the 0..1 cross-fade from the previous to the current palette after a section change. sway follows barPhase when defined (slew-limited) and free-running time otherwise. cameraAzimuth is atan2 of camera.position x/z. No bass, gate or onset field exists on AuroraInput. auroraCap(look: 'standard'|'enhanced'): number returns the shader luminance cap, below that look's bloom threshold after its grade.
- **C2 AuroraCurtain** (class API): constructor(config); readonly object3d (added as a child of the camera, renderOrder -1); update(u: AuroraUniforms): void; setTints(a: Color, b: Color, c: Color): void (copies into preallocated Colors); setVariant('software'|'standard'|'rich', level?: number): void (idempotent; level selects rich layer/octave count); setEnabled(on: boolean): void; dispose(): void (frees geometries and material).
- **C3 aurora control** (control schema): bassInkControls gains boolean 'aurora' labelled 'Aurora', default true, read through useControlValues into the scene via ref; stored values lacking the key resolve to true.

### Data

No persisted data beyond the existing control-value storage, which picks up the new boolean.

### UX

Aurora visible by default behind the ink, breathing slowly with mid/high energy and swaying with phrase phase, drifting gently even at rest; never flashes on beats; centre kept clear so the ink dominates; tints follow the live and user-chosen palette. 'Aurora' checkbox toggles instantly. Section change cross-fades tints over about 2 s.

### Accessibility

Slow motion only, no flashing; the checkbox is a labelled control covered by the existing axe e2e checks.

### Security and privacy

No new data, network or permissions.

### Observability

npm run debug:viz on bass-ink with and without --toggle Aurora, with Focused on and off, with shots at several times; PerformanceStats in dev and the enhanced level readout to confirm the aurora causes no step-down.

### Rollout and rollback

Ships with the next deploy as a feat; default on but one click to disable; rollback is a revert or flipping the default to false in bassInkControls.

## Test strategy

- **Unit:** auroraMapping.test.ts: zero mid/high stays at rest yet drift advances; rising bands raise intensity within slew limits; adaptive normalisation handles quiet and loud ranges; barPhase undefined falls back to time and a relock jump is slew-limited; section changeCount increment starts the tint cross-fade; outputs within caps; same out object (no allocation); auroraCap below 0.55 standard and below 0.7 enhanced after grade factors. auroraCurtain.test.ts with the shared three.js fakes: setEnabled toggles visibility, setVariant is idempotent and sets layer counts for software/standard/rich levels, setTints copies without allocating, dispose frees every geometry and material. bassInkControls test: aurora defaults true and missing stored key resolves to true.
- **Integration:** useBassInkScene spec: curtain is a camera child with renderOrder -1; mapper and update run when enabled and are skipped when disabled; variant follows enhancedLook.enabled and becomes software on the software renderer; tints follow paletteShown; curtain persists across a density rebuild; disposed on unmount and StrictMode remount; works with Focused off.
- **End-to-end:** Existing suite covers canvas, controls, context release and console errors on the software renderer. Regenerate bassink-settings-panel, landing.png and landing-375.png baselines once, after the card image is committed (Update visual snapshots workflow).
- **Manual:** On a real GPU in npm run dev: three contrasting tracks (sparse bass, busy mids, quiet intro), Focused on and off, camera locked and dragged to extremes, enhanced on/off; confirm aurora noticed, ink dominant, no extra ink bloom, toggle instant; attach debug:viz shots as evidence for AC1, AC3 and AC5. AC8 card is a manual check.
- **Non-functional:** npm run size and npm run lighthouse pass without loosening; standard-look frame time within noise; enhanced level does not step down because of the aurora; e2e timings for bass-ink not materially slower.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | Aurora too subtle to notice or too bright and competing with the ink | medium | medium | Shader-side luminance cap plus centre mask; tune rest and span on several tracks with debug:viz shots; constants in config. |
| K2 | Band ranges vary by source and track, so the aurora is too flat or too busy | medium | medium | Adaptive slow-peak normalisation in mapAurora, free-running drift at rest, tune on several tracks with debug:viz. |
| K3 | Fill-rate cost of full-screen additive layers on weak GPUs, the software renderer, or pushing the enhanced look into step-down | medium | medium | 1-layer software variant, cheap value noise, 2 layers standard, rich layer/octave count tied to the enhanced level; verify the enhanced level does not drop because of the aurora. |
| K4 | Afterimage trails pass smears or accumulates the additive aurora brightness | medium | low | Slow motion keeps smear invisible; verify the cap holds after trails in dev; lower uMaxLuma if accumulation pushes it near bloom. |
| K5 | Additive overlap of aurora and ink increases ink bloom or hits the light ceiling | medium | medium | Centre mask, per-look cap via auroraCap, manual check after grade and trails. |
| K6 | CI visual baselines fail after the card image changes | high | low | Regenerate settings-panel and both landing baselines in one run after S4 is committed. |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Aurora mapping and config: Pure mapAurora, auroraCap and auroraConfig against the real hub fields (bands, beat.barPhase, section.changeCount) with unit tests for rest drift, mid/high response, phase fallback, section cross-fade and caps |  | AC2, AC3 | C1 | R1 | S | app/features/visualizers/bass-ink/aurora/auroraConfig.ts, app/features/visualizers/bass-ink/aurora/auroraMapping.ts, app/features/visualizers/bass-ink/aurora/auroraMapping.test.ts |
| S2 | Aurora curtain in the scene with toggle: AuroraCurtain parented to the camera (renderOrder -1) with parallax layers, cap and centre mask, live tints, software variant; driven by mapAurora each frame and skipped when off; Aurora checkbox default on; disposed on teardown and kept across density rebuilds | S1 | AC1, AC2, AC3, AC4, AC6, AC7 | C1, C2, C3 | R1 | M | app/features/visualizers/bass-ink/aurora/auroraCurtain.ts, app/features/visualizers/bass-ink/aurora/auroraCurtain.test.ts, app/features/visualizers/bass-ink/useBassInkScene.ts, app/features/visualizers/bass-ink/bassInkControls.ts |
| S3 | Rich aurora in the enhanced look: Scene switches the curtain to the rich variant while enhancedLook is enabled (after updateEnhanced), steps its layer/octave count with the enhanced level, and returns to standard when enhanced is off or fails | S2 | AC5 | C2 | R1 | S | app/features/visualizers/bass-ink/useBassInkScene.ts, app/features/visualizers/bass-ink/aurora/auroraCurtain.ts, app/features/visualizers/bass-ink/aurora/auroraConfig.ts |
| S4 | Recapture the bass-ink card: Update the bass-ink card recipe if needed, run cards:capture --viz bass-ink --install and npm run images, then regenerate the settings-panel and landing baselines in one Update visual snapshots run | S3 | AC8 |  | R1 | S | scripts/card-images/recipes.ts, public/visualization-images/bass-ink.png, e2e/visual.spec.ts-snapshots/bassink-settings-panel-chromium-linux.png, e2e/visual.spec.ts-snapshots/landing-chromium-linux.png, e2e/visual.spec.ts-snapshots/landing-375-chromium-linux.png |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | Confirm the exact property path of the hub's mid and high bands in snapshot.bands and their typical ranges | implementer (S1) | no |

## Critic pre-mortem

Passes: 1. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | high | C1 (frozen before S1 verifies anything) names AuroraInput fields that the hub does not expose: there is no 'phrasePhase' and no 'sectionChanged'. The repo has HubLayers.mid, .high, .brightness (hub/layers/types.ts:27-50), HubBeat.barPhase (number \| undefined, only meaningful when locked; hub/types.ts:26-34) and HubSection.changeCount/lastChangeTime (hub/types.ts:45-50). The plan lists this as open question Q1 (non-blocking) and K2 (impact low), but the whole mapper and AC2/AC3 hang on it, so the contract is frozen ahead of the slice that would correct it. | C1 rewritten against real fields: bands mid/high, beat.barPhase (undefined fallback), section.changeCount; D10 recorded. |
| F2 | high | Layers are only updated when Focused is on: useBassInkScene.ts:591-594 calls layersReader.update() only inside `if (focused)`. With Focused off the aurora would read stale or zero mid/high, so it flatlines in the full-spectrum look. Also layers.mid/high are salience-gated (types.ts:14-19): they stay 0 until a layer stands out from its own recent history, and they restart at 0 on mount and source change. On sustained pad or steady-mid material the aurora sits at its rest level, which fails the success metric 'noticed within seconds' and makes AC2 'visibly changes between quiet and busy passages' unreliable. Using raw hub bands (snapshot.bands) instead would avoid the gating but then bass band bleed and the not-normalised ranges need handling. | D9: aurora reads snapshot.bands (refreshed in both modes) with adaptive normalisation plus free-running drift; tests for Focused off and zero input. |
| F3 | high | Enhanced hook is not where the plan says. bassInkEnhanced.ts is a lazily imported module (useBassInkScene.ts:495-516, 'standard mode never fetches it'), its context is {renderer, post, size} (bassInkEnhanced.ts:49-53) and it has no knowledge of the curtain; the scene itself drives it each frame via updateEnhanced (:517-543) and reads enhancedLook?.enabled (:446). 'bassInkEnhanced.ts calls setVariant(rich) on enable' needs a new context field and ties the curtain to async load and failure: if the enhanced build fails or a shader errors (setEnabled(false), failed=true, :363-373) the curtain would stay rich. Also the enhanced shader-error handler only recognises programs containing 'uEnh' or BASS_INK_ENHANCED (:162-168), so a rich-variant curtain program that fails to compile would not trigger the fallback and could render nothing or log errors. | D11: variant set in the scene after updateEnhanced; bassInkEnhanced.ts untouched; enhanced failure returns to standard (S3). |
| F4 | high | AC5 and K3 assume 'the existing render-scale step-down reduces fill cost'. It does not touch the scene's fill: ENHANCED_RENDER_SCALES only scales the enhanced bloom's resolution and ENHANCED_POINT_SCALES only shrinks the point sprites (bassInkEnhancedConfig.ts:6-16; applyLevel and sizeBloom in bassInkEnhanced.ts:421-432, 471-476). The curtain's full-width fragments run at full cost at every level. Worse, step() judges whole-frame median time (:323-345), so an expensive 4-layer aurora can push frames over budget and make the look degrade the ink (smaller sprites, lower bloom) to pay for the backdrop, or the 'step did not help' rule settles and stops stepping. | AC5 now says the curtain's own layer/octave count steps with the enhanced level; metric added that the aurora causes no enhanced step-down. |
| F5 | high | Visual baselines are under-scoped. S2/S4 only name bassink-settings-panel-chromium-linux.png, but e2e/visual.spec.ts:34-50 takes full-page 'landing.png' and 'landing-375.png' screenshots after waiting for images to load. Replacing public/visualization-images/bass-ink.png (S4, AC8) changes those pixels, so both landing baselines (and any other panel-bearing baselines, e.g. the enhanced settings-panel ones if bass-ink is included) will fail in CI after S4. S4 also depends on a headed real-GPU capture that cannot run in CI and has no automated check for AC8. | S4 now regenerates settings-panel, landing and landing-375 baselines in one run after the card image; AC8 manual. |
| F6 | medium | 'Behind the cloud' with a world-space curtain and camera parallax is not stable: the camera orbits the cloud (useBassInkScene.ts:111-137, 803-810, plus user-owned orbit controls when unlocked), there is no 'camera azimuth' value in the scene (orbitAngle only advances when locked), and planes at fixed z seen from the side go edge-on or end up in front of the cloud. Draw order is also asserted as 'add order' (D6, constraints) although three.js sorts transparent objects by depth, with no renderOrder used in this file. C2 takes cameraAzimuth without saying how it is derived. | D6 changed: curtain parented to the camera, renderOrder -1; azimuth from atan2 of camera.position; integration test and manual drag check. |
| F7 | medium | The bloom/ceiling guarantee is only per-layer. The cap (about 0.35) is below the standard threshold 0.55 (bassInkSceneConfig.ts:288), but light is additive, so aurora plus ink in overlapping pixels crosses the threshold and makes the ink bloom more, and the light-ceiling knee (0.8, :297) then compresses the ink there. The success metric 'aurora peak luminance stays below the bloom threshold' does not measure that. The enhanced look also grades the whole frame (contrast 1.08, saturation 1.12, vignette; ENHANCED_GRADE_*), which lifts the aurora above its cap, and the enhanced bloom threshold is 0.7, not 0.55, so one cap value is tuned to neither look. | Per-look cap via pure auroraCap tested against 0.55 and 0.7 after grade; centre mask; metric restated; manual check after grade. |
| F8 | medium | Colour is static in the contract but dynamic in the scene. D3 says tints derive from the bass-ink palette, yet C2 is constructor(palette, config) with no palette update path, while the scene's palette is pitch-driven and user-overridable (colorA/B/C and colorSpeed in bassInkControls.ts:51-63; 'paletteShown' passed to cloud/spray each frame). The aurora would stay on its construction-time colours, and a user who picks custom colours gets an off-palette sky. 'tintMix' appears in C1 without a definition. The barPhase coupling is also at odds with the focused look, which deliberately never follows the beat (useBassInkScene.ts:630-636): barPhase is undefined when unlocked and jumps on relock. | C2 gains setTints fed from paletteShown each frame; tintMix defined; barPhase slew-limited with time fallback. |
| F9 | medium | The software-renderer path is weakly specified and mostly unverified. In the e2e path the composer is skipped (bassInkPost.ts:86-88) and the enhanced look never runs (updateEnhanced: wanted = enhancedRef && !software, :518), so the rich variant and the AC5 toggle are never exercised by e2e, and the two-layer fbm shader runs full-screen on a CPU rasteriser. The scene already caps dust and spray for software (dustConfig.softwareCap, sprayConfig.softwarePoolSize, :208-211) because of cost; the plan has no equivalent for the curtain, only 'check e2e timings' (K3). AC1 (below bloom), AC3 (drifts slowly) and AC5 have no automated assertion: GLSL cannot be compiled or measured in the three.js fakes, and the cap lives in the shader. Coverage will count mapper and class code, not the shader paths. | Software variant (1 layer) added; cap seam is pure and tested; AC1, AC3, AC5 marked manual on GPU with debug:viz evidence. |
| F10 | low | Control and teardown details are thin. The toggle is described as mesh.visible but the curtain's update still runs mapper and uniform writes every frame unless gated, and a hidden mesh should skip them (also the eased song-change fade must not run while disabled). The Look section currently holds range controls only (bassInkControls.ts:35-47), and the plan says nothing about persisted values from earlier visits (new key falls back to default only if useControlValues merges defaults, not verified), or about the density rebuild path (scene.add again at :707) which re-adds cloud, core and dust: the curtain must stay before them in the child order, which the integration test should assert after a density change, not only at mount. | Update skipped when disabled; integration test covers density rebuild and StrictMode; control test for missing stored key. |

## Hand-off

A wf-build draft DAG with 4 task(s) and 3 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `139dd9fdb43b5328`).
