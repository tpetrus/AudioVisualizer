# Bass ink hyperspeed aurora tunnel and beat pulsing inner sphere
> wf-plan plan `bass-ink-hyperspeed-aurora` revision 1 | status **final** | lane full | risk R2 | base fc743a64cd07 | updated 2026-12-15T23:31:02.609Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Request

> I want to update the auroras in the bass-ink visualization to show more movement and the effect of 'flying at hyperspeed toward the bass ink', with the actual bass-ink object staying how it is today. This would involve changing the direction and shape of the auroras, to wrap in a tube-shape between the camera and the bass ink.  It should continue all of its other aspects today, including color changing, fading, and slowing/speeding to music intensity.
> 
> Along with this change, I also want to change how the inner sphere pulses. I want it to loosely follow the main shape's bass pulses, but I also want it to pulse for the beats, so we get a full experience of the music spectrum. (The exact metric I want it to follow is the visualizer probes - bass-ink beats stat in the dev tools.  It shows vertical bars on each beat. I want each vertical bar to make the inner sphere pulse to whatever its current max size is)

## Problem

Bass ink's aurora is a screen-space curtain behind the scene, so it reads as a backdrop with little sense of motion. The user wants an optional 'hyperspeed' look where the aurora wraps the line from the camera to the ink as a tube and streams past the camera, keeping today's colour cycling, fading and music-driven speed. Separately, the inner sphere (core) only pulses on beats when the beat-trust weights favour beats, so many beats go unseen; the user wants every beat the tracker counts (the bass-ink.beats probe column, rhythm beatCount) to push the core to its current maximum size, while between beats it loosely follows the shell's bass swell.

**Users:** Viewers of the bass-ink visualizer who want a stronger sense of movement and a core that shows both beat and bass

## Goals

- Add an aurora style setting with two choices: today's horizontal curtain and a new conical tunnel that narrows toward the ink and streams from the ink past the camera.
- The tunnel keeps the aurora's colour cycling (palette tints), fading, enable switch and tempo/energy driven speed, and follows the camera when orbited.
- The core loosely follows the bass like the outer shape, and snaps up to its current section-scaled max on each cymbal hit or high-pitched noise sweep (high-band onsets), so syncopated highs show in the centre.
- The bass-ink object (shell cloud, dust, spray, formations) looks and behaves as today.

## Non-goals

- No change to the shell cloud, formations, kick rings, dust or brightness mix.
- No camera fly-through or change to orbit, lock and reset view behaviour.
- No change to the rhythm tracker, hub beat detection or the dev probe columns' meaning.
- No three.js upgrade and no new dependency.

## Success metrics

- In debug:viz telemetry on a track with hi-hats or cymbals, the core pulse column reaches its section-scaled peak within the attack time (initial value 0.06 s in bassInkConfig) after at least 90 percent of high-band onsets above the hit threshold, at up to 8 hits per second.
- In debug:viz telemetry over a pause and a silent passage, the core pulse column stays at 0 while the level gate is closed.
- The tunnel look adds no per-frame allocation and e2e passes with no WebGL warnings.
- User visual sign-off in npm run dev that the tunnel reads as flying toward the ink from the default and an orbited view.

## Constraints

- AGENTS.md rules: named exports, logic in classes and pure functions, scene reads controls via refs, every GPU object disposed, no per-frame allocation, why-comments.
- Aurora luminance caps (0.3 standard, 0.38 enhanced) stay under the bloom thresholds; uniform writes go through finiteOr.
- Coverage stays at 95 percent or more; visual baselines are regenerated via the Update visual snapshots workflow; the enhanced look stays a dynamic chunk.
- three.js r186 stays pinned.

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | the bass-ink settings panel | the user opens it | an aurora style control offers Horizontal and Conical, and the choice persists like other bass-ink controls |
| AC2 | aurora on and style Conical | music plays | the aurora renders as a tube around the camera-to-ink axis whose bands stream from the ink toward and past the camera, and the ink object renders unchanged in front of it |
| AC3 | style Conical | tempo or energy rises or falls | the stream speed follows the same aurora drive as today, and the tints follow the palette and colour speed as today |
| AC4 | style Conical with the camera unlocked and orbited | the view changes | the tunnel stays centred on the line from the camera to the ink |
| AC5 | style Horizontal | music plays | the aurora output matches today's and the existing aurora specs pass unchanged |
| AC6 | the standard or Focused look with the level gate open | a cymbal or hat hit raises state.bandOnsets[2] over the hit threshold | the core reaches 1 times the current phase scale within the attack time and decays toward the bass-follow level |
| AC7 | music with bass but no high-band hits | the bass swells | the core follows the shell's bass swell at reduced weight and never exceeds the current max |
| AC8 | switching styles, toggling the aurora off, or leaving the page | it happens | no GPU object leaks (e2e round trips release the WebGL context) and no frame allocates |
| AC9 | reduced motion and style Conical | music plays | the stream calms the same way the curtain does today |
| AC10 | a pause, silence or a level under the gate threshold | high-band onsets or bass occur below the gate | the core does not pulse and falls to rest; the gate reopens only above its on threshold after the hold |
| AC11 | reduced motion | a high-band hit fires | the core pulse uses the slower attack and smaller amplitude |
| AC12 | a high-pitched noise sweep (rising high-band level without discrete onsets) | it builds | the core rises smoothly with it up to the current max and falls back when it ends |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | How is the hyperspeed motion made? | The aurora streams past a stationary camera; the camera does not move. | user | Keeps orbit, lock and reset working. |
| D2 | Replace the aurora or offer a choice? | A user setting: Horizontal (today) or Conical (tunnel). | user | User asked for the choice. |
| D3 | Where does the tunnel point when orbited? | Along the current camera-to-ink axis. | user | The effect holds from any angle. |
| D4 | How does a beat pulse feel? | Snap up to the current max, decay quickly toward the bass-follow level within a fraction of a beat. | user | Beats read clearly at high tempo. |
| D5 | Which signal triggers a core pulse? | Superseded by D11: the high-band onset (rhythm state.bandOnsets[2], cymbals and hats) and the high-band level for sweeps, not the beat counter. | user | User changed the trigger in round 3 to follow cymbals and noise sweeps, which carry the syncopation. |
| D6 | What is the core's current max size? | A full pulse (1) times the glided section phase scale (phaseScaleShown): biggest at the peak, smaller in warm-up and cool-down. | user | Chosen in round 3. |
| D7 | Default aurora style? | Conical for new and existing users; Horizontal stays selectable. | user | The new look is the point of the change. |
| D8 | Does the beat pulse apply in the Focused look too? | Yes, both the standard and Focused looks; the Focused shell/core kickwave match may need retuning. | user | User wants the full spectrum shown in both looks. |
| D9 | Toggle for the core pulse? | No toggle: the new beat pulse replaces today's trust-weighted core bounce. | user | One behaviour, fewer settings. |
| D10 | When may the core beat-pulse? | Only when the music breaks a loudness threshold and a beat is actually going on: no pulse during a pause, silence, or a passage without a beat, even if the counter ticks. | user | User does not want the centre pulsing in pauses or beatless passages. |
| D11 | What makes the core pulse between bass follows? | Cymbal hits and high-pitched noise sweeps: a rise of state.bandOnsets[2] over a hit threshold snaps the core to its max, and a sustained rise of the high-band level (a sweep) lifts it smoothly; the bass is followed loosely like the shell. | user | User wants syncopated highs to drive the centre. |
| D12 | Do probe beat bars still pulse the core? | No: the beat counter no longer drives the core; the high-band trigger replaces it. | planner assumption (confirm) | The round-3 answer replaced the beat-bar trigger with cymbal and sweep following; the question budget is spent, so the user confirms at the end. |
| D13 | Tunnel shape? | A cone: wide around the camera, narrowing toward the ink like a vanishing point. | user | Strongest hyperspeed feel. |
| D14 | Core pulse under reduced motion? | Softer: slower attack and smaller amplitude. | user | Still follows the music without rapid snapping. |
| D15 | What is the loudness gate's signal? | The scene's EnergyTracker energy.fast (absolute level) with on and off thresholds and a short hold (hysteresis) in bassInkConfig; initial values set in S2 from silence, pause and steady-music fixtures. | planner assumption (confirm) | Absolute level reaches rest in silence, unlike the adaptive bass presence. |
| D16 | What happens to the beat-trust bounce machinery? | The core no longer uses composeBassInkBounce or beatTrust; S2 removes them from the core path, repoints the bounceMode readout and its probe column slot to the pulse gate state (keeping column indexes), and retires phase:check --bounce with its docs, since the bounce it scored no longer exists. | planner assumption (confirm) | Avoids dead code under the coverage rule and misleading telemetry. |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | Keep the single aurora quad and fragment shader; add a uStyle uniform whose conical branch ray-casts the view ray against a camera-to-ink tube in the fragment shader, plus a gated beat-pulse core driver. | 4 | 3 | 4 | 2 | 4 | yes | 3.45 |
| O2 | robust | Add an aurora style setting; render the tunnel as a separate world-space open cone mesh re-posed each frame onto the camera-to-ink axis, and drive the core from a pure, gated BeatCorePulse state machine, with all new logic in pure tested modules and an unchanged horizontal path. | 4 | 4 | 2 | 4 | 4 | yes | 3.6 |
| O3 | experience | Ship a Conical aurora tunnel plus a gated beat-pulse core, with the style control, motion calm, and gating tuned so the viewer sees a smooth switch, steady stream, and a core that pulses only on real beats. | 3 | 3 | 2 | 5 | 4 | yes | 3.2 |
| **O4** (chosen) | hybrid | O2's structure (world-space open cone mesh re-posed onto the camera-to-ink axis, shared GLSL layer chunk, pure gated BeatCorePulse, safe style parsing) plus O3's end fades and a short fade-in on style switch, without O3's two-object cross-fade. | 4 | 4 | 2 | 5 | 4 | yes | 3.75 |

## Decision

**O4**: O2's structure (world-space open cone mesh re-posed onto the camera-to-ink axis, shared GLSL layer chunk, pure gated BeatCorePulse, safe style parsing) plus O3's end fades and a short fade-in on style switch, without O3's two-object cross-fade.

O4 scores top. O1 is cheaper, but a screen-space ray-cast tube has no real perspective and is the most likely to fail the user's visual sign-off, which is the point of the feature. O2 and O3 converge on a world-space cone; O4 takes O2's pure, testable structure and O3's end fades and switch fade-in, and drops O3's two-object cross-fade, which costs a second draw and lifecycle code for little gain.

**Approach:**
- Sources: O2 for the tunnel class, pure pose, safe parsing and pure core pulse; O3 for the camera-end and ink-end alpha fades and a fade-in when the tunnel (re)appears.
- auroraStyle select (horizontal or conical, default conical) in bassInkControls.ts, with a pure parser that maps unknown or missing persisted values to conical.
- Shared layer chunk extracted from auroraShaders.ts, guarded by a test that the assembled curtain fragment source equals a stored pre-change copy.
- aurora/auroraTunnel.ts: preallocated open cone geometry (wide radius at the camera end, narrow at the ink end; u around, v along), BackSide, additive, depthTest and depthWrite off, renderOrder -1, same uniforms object as the curtain. Mapping: u (angle) takes the curtain's horizontal coordinate (ripple, sway, rays); v (along) takes the curtain's vertical coordinate scrolled toward the camera by the stream phase integrated from the existing drive (uDrift), with uHeight setting band thickness along v; uParallax is 0 for the tunnel because it is camera-relative already.
- aurora/auroraTunnelPose.ts: pure poseTunnel(cameraPos, inkCenter, out) with scratch vectors and a degenerate-length guard, called after placeCamera and the orbit update in the same frame; the cone starts past the near plane and ends before the ink.
- useBassInkScene.ts builds only the active style's object; a style change disposes the old one and fades the new one in over about 0.4 s through the intensity uniform; aurora off hides it as today.
- bassInkCorePulse.ts: createCorePulse(config).step(dt, highOnset, highLevel, gateLevel, bassSwell, reducedMotion): a level gate on energy.fast with on/off thresholds and hold; a high onset rising over the hit threshold snaps the pulse to 1 over the attack then decays fast; a sustained high-level rise lifts it smoothly (sweep); output max(pulse, followWeight times bassSwell) clamped to 1, times phaseScaleShown by the scene. Reduced motion uses a slower attack and smaller amplitude.
- Focused look: the bass-follow part keeps its stepInertia body and alone feeds the shellWave divisor, so the shell ring speed does not jump; the high pulse is added after the inertia and is phase-scaled; the switch ease logic keeps working on the body.
- Remove beatTrust and composeBassInkBounce from the core path, repoint the bounceMode readout and probe column slot to the gate state, retire phase:check --bounce and its docs.

## Design

Two independent changes in bass-ink. (1) An aurora style control picks the existing screen-space curtain or a new world-space cone that wraps the camera-to-ink axis, narrows toward the ink and scrolls its bands toward the camera using the existing aurora drive, uniforms, tints and luminance caps. (2) The core's swell comes from a new gated CorePulse in both looks: it follows the shell's bass loosely, snaps to its section-scaled max on each cymbal or hat hit (high-band onset) and rises with high-pitched noise sweeps, and stays at rest while the level gate is closed.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| AuroraTunnel | Open cone mesh with the shared aurora layers, streaming along v, end fades, dispose | app/features/visualizers/bass-ink/aurora/auroraTunnel.ts |
| poseTunnel | Pure, allocation-free orientation of the cone onto the camera-to-ink line, run after the camera moves each frame | app/features/visualizers/bass-ink/aurora/auroraTunnelPose.ts |
| auroraShaders | Shared layer chunk used by curtain and tunnel fragment shaders | app/features/visualizers/bass-ink/aurora/auroraShaders.ts |
| auroraConfig | Cone near and far radius, length, end fade lengths, stream speed factor, switch fade seconds | app/features/visualizers/bass-ink/aurora/auroraConfig.ts |
| CorePulse | Level gate with hysteresis, high-onset snap and fast decay, sweep follow, bass follow, reduced-motion softening, clamp | app/features/visualizers/bass-ink/bassInkCorePulse.ts |
| bassInkControls | auroraStyle select and parser | app/features/visualizers/bass-ink/bassInkControls.ts |
| useBassInkScene | Build the active aurora object, switch and dispose, pose after the camera, feed the core pulse in both looks, probe columns | app/features/visualizers/bass-ink/useBassInkScene.ts |

### Contracts (freeze before dependent work)

- **C1 auroraStyle control** (settings value): BassInkControls.auroraStyle: 'horizontal' or 'conical', default 'conical'; unknown or missing persisted values parse to 'conical'.
- **C2 Aurora object surface** (class interface): AuroraCurtain and AuroraTunnel both expose object, setEnabled(on), setTints(palette), update(uniforms) and dispose(); the scene holds exactly one at a time.
- **C3 CorePulse** (pure module): createCorePulse(config).step(dt, highOnset, highLevel, gateLevel, bassSwell, reducedMotion) returns 0..1. highOnset is state.bandOnsets[2]; a rise over hitThreshold (initial 0.35) while the gate is open snaps to 1 over attackSeconds (initial 0.06, 0.15 reduced) and decays with decaySeconds (initial 0.18); highLevel rising over sweepFloor lifts the pulse smoothly; gateLevel is energy.fast with gateOn above gateOff and gateHoldSeconds; the result is max(pulse, followWeight times bassSwell) clamped to 1, times reducedAmplitude under reduced motion; reset() clears state. The scene multiplies by phaseScaleShown.

### Data

New persisted control value auroraStyle alongside the existing bass-ink controls; no other stored data.

### UX

Settings panel gains an Aurora style select (Horizontal, Conical) next to the aurora checkbox. Conical is the default. Switching fades the new aurora in over about 0.4 s instead of popping.

### Accessibility

The select uses the shared ControlPanel control with a visible label; reduced motion slows the stream with the curtain's existing calm factor and softens the core pulse (slower attack, smaller amplitude); luminance caps unchanged; the pulse changes size, not brightness.

### Security and privacy

None: client-side rendering only, no new data leaves the browser.

### Observability

Bass-ink DEV probe gains columns for the core pulse value and the level gate state (the former bounceMode slot is repointed so column indexes stay stable), so debug:viz telemetry can check the hit and silence metrics and tune the thresholds.

### Rollout and rollback

Ships in one release. The aurora change sits behind the style setting: Horizontal restores today's aurora with no deploy; existing users get Conical by default (D7), noted in the PR description and release notes. The core pulse has no toggle (D9); rollback is a revert and redeploy, or the Cloudflare dashboard rollback. Visual baselines (including a Horizontal case) and the card image regenerated in the same PR; production smoke runs after merge.

## Test strategy

- **Unit:** poseTunnel (axis, orbit angles, degenerate camera at the ink, no allocation); CorePulse fixtures (hit at level 0 gives no pulse, hit above the gate snaps to 1 within the attack, hysteresis and hold on re-entry, sweep rises smoothly, silence falls to rest, never above 1, reduced motion slower and smaller); style parser (valid, unknown, missing); AuroraTunnel construct, update with non-finite input via finiteOr, dispose frees geometry and material; assembled curtain fragment source equals the stored pre-change copy; existing aurora specs pass.
- **Integration:** useBassInkScene with the injected tracker and renderer fakes: switching style disposes the old aurora and builds the new one; aurora off hides it; unmount disposes the active one; the pose uses the camera position after this frame's placement; the core swell equals the pulse times phaseScaleShown in both looks; switching look mid-pulse does not step the shellWave input.
- **End-to-end:** Existing bass-ink round-trip and WebGL-context specs pass with the Conical default; a new spec toggles the style both ways with no console errors and includes a Horizontal visual case; visual baselines regenerated with the Update visual snapshots workflow.
- **Manual:** npm run dev on a track with hats and syncopated cymbals, one with a riser sweep, a breakdown and a pause: the cone reads as flying toward the ink from the default and an orbited view; the core snaps on cymbal hits and rises with sweeps; no pulsing in pauses; Focused look's shell and core stay in step. debug:viz -- --viz bass-ink checks the new columns.
- **Non-functional:** No per-frame allocation; bundle size within .size-limit.json; luminance under the 0.3 and 0.38 caps; scorecard and scorecard:check reviewed for changed core cells and the baseline updated with the reason.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | Additive tunnel walls near the camera exceed the luminance caps or trigger bloom | medium | medium | Camera-end alpha fade, reuse uMaxLuma cap, check with the enhanced look's bloom thresholds. |
| K2 | Near-plane clipping or a visible ring where the tube starts | medium | low | Start the tube past the near plane with a fade over its first section. |
| K3 | Hit threshold or level gate misses soft cymbals or pulses on noise, and constant high-hat tracks make the core flicker | medium | medium | Hysteresis and refractory decay in config, probe columns, tuning on real tracks in S6, with the user's sign-off. |
| K4 | Focused look's shell/core kickwave match and look-switch ease break with the new core pulse | medium | medium | Only the inertia body feeds shellWave; the pulse is added after; integration test for a mid-pulse look switch. |
| K5 | Scorecard or phase:check bounce cells that read the core bounce change and fail scorecard:check | medium | medium | Run scorecard and phase:check --bounce before and after; update the baseline in the same PR with the reason, since the change is intended. |
| K6 | The user meant beats and cymbals together, not cymbals replacing beats (D12) | medium | medium | Confirmed in the end-of-run summary; adding the beat counter as a second trigger is one extra input to CorePulse. |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Aurora style control: Add the auroraStyle select and parser, default conical, persisted, read through valuesRef; scene still renders the curtain for both values. |  | AC1 | C1 | R1 | S | app/features/visualizers/bass-ink/bassInkControls.ts, app/features/visualizers/bass-ink/bassInkControls.test.ts |
| S2 | Gated core pulse on highs: Add CorePulse with fixtures and initial constants, drive the core from it in both looks with the Focused composition above, remove the beat-trust bounce from the core path, repoint the readout and probe slot, retire phase:check --bounce. |  | AC6, AC7, AC10, AC11, AC12 | C3 | R2 | M | app/features/visualizers/bass-ink/bassInkCorePulse.ts, app/features/visualizers/bass-ink/bassInkCorePulse.test.ts, app/features/visualizers/bass-ink/bassInkConfig.ts, app/features/visualizers/bass-ink/useBassInkScene.ts, scripts/phase-check/bounce.ts, docs/agents/debug-harness.md |
| S3 | Conical aurora tunnel: Start with a dev-only static cone in npm run dev for the user to approve radius and taper, then add AuroraTunnel and poseTunnel (after the camera moves), switch and dispose by style with a fade-in, reduced-motion calm, and the e2e style round-trip spec with a Horizontal case. | S1, S2, S5 | AC2, AC3, AC4, AC5, AC8, AC9 | C1, C2 | R2 | L | app/features/visualizers/bass-ink/aurora/auroraTunnel.ts, app/features/visualizers/bass-ink/aurora/auroraTunnelPose.ts, app/features/visualizers/bass-ink/aurora/auroraConfig.ts, app/features/visualizers/bass-ink/useBassInkScene.ts, e2e/bass-ink-aurora-style.spec.ts |
| S4 | Tuning, baselines and docs: Tune cone and pulse constants by eye and telemetry, regenerate visual baselines and the bass-ink card image, update the scorecard baseline if core cells changed, update the bass-ink entry in the audio presentation audit. | S2, S3 | AC2, AC6, AC8 |  | R1 | M | docs/agents/audio-presentation-audit.md, scripts/card-images/recipes.ts |
| S5 | Shared aurora layer chunk: Extract the layer GLSL into a shared chunk with a test that the assembled curtain fragment source equals the stored pre-change copy. |  | AC5 |  | R1 | S | app/features/visualizers/bass-ink/aurora/auroraShaders.ts, app/features/visualizers/bass-ink/aurora/auroraShaders.test.ts |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | Final values of the hit threshold, gate thresholds and decay after tuning on real tracks (initial values are in C3). | implementer, with the user's sign-off in S4 | no |
| Q2 | Should the bass-ink landing card image show the new Conical look. | user at review | no |

## Critic pre-mortem

Passes: 1. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | high | The beat gate is built on 'trusted' (O4 and C3 say clock.locked, the existing code also has the beatTrust weights), and the gate silently drops beats that the user sees as bars. The user asked for every probe bar (rhythm beatCount) to pulse the core (request, D5). clock.locked only holds once the breathing clock has converged on the bar phase (motionClock.test.ts), so beats during tempo drift, early in a track or after a song change are counted by beatCount but would not pulse. In the Focused look the clock phase is overwritten by freeBreath (useBassInkScene.ts ~765-770), so clock.locked there is not a clean trust signal. C3 and AC10 also do not say which of locked, beatTrust weights or tempoConfidence 'trusted' means. | Moot after the user's round-3 change: the beat counter no longer triggers the core (D11, D12), so no beat-trust gate exists; the gate is level only (D15). |
| F2 | high | The loudness threshold is the user's explicit addition (D10: no pulse in pauses or beatless passages), yet its signal and value are left to Q1 as non-blocking and 'implementer, tuned in S4'. AC10 has no number, no named signal (lastLevel, bassFrame.presence, shapedPresence or energy.ratio) and no fixture, so it cannot be tested in S2. Hysteresis timing is also unspecified. A gate on bassFrame.presence is also adaptive and may not reach rest in true silence. | Signal and initial values fixed in C3 and D15 (energy.fast with on/off and hold, hit threshold 0.35); AC10 is a unit fixture in S2; S4 tunes only. |
| F3 | high | Focused look: D8 asks for the pulse in both looks but S2 only says 'retune the Focused kickwave match'. In Focused the core is today stepInertia(swellOut.swell) with no phase scale (useBassInkScene.ts 966-971), and shellWave (984-987) divides by (1 + swellAmplitude * coreSwell). A snapping core feeds that divisor an abrupt per-frame change, so the shell ring speed will jump on every beat. The new core also gets phaseScaleShown in Focused, which it never had, so the core can shrink (phase 0.5) against a shell that is not scaled. The inertia, holdInertia handoff and switchEaseSeconds logic exist to avoid pops on look switch and are not addressed. K4 rates this 'low impact'. | Focused composition decided in O4: the inertia body alone feeds shellWave, the high pulse is added after it and is phase-scaled; K4 raised to medium; integration test for a mid-pulse look switch. |
| F4 | high | D6 (planner-assumption) defines 'current max size' as a constant 1 x phaseScaleShown. The user's words are 'pulse to whatever its current max size is', and the brief lists the meaning as an unresolved unknown (a running max is also possible). It was never put to the user. With a constant, every beat reaches the same height, and the 'loose' bass follow at reduced weight never exceeds it (AC7). So kick-heavy and soft beats look identical, which may read as a metronome and miss the 'full spectrum' goal. | Asked the user: section-scaled max (D6, now decided by the user). |
| F5 | medium | Frame ordering for AC4. The aurora is updated at useBassInkScene.ts ~899-926, but the camera is placed later (placeCamera at ~1006, only when locked) and OrbitControls moves it independently when unlocked. auroraInput.cameraAzimuth is already read from the pre-move camera position. Posing the tunnel in the aurora step will trail the camera by a frame, so the tube visibly slips against the ink during orbit. The plan only says poseTunnel is 'called once per frame'. | fixed: poseTunnel runs after placeCamera and the orbit update; integration test checks the same-frame camera position. |
| F6 | medium | The tunnel's visual design is underspecified, and it is the feature's headline. The setting is named 'Conical' and the user asked for 'conical auroras', but the plan builds an 'open cylinder'. It is not stated how the curtain's uniforms (uHeight, uRipple, uSway, uParallax from camera azimuth, uRays) map onto tube UVs, nor how the tube radius works against the FOV, the aspect (portrait or mobile) and the applyFit scaling of the ink. The only visual gate is manual sign-off in S4, after the L-sized S3 is built. O1's cons already show how a visual miss costs a rework. | fixed: user chose a cone narrowing at the ink (D13); uniform-to-UV mapping written into O4; S3 opens with a dev-only static cone for the user's approval. |
| F7 | medium | AC5 (Horizontal unchanged) is weakly protected. S3 extracts a shared GLSL chunk out of auroraShaders.ts, so the curtain shader is edited, and O4 only claims 'compiled output unchanged' (O2 claimed byte for byte). Every visual baseline now defaults to Conical, so the Horizontal look has no screenshot at all. The existing aurora specs may not catch a reordering of GLSL or a uniform. | fixed: S5 adds a stored-source test for the curtain shader; the e2e spec in S3 includes a Horizontal visual case. |
| F8 | medium | Slice conflicts and late verification. S2 and S3 have no dependency but both edit useBassInkScene.ts (a roughly 1,100-line file), so parallel work will conflict. AC8 (no leak on style switch, e2e) is assigned to S3, but the e2e spec (e2e/bass-ink-aurora-style.spec.ts) is only drafted in S4, so S3 has no verification of its own acceptance. S3 is a bundle of five things (shader refactor, class, pose, switch and dispose, fade). | fixed: S3 depends on S2 and S5; chunk extraction split into S5; the e2e style spec moved into S3. |
| F9 | medium | Replacing the trust-weighted core bounce leaves the beatTrust and bounceWeights machinery (useBassInkScene.ts 179, 791, 811) still running and still reported: sectionReadout.bounceMode goes to the page and probe out[49] reports dominantMode(bounceWeights). That mode would then describe something that no longer drives the core, which misleads the UI and telemetry. The plan does not say whether it is removed or kept. Existing consumers include phase:check --bounce and the scorecard cells (K5 only mentions the baselines). | fixed: D16 removes the beat-trust bounce from the core path, repoints the readout and probe slot, retires phase:check --bounce. |
| F10 | low | Smaller gaps. AC6's text says 'standard look' while its given says both looks. AC10 lacks a text field, unlike the others. No AC or design line covers the core pulse under prefers-reduced-motion (a size snap at beat rate, up to several per second), although accessibility notes only mention brightness. Existing users silently get the Conical default (D7) with no rollout note beyond the setting. The success metric of '95 percent within the attack time' does not state the attack value or the beats-per-second ceiling. | fixed: AC6 and AC10 rewritten consistently, AC11 covers reduced motion (D14), attack and decay constants in C3, metric states the ceiling, rollout notes the default change. |

## Hand-off

A wf-build draft DAG with 5 task(s) and 3 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `dcc6ad5830b75a1f`).
