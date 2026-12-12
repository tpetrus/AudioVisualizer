# Bass ink set energy phases and bounce
> wf-plan plan `bass-ink-set-energy` revision 1 | status **final** | lane full | risk R2 | base 2fc397743f8d | updated 2026-12-11T18:27:51.808Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Request

> - determine the best way to measure total energy of a song. The goal is to be able to tell the difference between warm-up, build-up, peak, and cool-down.  Once we have a measurement for this, we should use the bass-ink beats stat to have bass ink bounce. If this value isn't being output (because we don't know what it is), or if it is inconsistent (within a certain range), then we should use the beat phase stat and the bass presence stat to determine how much to bounce the visualization.  I like how the visualization still reacts on a micro level to the intricacies of the music, like the lowMid, mid, highs, and vocals, but I like the main 'bounce' should follow the beat/bassline as mentioned above.  Also for the auroras, we need this to follow the 4 phases of DJ sets. So for the warm-up and cool-down, make it slow and dim. For the build-up, have it start speeding up and get lighter, then for the peak have it go full speed and brightest.  We're going for buildup and release here.

## Problem

Bass ink's main bounce is driven by a gated bass swell that does not lock to the tracker's beats, and its auroras follow short-term mid/high energy, so a track's build-and-release arc (warm-up, build-up, peak, cool-down) never shows clearly. There is no measured energy level and trend that tells these four section phases apart.

**Users:** Viewer playing a DJ set or long mix through bass ink who wants the visuals to build and release with the set; Developer tuning visualizers with debug:viz telemetry

**Evidence:**
- Brief: energyEnvelope.ts exposes only a fast/slow RMS ratio; setDirector.ts has groove/build/drop/afterglow but no warm-up or cool-down
- Brief: no LUFS, spectral flux or onset density module exists in app/
- Brief: auroraDrive.ts drives speed from held tempoRate and intensity from mid/high song energy, not a set phase

## Goals

- A shared, reusable section-energy signal (level, trend, phase among warm-up, build-up, peak, cool-down) computed live in the rhythm/hub layer
- Bass ink's main bounce follows the tracker's beats when they are trusted, and beat phase plus bass presence otherwise, scaled by phase
- Bass ink auroras are slow and dim in warm-up and cool-down, speed up and brighten through build-up, and are fastest and brightest at peak, gliding over 2-6 s
- Micro reactions to lowMid, mid, highs and vocals keep working as today

## Non-goals

- Changing other visualizers' behavior or the shared GATE_BASS_BUMP and bassSource outputs
- New settings, toggles or a manual phase override
- Look-ahead, offline whole-track analysis or whole-set (multi-minute) phase tracking
- Losing the existing SetDirector drop/build reactions
- Genre or song identification

## Success metrics

- On fredagain1 and fredagain2, the live phase matches the D10-mapped labels for at least 70% of labelled time after the first labelled section, and every labelled drop is reported as peak within 2 s of its start
- With trusted beats, bounce peaks fall within about 40 ms of tracker beats in debug:viz telemetry
- No measurable frame-time regression and no per-frame allocation

## Constraints

- Named exports only; logic outside React; per-frame values through refs; no per-frame allocation (AGENTS.md rules 1-5)
- GATE_BASS_BUMP and other visualizers' outputs must not change; scorecard:check stays green
- Aurora luminance stays under bloom thresholds; shaders get CPU-integrated uniforms
- Focused mode and glow hysteresis keep reading the unshaped bump
- Coverage stays at or above 95%; audio in .debug-in is never committed
- three.js stays pinned at r186

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | a synthetic track with a quiet intro, a rising build, a loud drop and a falling outro, fed frame by frame to the shared section-energy tracker | it runs | it reports warm-up, build-up, peak and cool-down in that order, each within 4 s of the synthetic boundary, with no phase flip shorter than 2 s |
| AC2 | the committed derived feature fixtures from fredagain1 and fredagain2 (per-frame features, no audio) with sectionSpans mapped by D10 | the tracker runs over them in a CI unit test and in the dev phase-check script | agreement over the whole labelled time is at least 70% overall and 60% per track, build-up recall is at least 50%, each labelled phase start is detected with median latency at most 4 s, and every labelled drop reports peak within 2 s |
| AC3 | the same synthetic arc at two input gains 12 dB apart | both run through the tracker from a fresh start | both report the same phase sequence with boundaries within 1 s of each other |
| AC4 | fredagain1 and fredagain2 with their .beats.json labels, replayed offline through the tracker's declared beats, BeatTrust and the bounce composer | beats mode is active | bounce peaks sit within a median of 50 ms and a p90 of 100 ms of the labelled beats, and telemetry reports mode beats |
| AC5 | beats untrusted (bpm 0, low confidence, a stalled beatCount, or intervals outside the tolerance band) while beatPhase is defined | bass ink renders | bounce timing follows beatPhase and its size follows bass presence, telemetry reports mode phase, the crossfade lasts 0.8-1.2 beats, and the bounce changes by at most 0.1 of full scale between consecutive frames during the switch |
| AC6 | neither trusted beats nor a defined beatPhase | bass ink renders | the bounce falls back to the existing gate swell, and telemetry reports mode swell |
| AC7 | the same beat input in warm-up or cool-down versus peak | bass ink computes the bounce | the peak amplitude is larger than the warm-up/cool-down amplitude by the configured phase scale, and lowMid/mid/high/vocal micro reactions are identical in both |
| AC8 | the phase moves from warm-up to build-up to peak | the aurora drive steps | aurora speed and intensity rise monotonically (dim and slow at warm-up, brighter and faster through build-up, fastest and brightest at peak, still under the bloom cap) and glide over 2-6 s rather than jumping |
| AC9 | the phase moves from peak to cool-down | the aurora drive steps | aurora speed and intensity fall toward the warm-up level over 2-6 s |
| AC10 | bass ink is open in dev | debug:viz records telemetry | new columns report section energy level, trend, phase and bounce mode, and the phase and energy appear as read-only stats |
| AC11 | the change is applied | scorecard:check and the e2e suite run | no other visualizer's cells or the shared gate bump change, and all CI checks pass with coverage at or above 95% |
| AC12 | the tracker receives a dt spike of several seconds, a source loss, a silence-to-music restart, or a songChangeCount increment | it steps | dt is clamped so smoothers and dwell timers advance by at most the clamp, source loss resets it to its initial state, music after silence re-enters a phase within the AC13 bound, and a song change keeps the current phase (D14) |
| AC13 | a steady loud groove from t = 0 (a viewer opening mid-track) | the tracker starts cold | it reports peak within 10 s |
| AC14 | fredagain1, fredagain2 and one no-beat or non-4/4 track replayed through BeatTrust | the offline bounce check runs | beats mode covers at least 80% of the time after the tracker's first lock on the two 4/4 tracks, mode changes stay at or below 2 per minute, and the no-beat track never enters beats mode |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | How is the phase decided, and on what time scale? | Live, on song-section scale: an energy level plus its short trend (a few bars) gives warm-up, build-up, peak or cool-down, reacting within about 2-4 s. Superseded the earlier whole-set (minutes) framing at the user's request in round 3. | user | Matches the user's hand labels and the build-and-release feel. |
| D2 | Where does the energy/phase measurement live? | Shared in the rhythm/hub layer as a reusable signal and stat; bass-ink is the first consumer. | user | Reusable by other visualizers later. |
| D3 | How fast do aurora changes follow the phase? | Smooth glides of about 2-6 s between phase targets, fast enough to show a build and drop inside a 90 s clip, never a hard jump. | user | Round 3 moved from 10-30 s set glides to section-scale glides. |
| D4 | User controls? | Display phase and energy as stats only; no new settings or override. | user | Keep the panel unchanged; stats aid debugging. |
| D5 | What is the 'bass-ink beats stat'? | The bass-ink telemetry column `beats` = rhythm.state.beatCount (the tracker's declared beats, useBassInkScene.ts:480). Beat phase = rhythm.state.beatPhase; bass presence = hub BassFrame.presence (telemetry column `presence`, bassSource.ts:156). | user | User: whatever it aligns to in the debug telemetry. |
| D6 | When is the beats stat 'not output or inconsistent'? | Beat mode is trusted when beatCount advanced within the last ~1.5 expected beat periods, bpm > 0, tempoConfidence is above an enter threshold (with hysteresis), and recent inter-beat intervals stay within a tolerance band (default +/-15%) of 60/bpm. Otherwise the bounce uses the fallback: timing from beatPhase when defined, amplitude from bass presence; when beatPhase is undefined too, the existing gate swell bump alone. Mode changes crossfade over about one beat. | planner assumption (confirm) | Turns 'within a certain range' into a testable rule; thresholds live in config for tuning with debug:viz. |
| D7 | Does bounce size scale with set phase? | Yes: gentler in warm-up/cool-down, fullest at peak. Micro reactions (lowMid, mid, highs, vocals) are unchanged. | user | Reinforces build-up and release. |
| D8 | What happens to the existing groove/build/drop/afterglow director? | Keep its short-term reactions working (the user wants the drop punch kept). Whether the new phase extends SetDirector or sits beside it is an option-level choice, as long as no existing reaction is lost. | user | Round 2: keep both layers; round 3 put both on the same time scale. |
| D9 | What does energy mean for the phase? | A section-scale energy level combining bass-weighted band energy, mid/high energy and onset density, normalized adaptively against the track's own recent range so quiet and loud sources span the full scale; its slope over a few bars separates build-up from peak and cool-down from warm-up. | planner assumption (confirm) | No LUFS, flux or onset density exists in app/; the options compare the exact formula. |
| D10 | How do the user's section labels map to the 4 phases? | breakdown at the start of a track (before any drop/groove) = warm-up; breakdown after a drop or groove = cool-down; build = build-up; drop and groove = peak. | user | Round 3 answer. |
| D11 | What ground truth validates the phase detector? | Synthetic energy arcs in unit tests, plus the sectionSpans in .debug-in/fredagain1.bass.json and fredagain2.bass.json (user-labelled, groove/breakdown/build/drop) mapped by D10, checked by a dev-only offline script. The audio stays local. | user | User: use synthetic plus the fredagain labels already logged. |
| D12 | Shared in rhythm: module or hub-wide signal? | A pure, reusable module in app/features/rhythm that each visualizer instantiates (bass ink first). It is not added to the hub or RhythmTracker state, so other visualizers' outputs cannot change. | planner assumption (confirm) | Meets D2 reuse while honouring AC11 and the hub-untouched constraint. |
| D13 | How is build-up told from cool-down when both are bass-cut? | Phase uses bass absence plus high-band trend and onset density, not loudness slope alone. A bass-cut section after a peak starts as cool-down and switches to build-up when highs or onset density rise past a threshold, or once the bass cut lasts past a configured number of bars. Bass-cut before any peak is warm-up until the same rise turns it into build-up. | user | Critic round: 'Cool-down, then build'. |
| D14 | What does a song change do to the phase? | Keep the current phase; only relax the normalization range (widen min/max followers) so the new song re-ranges without dimming the auroras at each mix transition. | user | Critic round: 'Keep last phase'. |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | Add one small allocation-free SectionEnergyTracker (adaptive-normalized level plus two-EMA trend, 4-phase rule with dwell) in the rhythm layer, and wire it into bass ink as a bounce-mode selector with phase scale plus a phase target for auroraDrive, leaving SetDirector and the gate bump untouched. | 5 | 3 | 4 | 4 | 4 | yes | 4.05 |
| O2 | robust | Add a pure, gain-invariant SectionEnergyTracker in app/features/rhythm (percentile-normalized multi-band energy plus onset density, hysteretic level/trend phase machine), a separate BeatTrust gate with a three-mode bounce crossfade, and a phase-scaled aurora target glide, all sitting beside SetDirector so its drop/build reactions stay intact. | 4 | 4 | 2 | 5 | 4 | yes | 3.75 |
| O3 | contrarian | Break the 'new energy module plus new trust machine' assumption: grow the existing EnergyTracker with one section-scale follower pair and a 2-axis (level, slope) classifier, and drive the bounce from the existing motionClock beat clock, treating beatCount only as a phase-reset pulse. | 3 | 3 | 4 | 3 | 3 | yes | 3.2 |
| **O4** (chosen) | hybrid | O1's small additive structure (a pure SectionEnergyTracker in app/features/rhythm, dB min/max normalization, two-EMA trend, 4-phase rule with hysteresis and dwell, phase-target aurora glide), plus from O2 a separate pure BeatTrust module with an inter-beat interval ring, a reseed on songChangeCount and long silence, a SetDirector drop fast-path to peak, the out-parameter step contract, and an offline phase check that runs the real WAV through the app's rhythm and hub pipeline like the scorecard does. | 5 | 4 | 3 | 5 | 4 | yes | 4.25 |

## Decision

**O4**: O1's small additive structure (a pure SectionEnergyTracker in app/features/rhythm, dB min/max normalization, two-EMA trend, 4-phase rule with hysteresis and dwell, phase-target aurora glide), plus from O2 a separate pure BeatTrust module with an inter-beat interval ring, a reseed on songChangeCount and long silence, a SetDirector drop fast-path to peak, the out-parameter step contract, and an offline phase check that runs the real WAV through the app's rhythm and hub pipeline like the scorecard does.

O4 keeps O1's small additive footprint (best fit, leaves SetDirector, EnergyTracker, motionClock and the shared gate bump alone) and adds the pieces from O2 that de-risk the two hard parts: beat trust as its own testable module, and real-audio validation against the user's fredagain labels. O3 moves EnergyTracker and changes motionClock, which risks the existing drop reactions and other consumers.

**Approach:**
- S1: app/features/rhythm/sectionEnergy.ts. Input per frame: bass-weighted low, mid and high band energy plus onset rate from rhythm.state.bandOnsets, and an optional drop flag. Combine in dB, normalize against slow min/max followers (about 30 s decay, frozen under the noise floor), level = ~3 s EMA, trend = level minus ~6 s EMA. Phase rule with enter/exit hysteresis and 2 s minimum dwell; warm-up vs cool-down decided by whether a peak has been seen since the last reseed (D10). Drop flag promotes to peak immediately. Reseed on songChangeCount or long silence.
- S2: scripts/phase-check (dev only, like scorecard): decode each WAV, run the app's rhythm and hub pipeline and the tracker offline, map sectionSpans by D10, print per-phase and overall agreement and drop-to-peak latency; tuning constants overridable with --set NAME=VALUE.
- S3: bass-ink/beatTrust.ts (pure): bpm, tempoConfidence hysteresis, beatCount stall age, interval ring within +/-15% of 60/bpm; writes mode weights beats/phase/swell crossfaded over about one beat. bass-ink/bassInkBounce.ts composes the beats pulse (fired on beatCount increments), the beatPhase pulse sized by presence, and the existing swell; multiplies by a glided phase scale. Feeds only the main bounce; Focused, glow and micro reactions keep their current inputs.
- S4: stepAuroraDrive takes the phase and glides speed and intensity toward per-phase targets in auroraConfig with a one-pole smoother sized for 2-6 s, clamped under the bloom cap.
- S5: telemetry columns secLevel, secTrend, secPhase, bounceMode; read-only stats; docs in debug-harness.md and audio-presentation-audit.md; full CI and scorecard:check.

## Design

A new pure SectionEnergyTracker turns per-frame band energies and onset rate into a gain-invariant level, a trend and one of four phases (warm-up, build-up, peak, cool-down). Bass ink feeds it each frame and uses the phase in two places: a phase scale on the main bounce, and per-phase aurora targets with a 2-6 s glide. The main bounce comes from a BeatTrust module choosing among the tracker's beats (beatCount), a beatPhase pulse sized by bass presence, or today's swell, crossfaded. Micro reactions, Focused, glow, SetDirector and the hub stay as they are.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| SectionEnergyTracker | Level, trend and phase from band energy and onset rate | app/features/rhythm/sectionEnergy.ts |
| BeatTrust | Mode weights beats/phase/swell | app/features/visualizers/bass-ink/beatTrust.ts |
| bassInkBounce | Main bounce composition and phase scale | app/features/visualizers/bass-ink/bassInkBounce.ts |
| auroraDrive | Phase-target glide for speed and intensity | app/features/visualizers/bass-ink/aurora/auroraDrive.ts |
| phase-check | Dev-only offline agreement report | scripts/phase-check/ |

### Contracts (freeze before dependent work)

- **C1 SectionEnergyTracker** (module API): createSectionEnergyTracker(config) returns { state: SectionEnergyState, step(input: SectionEnergyInput, dtSeconds: number): void, reset(): void }. SectionEnergyInput { bassLevel: absolute low-band level (not hub per-band normalized); mid, high: absolute levels as readBandLevels gives the aurora; bassPresent: 0..1 bass presence; onsetRate: decayed count per second of bandOnsets threshold crossings (computed by a small helper in the same module); songChangeCount: number; drop?: boolean, an optional caller cue documented as outside the module's core }. SectionEnergyState { level: 0..1; trend: -1..1; highTrend: -1..1; phase: SectionPhase (0 warm-up, 1 build-up, 2 peak, 3 cool-down); hasPeaked: boolean }. Phase rule per D13; song change per D14; dt clamped to config.maxDt; state mutated in place, no allocation. Frozen after S2's tuning; later changes need a plan revision.
- **C2 BeatTrust** (module API): createBeatTrust(config).step(rhythm: Readonly<RhythmState>, dtSeconds, out: { beats: number; phase: number; swell: number }): void. Weights sum to 1; beats > 0 only when bpm > 0, tempoConfidence passed the enter threshold (exit lower), beatCount advanced within 1.5 periods, and recent intervals sit within the tolerance band; phase > 0 only when beatPhase is defined. Weights move toward targets over about one beat.
- **C3 Bounce composition** (function): composeBassInkBounce(weights, beatPulse, phasePulse, presence, swell, phaseScale): number; phasePulse is shaped from beatPhase and multiplied by presence; the sum is multiplied by phaseScale. bassInkConfig gains phaseScale per phase (defaults 0.5, 0.75, 1, 0.5), the beat pulse decay, and sectionPhase.enabled (default true; false forces phaseScale and aurora phase weight to neutral, a documented kill switch).
- **C4 Aurora phase target** (function signature): stepAuroraDrive gains a phase argument and outputs a glided phaseTarget (0..1, per-phase values in auroraConfig, one-pole glide sized for 2-6 s, starting on detection). mapAurora blends it in: intensity = min(auroraCap, auroraCap * mix(existingIntensity / auroraCap, phaseTarget, phaseWeight)) and speed = tempoRate-held base speed * mix(1, phaseSpeed(phaseTarget), phaseWeight), with phaseWeight about 0.7 so the phase dominates when mid/high content falls in a bass-cut build. auroraCap and the tempoRate hold are unchanged.
- **C5 Telemetry and stats** (dev telemetry): bass-ink telemetry appends columns secLevel, secTrend, secPhase, bounceMode (0 beats, 1 phase, 2 swell, the dominant weight); existing column order is unchanged so debug:summary and scorecard:live keep parsing. Read-only phase and energy stats are shown in bass ink.

### Data

No persisted data. Tuning constants in bassInkConfig.ts, auroraConfig.ts and a sectionEnergy config next to the tracker. Ground truth is the existing fredagain .bass.json sectionSpans (local audio, not committed).

### UX

Warm-up and cool-down: smaller bounce, slow dim auroras. Build-up: bounce and auroras rise over a few seconds. Peak: full bounce, fastest and brightest auroras. All transitions glide; mode switches crossfade.

### Accessibility

No new controls. Brightness stays under the existing bloom cap, and phase changes are glides with no hard flashes.

### Security and privacy

Client-side only; no data leaves the browser. Local audio is never committed.

### Observability

Four new DEV telemetry columns and read-only stats; the phase-check script prints agreement and drop latency per track.

### Rollout and rollback

Ships as a feat PR (minor bump) with sectionPhase.enabled = true; flipping it to false in bassInkConfig is the documented one-line kill switch, and a full revert is one PR. Check the Cloudflare preview URL and npm run dev with a real source, compare debug:viz runs on fredagain1/2 before and after, and look at two unlabelled .debug-in tracks by eye as a held-out check. Roll back from the Cloudflare dashboard if production looks wrong.

## Test strategy

- **Unit:** sectionEnergy.test.ts: synthetic intro/build/drop/outro arc (AC1); +12 dB gain shift (AC3); bass-cut after peak starts cool-down then turns build-up on rising highs (D13); hub-style per-band-normalized input documented as unsupported; dt clamp, reset, song change and silence restart (AC12); cold start to peak within 10 s (AC13); fixture agreement from the committed fredagain feature files (AC2). beatTrust.test.ts: each untrusted condition and hysteresis, crossfade length and per-frame delta bound (AC5, AC6). bassInkBounce.test.ts: phase scale ordering, kill switch neutral, micro inputs unchanged (AC7). auroraMapping/auroraDrive tests through mapAurora: monotonic rise and fall, glide 2-6 s, auroraCap respected, bass-cut build still rises (AC8, AC9).
- **Integration:** useBassInkScene tests with the injected fake tracker: beatCount increments produce bounce peaks in beats mode and the new telemetry columns appear after the existing ones (AC10). Dev phase-check over the real WAVs reproduces the fixture agreement and runs the offline bounce check against .beats.json (AC4, AC14).
- **End-to-end:** Existing Playwright suite unchanged and green; bass-ink visual baseline may need a regenerate if the idle frame changes.
- **Manual:** npm run dev with a real source on bass ink: watch warm-up dim, build-up rise, drop peak, and bounce locked to beats; debug:viz on fredagain1/2 and a no-beat track to see each bounce mode.
- **Non-functional:** No per-frame allocation (preallocated state and out objects); scorecard:check unchanged for all other visualizers (AC11); coverage at or above 95%.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | Thresholds tuned on two short clips overfit and misclassify other tracks | medium | medium | Per-track and per-phase floors in AC2, a manual held-out look at two unlabelled tracks, all constants in config with --set overrides, and the sectionPhase.enabled kill switch. |
| K2 | Groove and drop are both peak by D10, so a groove after a breakdown may look the same as a drop and the release feels flat | medium | low | SetDirector's short-term drop reactions stay on top of the peak phase (D8). |
| K3 | Beat trust flaps on swung or jittery tracks, so the bounce keeps switching mode | medium | medium | Enter/exit hysteresis, about one-beat crossfade, and an interval tolerance in config; unit tests for each edge. |
| K4 | Range followers have not settled on the first section, so the start of a track is misread | high | low | Warm start defaults to warm-up; the 70% metric is measured after the first labelled section. |
| K5 | The phase target fights the existing aurora song-energy curve, or pushes luminance over the bloom cap | low | medium | Phase target multiplies the existing drive within its cap; unit test asserts the cap. |
| K6 | Bass-cut builds and breakdowns stay hard to separate even with high-band trend and onset density | medium | high | S1 measures separability on the real labelled spans before the rule is written; if it fails, the bars-based fallback of D13 still turns a long bass cut into build-up. |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Feature study and derived fixtures: Dev-only phase-check script runs fredagain1/2 through the app's rhythm and hub pipeline, prints per-labelled-span level, highTrend, onset rate and bass presence to confirm build-up vs cool-down separability (D13), and writes small committed per-frame feature fixtures (no audio) for CI |  | AC2 | C1 | R1 | M | scripts/phase-check/, app/features/rhythm/__fixtures__/, package.json |
| S2 | SectionEnergyTracker module: Pure, allocation-free tracker per C1, tuned on the fixtures, with synthetic, gain, lifecycle, cold-start and fixture-agreement tests; C1 frozen at the end | S1 | AC1, AC2, AC3, AC12, AC13 | C1 | R2 | M | app/features/rhythm/sectionEnergy.ts, app/features/rhythm/sectionEnergy.test.ts |
| S3 | Beat-trusted main bounce with phase scale: BeatTrust and bounce composition wired into bass ink with telemetry columns secLevel, secTrend, secPhase, bounceMode; offline bounce check against .beats.json added to phase-check; decide the bass-ink visual baseline here | S2 | AC4, AC5, AC6, AC7, AC14 | C2, C3, C5 | R2 | M | app/features/visualizers/bass-ink/beatTrust.ts, app/features/visualizers/bass-ink/bassInkBounce.ts, app/features/visualizers/bass-ink/useBassInkScene.ts, app/features/visualizers/bass-ink/bassInkConfig.ts, scripts/phase-check/ |
| S4 | Phase-driven aurora glide: Aurora phase target glided in stepAuroraDrive and blended in mapAurora under auroraCap, tested through mapAurora | S2 | AC8, AC9 | C4 | R2 | S | app/features/visualizers/bass-ink/aurora/auroraDrive.ts, app/features/visualizers/bass-ink/aurora/auroraConfig.ts, app/features/visualizers/bass-ink/aurora/auroraMapping.ts |
| S5 | Stats, docs, kill switch and full check: Read-only phase and energy stats, the sectionPhase.enabled kill switch, docs in debug-harness.md and audio-presentation-audit.md, then full CI and scorecard:check | S3, S4 | AC10, AC11 | C5 | R1 | S | app/features/visualizers/bass-ink/BassInkPage.tsx, docs/agents/debug-harness.md, docs/agents/audio-presentation-audit.md |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | Should a later PR lift the section energy into the hub so other visualizers read one shared instance? | user | no |

## Critic pre-mortem

Passes: 1. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | blocker | The D10 label mapping and the 'level + trend' phase rule (S1/C1) contradict the real ground truth. In fredagain2.bass.json the labelled 'build' spans are 18.8-43.1 s (24 s) and 67.7-84.4 s (17 s). In fredagain1 the build is 52.2-57.3 s (5 s). These are breakdown/filter-sweep builds where bass is cut, so energy is flat or low (SetDirector itself enters 'build' on a bass dip, setDirector.ts:170-193). The O1/O4 rule says trend > +t gives build-up and low and flat gives warm-up, or cool-down once hasPeaked. A long low-energy build after a peak will therefore read as cool-down, not build-up. A 5 s build against a ~3 s level EMA, a ~6 s trend EMA and a 2 s dwell can never reach build-up before the drop arrives. The 70% target can be met mostly by peak/cool-down time while build-up, the phase the user cares most about ('buildup and release'), is never detected. | Changed: D13 (user-confirmed) uses bass absence plus high-band trend and onset density with a bars-based fallback; new S1 measures separability on the real spans before the rule; AC2 adds build-up recall at least 50%. |
| F2 | high | AC2 and the success metric are weak and circular. Thresholds are tuned on fredagain1/2 (S2 says 'tune S1 constants until it passes') and then validated on the same two files, with no held-out track. The metric excludes the first labelled section. In fredagain1 that section is a 41 s groove, which D10 maps to peak, so the first 41 s of a 87 s clip is never scored. The score is then taken over about 45 s with several short spans. fredagain1 has no warm-up at all and fredagain2 has one 17 s warm-up. A tracker that starts in warm-up (K4 warm start) and ignores the 30 s min/max settling shows this exclusion hides a real failure. A viewer who opens a track mid-groove sees dim, slow auroras for the first 30+ s. | Changed: AC2 scores the whole labelled time with per-track (60%) and build-up recall floors; AC13 adds cold start to peak within 10 s; rollout adds a held-out look at two unlabelled tracks; 70% is a floor checked by a committed fixture test. |
| F3 | high | The tracker's input source is unspecified and the likely sources break normalization. C1 takes low/mid/high plus onsetRate, but the brief and auroraDrive.ts comments say the hub's bands are scaled to each band's own recent loudest, so a quiet breakdown reads near 1 and a gap is normalized upward. The brief also says the director reads bass, not full-band loudness. rhythm.state.bandOnsets is a per-frame 0..1 peak-held onset strength (types.ts:20-21), not an onset rate, so 'onset rate' has no existing producer. If S1 is built on hub-scaled bands, level collapses and AC3 (gain invariance) passes trivially in unit tests while the real pipeline fails. Using dB plus min/max normalization on an already-normalized input also double-normalizes. | Changed: C1 names absolute bass, mid and high levels (not hub per-band normalized), bass presence, and defines onsetRate as a decayed count of bandOnsets threshold crossings; a unit test documents per-band-normalized input. |
| F4 | high | Coupling and double-driving of the aurora and bounce. D8/K5 keep the existing aurora energy curve (mid/high song energy, 90 s reference, tempoRate), and the phase target is multiplied on top. The existing reference follower normalizes level against the loudest in 90 s, so on a short clip the aurora is already a function of the same mid/high energy, and the result is a product of two slow lagged signals. AC8's 'monotonic rise through build-up' can fail because in a breakdown-build the mid/high content (the existing input) falls while the phase target rises. stepAuroraDrive currently only outputs energy and tempoRate (auroraDrive.ts:53-84), with intensity and speed mapped later in mapAurora. C4 says it 'glides speed and intensity', but the plan never says where the phase scale lands, so the tempoRate hold and the bloom cap in auroraMapping.auroraCap are not named as touched or unchanged. Separately, the SetDirector drop fast-path (S1 drop flag) couples the new tracker to bass-ink-only SetDirector, which defeats D2/D12 'shared in rhythm' (the rhythm module takes a bass-ink concept). | Changed: C4 states the blend in mapAurora with phaseWeight about 0.7 under the unchanged auroraCap and tempoRate hold, and AC8 is tested through mapAurora including a bass-cut build; the drop cue is an optional caller input outside the module's core. |
| F5 | high | AC4's pass criterion is tautological and AC5's 'no visible jump' is unobservable. 'Bounce peaks within about 40 ms of tracker beats' measures the code against beatCount increments it fires on. It says nothing about alignment with real beats, which is what the user asked for ('follow the beat/bassline'). The repo has fredagain*.beats.json ground truth that the plan never uses for the bounce. The tracker declares beats causally with some latency, so locking to beatCount may lag audible kicks. 'Crossfade with no visible jump' has no numeric bound, such as maximum per-frame bounce delta or crossfade duration. | Changed: AC4 measures bounce peaks against the .beats.json labels (median 50 ms, p90 100 ms); AC5 bounds the crossfade to 0.8-1.2 beats and the per-frame change to 0.1 of full scale. |
| F6 | medium | D6 (planner-assumption) trust thresholds are the riskiest untested guess for the user's central ask. The +/-15% interval band, 1.5-period stall age and confidence enter/exit are all unmeasured. Tracker beats on real tracks commonly include half/double-time corrections and jittered declarations (the repo has trace:beats and eval:rhythm for this). Strict rejection pushes real tracks to phase mode, where timing comes from beatPhase, which is itself undefined until a beat is found. The tracker may also skip a beat on a tempo change without being 'untrusted', creating a double-length interval that trips the band. K3 rates this medium/medium but S3 has no data-driven calibration step, unlike S2 for the phase. | Changed: new AC14 replays BeatTrust offline on fredagain1/2 and a no-beat or non-4/4 track, with mode coverage and flap-rate limits; S3 delivers it. |
| F7 | medium | Slice and contract ordering gaps. C2-C5 in the chosen option are one-line names in O4's contracts array. The full definitions exist only in design.contracts, so check they are frozen before dependents: S3 and S4 depend only on S1, but S3/S4 consume the phase and thresholds that S2 tunes, and S2 can change the C1 semantics (hasPeaked, phase rule, input fields) after S3/S4 are built. A S2 retune that changes the phase boundaries invalidates the AC7/AC8 numeric tests. S5 also edits useBassInkScene.ts, which S3 edits, and AC11 e2e baseline 'may need regenerate' is deferred to the end. The risk class is also uneven: S3 and S4 are R2 but S2 (which determines the phase correctness) is R1. | Changed: S3 and S4 now depend on S2, which freezes C1 after tuning; telemetry columns moved into S3; the baseline decision is in S3; S2 raised to R2. |
| F8 | medium | Reset and state-lifecycle edge cases are not in any AC. Missing: source switch or pause (the scene recreates bump/swellBump on source loss, useBassInkScene.ts:692-696, but the tracker's 30 s min/max followers and hasPeaked are not tied to that), silence handling inside the tracker versus SetDirector's separate silence logic (two independent definitions of 'silence' can disagree), a very short or very long track, and dt spikes after a tab is backgrounded (rAF dt can be seconds, which would slam one-pole smoothers and 2 s dwell timers). A song change mid-set reseeds to warm-up per C1, which on a DJ mix means each crossfade dims the aurora until the next peak is detected. | Changed: AC12 covers dt clamping, reset on source loss, silence restart and song change; D14 (user) keeps the phase on song change. |
| F9 | medium | AC1 and the user-facing goal conflict on timing. D1 promises a 2-4 s reaction, but S1's design (3 s level EMA, 6 s trend EMA, 2 s min dwell, hysteresis) has a built-in lag of roughly 4-8 s before a boundary is detected, while AC1 allows 4 s and AC2 allows 2 s only for drops (through the fast-path). Build-up and cool-down boundaries have no latency bound on real audio. The 2-6 s aurora glide is applied on top, so a cool-down can be visible 10 s or more after the actual breakdown start. For 5-10 s sections (fredagain1 breakdown is 10 s, build 5 s) the visual would be late for most of the section, which defeats 'buildup and release'. | Changed: AC2 bounds the median phase-start latency at 4 s on real tracks, and C4 starts the glide on detection; D13 adds rising-highs and bass-cut cues so build entry does not wait on the loudness slope. |
| F10 | low | Smaller gaps. The phase-check script path differs between options (scripts/phaseCheck.ts versus scripts/phase-check/), and S2 draft_paths lists only package.json and the directory, with no entry in the scorecard/CI config. If it is dev-only, coverage 95% over app/** does not cover it, but the shared tracker module must be pure enough to bundle with esbuild --packages=external like scorecard. Audio is local, so CI cannot run AC2, meaning the 70% claim is never regression-guarded. Rollout says 'no flag', but a misclassifying phase now dims the main visual for all bass-ink users, and the only rollback is a revert. | Changed: S1 commits derived feature fixtures (no audio) so a CI unit test guards AC2; script path fixed to scripts/phase-check/; sectionPhase.enabled kill switch added to C3 and rollout. |

## Hand-off

A wf-build draft DAG with 5 task(s) and 5 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `904a1324b661cc93`).
