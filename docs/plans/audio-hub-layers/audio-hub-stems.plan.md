# Audio hub focused signals for cubes and bass-ink
> Double-diamond plan `audio-hub-stems` revision 1 | status **final** | lane full | risk R2 | base c03849a0890f | updated 2026-11-30T02:32:31.265Z
_Generated from plan.json by dd_plan.py. Edit plan.json, not this file._
## Request

> Since we show all audio data in the cubes and bass-ink visualizations, it makes the visualizations look very muddy.  We should aim to only have the music react to the things you expect a visualization to react to in music.  It should be reacting to the most obvious rhythm aspects of the song.  For example, you'd expect the bass line to be obvious, as well as whatever feels 'closest' when listening to the song.
> 
> Context: right now, the cubes and bass-ink visualizations show all audio data at all times.
> 
> Requirements: add new tools in the audio hub that allows visualizations to tap into specific pieces of the audio. These tools can include something like a bassline, tempo, vocals, lows mids highs, etc. Do research on this now to see what other pieces of the audio would be useful.
> 
> Scope and non-goals: no modifications to dancing-character or trio-wave. If any recommendations come up, mention them in results so I can determine whether to action on them.
> 
> Verification: visualizations more refined; visualizations aren't reacting to every data point in the audio. Branch off of origin main.

## Problem

Cubes and bass-ink drive most of their motion from the full FFT spectrum every frame (cubes: updateBandLevels over all bins; bass-ink: bassLevel plus SpectrumField over the whole spectrum), so every partial, pad and reverb tail moves something and the scenes read as muddy. Listeners expect visuals to follow the obvious rhythmic layers: the bassline, the kick/snare, and the most prominent foreground element. The audio hub already exposes six bands, four onset kinds, beat/tempo, sections and gateBass, but nothing that describes musical layers (lead/vocal presence, percussive vs harmonic, brightness, build/drop dynamics), and the two visualizers do not use the onsets at all.

**Users:** Viewer watching cubes or bass-ink while music plays, who expects the visuals to visibly follow the bass and the beat rather than flicker with everything; Developer of a visualizer who wants to subscribe to a named musical layer (bassline, drums, lead, bands) instead of hand-mapping FFT bins

**Evidence:**
- context-brief: cubes useCubesScene.update feeds the spectrum into updateBandLevels (cubes/bands.ts); bass-ink useBassInkScene.update feeds the full spectrum into SpectrumField.update
- docs/agents/audio-presentation-audit.md: cubes.out reacts on 16 of 61 hits
- docs/agents/audio-alignment-findings.md: kick versus bass is not solved
- app/features/audio/hub/types.ts: AudioHubSnapshot exposes bands, onsets (kick, bass, snare, highs), beat, section, gateBass; frozen as contracts C5 and C1
- Research: median-filter harmonic/percussive separation (FitzGerald 2010) has causal low-latency variants; Meyda-style descriptors (centroid, flatness, flux, rolloff) are cheap per-frame features used for visualisation

## Goals

- Add named musical-layer signals to the audio hub that a visualizer can read per frame without touching FFT bins: at least bassline, drums (kick/snare/hats accents), low/mid/high bands, tempo/beat, a heuristic lead/vocal presence and a percussive-versus-harmonic and brightness descriptor
- Each layer signal is salience-gated: it stays quiet until its layer clearly stands out (adaptive threshold against its own recent history), so consumers react to events rather than to every data point
- Rework cubes and bass-ink to react by default only to these focused layers, keeping the old full-spectrum mapping behind a control toggle for comparison
- Add a dominant-layer signal (which layer is most prominent now, with hysteresis) as a separate late slice that cubes and bass-ink use for their main accent
- Document the new hub signals so the next visualizer can use them

## Non-goals

- No change to dancing-character or trio-color-wave code, behavior or scorecard results; recommendations for them go in the results only
- No ML source separation or model download; vocals are a heuristic presence estimate
- No breaking change to the existing AudioHubSnapshot fields or their meaning (contracts C5, C1)
- No three.js upgrade, no new runtime dependency
- No per-signal picker UI; one focused/full toggle per visualizer

## Success metrics

- In debug:viz telemetry over the .debug-in tracks, the share of frames where the focused reaction channel is near rest between hits rises versus the full-spectrum mode (reaction is sparser and peaks line up with kick/bass onsets)
- cubes reaction hits against tapped beats improve over the audit's 16 of 61 for cubes.out
- scorecard:check passes with no blocking regression; dancer cells unchanged
- Bundle stays within the 348.5 kB total JS budget or the raise is justified in the PR

## Constraints

- Hub types are contract-frozen (C5, C1): new signals are additive only; existing fields keep their meaning
- No allocation per frame; hub snapshot is preallocated and updated in place; never copied into React state
- Logic lives in framework-free classes/pure functions; specs beside files; 95% coverage
- Feature extraction must not add perceptible latency: computed from the existing worklet frames (FFT_SIZE 1024) or the existing analyser, no long look-ahead
- dancing-character and trio-color-wave files are not edited; scorecard:check and scorecard:order (AC11) stay green
- Bundle budget .size-limit.json 348.5 kB total JS

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | the hub is running on a source | a visualizer reads the hub snapshot each frame | it can read named layer signals for bassline, drums (kick, snare, hats), low/mid/high bands, lead/vocal presence, percussive-versus-harmonic balance and brightness, each 0..1, without reading FFT bins, and existing snapshot fields are unchanged |
| AC2 | a synthetic track with a steady pad and periodic kicks | the layer signals are computed offline in a unit spec | the drums/kick layer peaks within one frame of each kick and returns near rest between kicks while the pad does not raise it, and the lead presence stays low |
| AC3 | a synthetic track with a harmonic tone in 300 Hz-4 kHz over drums | the layer signals are computed in a unit spec | lead/vocal presence rises while the tone plays and falls when it stops, and percussive-versus-harmonic balance moves toward harmonic |
| AC4 | cubes is open with the default control values | music plays | cube motion is driven only by the focused layer signals (bassline, drums, beat) and not by the per-bin spectrum, and a toggle in the control panel switches back to the full-spectrum mapping |
| AC5 | bass-ink is open with the default control values | music plays | the SpectrumField texture rows are written from gated HubLayers values (one column group per layer, shaders and cloud/core setSpectrum unchanged) instead of the raw spectrum, accents come from the layers, and the focused toggle restores the raw-spectrum field |
| AC6 | the change is complete | format:check, lint, typecheck, test:coverage, build, size, test:e2e and scorecard:check run | all pass, dancing-character and trio-color-wave files are unchanged in the diff, and dancer scorecard cells are unchanged |
| AC7 | debug:viz recordings in focused and full mode of drums-128.wav, imyourgirl.wav, syncopationbass2.wav and one no-kick .debug-in track, scored with debug:summary --reaction against the tapped .beats.json | the cubes slice and the bass-ink slice are each measured before merge | focused mode reacts on at least the full-mode share of tapped hits, has at least 30 percent fewer reactions off the hits, and on the no-kick track still reacts on at least half of the tapped beats; the numbers are written into docs/agents/audio-presentation-audit.md |
| AC8 | a developer adds a visualizer | they read docs/agents/architecture.md | it lists every hub layer signal, its range, latency and what it reacts to |
| AC9 | a synthetic track whose prominent layer switches from drums-only to a sustained lead tone and back | the dominant-layer signal is computed in a unit spec | it reports drums, then lead, then drums, switching at most once per change and not within its hysteresis hold time |
| AC10 | cubes and bass-ink in focused mode and a dominant layer that changes | the dominant index changes | each scene changes only its accent colour/shape to the dominant layer's style, never its primary bass pulse, verified by a pure-step spec |
| AC11 | no audio source, or silence | the layer reader updates | every layer reads 0 and dominant reads -1, and after a source swap, a remount or a frame gap over 250 ms the gates restart without a flash, covered by specs |
| AC12 | a non-zero user sync offset | the layer reader updates | every layer, including the spectral descriptors, describes the hub's render time (descriptors read from a time-stamped ring), verified by a spec with a 100 ms offset |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | How are vocals detected? | Heuristic lead/vocal presence from DSP (mid-band harmonic energy, low spectral flatness, sustained), no ML model | user | Keeps bundle and CPU within budget next to WebGL |
| D2 | Keep the old full-spectrum reaction? | Focused mapping is the default; a control toggles back to full spectrum | user | Allows side-by-side comparison and an easy rollback |
| D3 | Delivery order | Hub signals first, then cubes, then bass-ink, each its own verifiable slice | user | Smaller reviewable increments, bisectable |
| D4 | May the frozen hub contract change? | No: the new layer tools get their own types file under app/features/audio/hub/layers/; AudioHubSnapshot and AudioHubReader stay byte-identical | repo-fact | types.ts header: contracts C5/C1 are frozen and a change is an escalation; the isolated reader avoids it |
| D5 | Scope for dancer and trio | Not modified; recommendations listed in results | user | Stated non-goal |
| D6 | Collect a 'closest' signal? | Yes, as a dominant-layer signal with hysteresis, delivered in its own late slice and droppable | user | Useful for picking the main accent, less reliable on dense mixes, so isolated |
| D7 | Framing confirmed? | Yes | user | Full-lane checkpoint |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | Add an additive preallocated `layers` sub-object to the hub snapshot, computed on the main thread in AudioHub.update from existing bands, onsets, gateBass, beat plus a few cheap descriptors from the analyser spectrum, then switch cubes and bass-ink to it behind a focused/full toggle. | 4 | 3 | 4 | 4 | 3 | yes | 3.65 |
| O2 | robust | Compute per-layer features once per worklet frame in a pure LayerFeatures class (causal median-filter harmonic/percussive split, centroid, flatness, per-layer adaptive salience), carry them additively in FeatureBatch to the hub, expose an additive snapshot.layers sub-object plus a late hysteretic dominant-layer step, and rewire cubes and bass-ink behind a focused/full toggle. | 3 | 2 | 2 | 4 | 3 | yes | 2.7 |
| O3 | contrarian | Leave the frozen AudioHubSnapshot untouched and ship an opt-in, separate LayerReader (own class, types file, update, context hook) built on the hub's existing snapshot and onsets, so only cubes and bass-ink pay for the layer math. | 3 | 5 | 4 | 4 | 5 | yes | 4.05 |
| **O4** (chosen) | hybrid | O3's opt-in LayerReader, placed inside the audio hub feature (app/features/audio/hub/layers/) as one shared singleton exposed by useAudioHubLayers(), with its own types file so the frozen AudioHubSnapshot (C5, C1) stays byte-identical, O1's main-thread salience gating over existing hub bands/onsets/gateBass/beat, and a dedicated unsmoothed layer analyser for the spectral descriptors. Cubes and bass-ink opt in behind a focused/full toggle. | 5 | 5 | 4 | 4 | 5 | yes | 4.65 |

## Decision

**O4**: O3's opt-in LayerReader, placed inside the audio hub feature (app/features/audio/hub/layers/) as one shared singleton exposed by useAudioHubLayers(), with its own types file so the frozen AudioHubSnapshot (C5, C1) stays byte-identical, O1's main-thread salience gating over existing hub bands/onsets/gateBass/beat, and a dedicated unsmoothed layer analyser for the spectral descriptors. Cubes and bass-ink opt in behind a focused/full toggle.

O4 keeps O3's zero-risk isolation of the frozen snapshot (dancer and scorecard cannot change) while placing the tools inside the audio hub feature as requested, shares one reader so gates cannot diverge, and reuses O1's existing hub signals instead of O2's worklet changes, which would risk scorecard hashes for an unproven gain.

**Approach:**
- Sources: O3 for isolation and pay-for-use, O1 for reusing hub bands/onsets/gateBass and main-thread computation; O2's worklet path rejected for now (fragile, scorecard hashes).
- app/features/audio/hub/layers/types.ts defines HubLayers and AudioHubLayersReader; hub/types.ts is not edited.
- LayerReader.update(now) calls audioHub.update(now) itself, then reads the hub snapshot and a dedicated analyser spectrum (LAYER_ANALYSER, smoothingTimeConstant 0) and writes the preallocated HubLayers in place; same-time calls are no-ops so both scenes and future consumers may call it once per frame.
- SalienceGate per layer: value against a slow mean plus k times deviation of its own history, fast attack, slow release, 0 at rest; tuned constants in layerConfig.ts.
- Layers: bassline (bands sub+bass with gateBass.pulse), kick, snare, hats (hub onsets decayed by sinceSeconds and gated), low/mid/high (grouped hub bands, gated), lead (300 Hz-4 kHz harmonic energy x (1 - flatness) x sustain), percussive (causal median HPSS-lite ratio), brightness (normalised centroid), beat passthrough (phase, barPhase, tempo, locked).
- DominantLayer (late slice): smoothed scores for drums, bassline and lead, margin plus hold-time hysteresis.
- Cubes and bass-ink gain a focused boolean control (default true); focused drives motion from HubLayers, full keeps today's code path untouched.

## Design

A new opt-in layer reader inside the audio hub feature turns the hub's existing bands, onsets, gateBass and beat, plus a few descriptors from a dedicated unsmoothed analyser, into salience-gated musical layers (bassline, kick, snare, hats, low, mid, high, lead, percussive, brightness, dominant, beat). Each layer rests at 0 until it stands out from its own recent history. Cubes and bass-ink read these layers by default and keep their old full-spectrum path behind a focused toggle.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| LayerReader | Per-frame update of HubLayers in place; calls audioHub.update; idempotent per time | app/features/audio/hub/layers/layerReader.ts |
| SalienceGate | Adaptive threshold, fast attack, slow release | app/features/audio/hub/layers/salienceGate.ts |
| descriptors | Flatness, centroid, causal HPSS-lite, lead presence | app/features/audio/hub/layers/descriptors.ts |
| DominantLayer | Hysteretic argmax over drums, bassline, lead | app/features/audio/hub/layers/dominantLayer.ts |
| useAudioHubLayers | Hook plus context; binds LAYER_ANALYSER while a consumer is mounted | app/features/audio/hub/layers/useAudioHubLayers.ts |
| cubesFocused / inkFocused | Pure focused mappings for the two scenes | app/features/visualizers/cubes/, app/features/visualizers/bass-ink/ |

### Contracts (freeze before dependent work)

- **C1 HubLayers** (type): Preallocated object updated in place: bassline, kick, snare, hats, low, mid, high, lead, percussive, brightness each 0..1 and 0 at rest or with no source; dominant is a LAYER index (drums, bassline, lead) or -1, reserved from S1 and -1 until S5; beat is the hub's HubBeat by reference. Time basis: all values describe the hub render time (sync offset applied). bassline comes from hub bands sub+bass only (not the unshifted gateBass.pulse); kick, snare, hats from hub onsets; descriptors (lead, percussive, brightness) from a ring of time-stamped analyser hops read at render time. Lead, percussive and brightness are slow shaping signals and never drive a primary pulse. Never copied into React state.
- **C2 AudioHubLayersReader** (interface): readonly layers: HubLayers; update(now?: number): void, which updates the hub first, allocates nothing and does nothing when called again with the same time. Resets gates on tracker source change, on consumer mount, and when dt exceeds 250 ms; dt is clamped in every gate; the hub rest path (time reset) also resets.
- **C3 Focused control** (config): Cubes and bass-ink control configs gain focused: boolean, default true; false runs the existing full-spectrum path unchanged.
- **C4 Frozen hub snapshot** (invariant): app/features/audio/hub/types.ts, audioHub.ts and the dancing-character and trio-color-wave folders have no diff.
- **C5 LayerSpectrumSource** (interface): Injected source of analysis hops: LAYER_ANALYSER is an AnalyserNode with fftSize 2048 and smoothingTimeConstant 0 read with getFloatFrequencyData and converted from dB to linear power; a new hop is taken only when at least fftSize/2 samples of audio time passed since the last, stamped with its audio time. Offline specs and replay scripts inject a synthetic or WAV-derived source, the same way the hub accepts an injected gateBass reader. The HPSS-lite median window is time-based (200 ms of hops), not frame-count based; if fewer than 3 hops are held, percussive falls back to the ratio of hub onset strength to hub band energy.

### Data

No persisted data. Tuning constants live in app/features/audio/hub/layers/layerConfig.ts.

### UX

Default view reacts sparsely: bass drives the main scale/ink pulse, kick/snare give accents, lead/brightness shape colour slowly, dominant chooses the main accent. A Focused switch in each control panel restores the old look.

### Accessibility

The switch uses the existing ControlPanel control with a label. Focused mode is expected to reduce motion; AC7's off-hit reduction measures it.

### Security and privacy

Client-side only; no data leaves the browser.

### Observability

Telemetry columns are added in the slice that introduces each signal: S1 bassline, kick, snare, hats, focused; S2 lead, percussive, brightness; S5 dominant. debug:viz and debug:summary --reaction then compare modes. scorecard:check proves only that the hub and dancer did not move; AC7 is the guard for the focused mappings.

### Rollout and rollback

Three PRs per D3 (hub layers, cubes, bass-ink; dominant last). Each visualizer reads its default from one exported constant (CUBES_FOCUSED_DEFAULT, BASS_INK_FOCUSED_DEFAULT); controls are not persisted, so rollback is a one-line PR flipping it (a redeploy) or a Cloudflare dashboard rollback. S3 and S4 each include running the Update visual snapshots workflow for the new switch and reviewing the images.

## Test strategy

- **Unit:** Synthetic spectra and hub snapshots: pad plus periodic kicks (AC2), mid harmonic tone over drums (AC3), drums/lead/drums for DominantLayer with constants from layerConfig.ts (AC9), silence, source swap, remount and 250 ms gap (AC11), 100 ms sync offset (AC12), descriptor cadence at 30, 60 and 144 fps giving the same percussive value within tolerance, a sustained synthetic bass note not raising kick (K5); focused pure steps for cubes and bass-ink including the dominant accent (AC10).
- **Integration:** Scene specs with the shared fakes (injected hub, three renderer) check focused=true never calls updateBandLevels / SpectrumField.update and focused=false does.
- **End-to-end:** Existing Playwright suite covers rendering, controls and WebGL release; the new switch appears in the settings-panel visual baseline (regenerate via the Update visual snapshots workflow).
- **Manual:** npm run dev on .debug-in tracks, compare focused and full side by side for each scene; debug:viz recordings in both modes summarised with debug:summary --reaction into audio-presentation-audit.md.
- **Non-functional:** npm run size in S1 confirms the reader lands in the visualizer route chunks and the total stays within 348.5 kB or the raise is justified; a benchmark spec asserts the reader costs under 0.3 ms per frame on the CI runner (advisory); scorecard:check green and dancer cells unchanged.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | Salience gates too strict on quiet or sparse tracks, so focused scenes look dead | medium | medium | Gate relative to each layer's own history with a floor; tune on .debug-in including no-kick tracks; toggle to full remains |
| K2 | Lead/vocal heuristic fires on pads or guitars | high | low | Use lead only for slow colour/shape, never for primary pulse; document as heuristic |
| K3 | Extra analyser and descriptor loop cost frame time | low | medium | One pass over bins, preallocated buffers, analyser bound only while a consumer is mounted |
| K4 | Bundle exceeds 348.5 kB | medium | low | Layers code lazy-loaded with the visualizer routes; raise budget in the same PR with reason if needed |
| K5 | Kick versus bass confusion carries into kick and bassline layers | medium | medium | bassline uses sustained sub/bass band energy, kick uses onsets only; synthetic sustained-bass spec plus the AC7 measurement on syncopationbass2.wav, a real bass-heavy track |
| K6 | Gate tuning cannot be proven in CI because the .debug-in audio is not committed | high | medium | AC7 measured locally before each scene PR merges and recorded in the audit doc; the toggle and the one-line default constant allow fast rollback |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Hub layers contract and core gated layers: Add hub/layers types (dominant reserved as -1), LayerReader with reset rules, SalienceGate, LayerSpectrumSource with the pinned analyser, useAudioHubLayers; bassline, kick, snare, hats, low/mid/high and beat passthrough on the hub time basis; specs for silence, resets and offset; telemetry for these signals; npm run size check of chunk placement |  | AC1, AC2, AC11, AC12 | C1, C2, C4, C5 | R2 | M | app/features/audio/hub/layers/types.ts, app/features/audio/hub/layers/layerReader.ts, app/features/audio/hub/layers/salienceGate.ts, app/features/audio/hub/layers/layerConfig.ts, app/features/audio/hub/layers/spectrumSource.ts, app/features/audio/hub/layers/useAudioHubLayers.ts |
| S2 | Spectral descriptors: lead, percussive, brightness: Add descriptors on linear power from time-stamped hops: flatness, centroid, time-window HPSS-lite with fallback, lead presence; cadence specs at 30/60/144 fps; telemetry columns | S1 | AC1, AC3, AC12 | C1, C5 | R1 | M | app/features/audio/hub/layers/descriptors.ts |
| S3 | Cubes focused mapping: Cubes reads HubLayers by default via a pure cubesFocused step behind CUBES_FOCUSED_DEFAULT; toggle restores updateBandLevels; AC7 measured for cubes before merge; visual baselines regenerated | S2 | AC4, AC7 | C2, C3, C4 | R1 | M | app/features/visualizers/cubes/cubesFocused.ts, app/features/visualizers/cubes/useCubesScene.ts, app/features/visualizers/cubes/config.ts |
| S4 | Bass-ink focused mapping: Bass-ink focused mode writes gated layer values into the SpectrumField texture rows (shaders unchanged) and drives accents from layers behind BASS_INK_FOCUSED_DEFAULT; raw spectrum only in full mode; AC7 measured for bass-ink before merge; visual baselines regenerated | S3 | AC5, AC7 | C2, C3, C4 | R1 | M | app/features/visualizers/bass-ink/inkFocused.ts, app/features/visualizers/bass-ink/useBassInkScene.ts, app/features/visualizers/bass-ink/spectrumField.ts |
| S5 | Dominant layer: Hysteretic dominant layer (constants in layerConfig.ts) in the reader; cubes and bass-ink pick their accent colour/shape from it, never their pulse; telemetry column; droppable | S4 | AC9, AC10 | C1 | R1 | S | app/features/audio/hub/layers/dominantLayer.ts, app/features/visualizers/cubes/cubesFocused.ts, app/features/visualizers/bass-ink/inkFocused.ts |
| S6 | Docs, audit and full gate: Signal table in architecture.md, focused vs full measurements in audio-presentation-audit.md, dancer/trio recommendations in results, all CI checks and scorecard:check green | S5 | AC6, AC7, AC8 | C4 | R1 | S | docs/agents/architecture.md, docs/agents/audio-presentation-audit.md |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | Should dancing-character or trio-color-wave adopt the layer reader later (for example dancer gate from bassline, trio colour from lead)? | user | no |
| Q2 | Should layers later move into the worklet (O2) if render-rate descriptors prove too coarse? | implementer after S6 measurements | no |

## Critic pre-mortem

Passes: 1. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | high | S4/AC5 say bass-ink's 'ink field' is driven by layers instead of SpectrumField. In useBassInkScene.ts the SpectrumField is a spectrogram texture (field.texture, headCoordinate, rows) that cloud.setSpectrum and core.setSpectrum sample in shaders (lines ~486-487). The plan never says what a layer-driven field contains, so it has no texture or shader input contract. S4 draft_paths list only inkFocused.ts and useBassInkScene.ts, with no cloud/core/shader files. Dropping SpectrumField would blank the main visual, and keeping it fed from the spectrum would fail AC5. | Changed: AC5 and S4 now define the focused field as gated layer values written into the existing SpectrumField texture rows, shaders and cloud/core setSpectrum unchanged; spectrumField.ts added to S4 draft_paths. |
| F2 | high | Mixed time bases. Hub bands, onsets and beat are read at the render time shifted by the user's sync offset. audioHub.ts and types.ts say gateBass.pulse is 'the newest audio, not shifted'. Plan C1 takes bassline from bands plus gateBass.pulse, and takes lead, percussive and brightness from a dedicated analyser read at 'now' (also unshifted). Kick and snare come from shifted onsets. With a non-zero sync offset, bassline, kick, lead and dominant (argmax over them) disagree in time. AC2's 'within one frame' check runs only on synthetic zero-offset input. | Changed: C1 gains a time-basis rule (all layers on the hub render time, bassline from bands not gateBass.pulse, descriptors from a time-stamped hop ring); new AC12 with a 100 ms offset spec; descriptors never drive a pulse. |
| F3 | high | Descriptors are computed on render-rate getByteFrequencyData. That data is dB-quantised bytes, so 'flatness' is not spectral flatness (a ratio of linear powers), and centroid and lead are skewed. With smoothing 0 and an analyser window of 1024 or more samples, a 60 to 144 Hz render loop re-reads identical or overlapping frames. A 'median of the last N frames' HPSS-lite is therefore frame-rate dependent: duplicate frames collapse the median, and throttled or hidden tabs stretch it. The plan's own con says 'frame-rate dependent' but gives no mitigation. The LAYER_ANALYSER fftSize and the N-frame window are unspecified. AC3 is tested only on idealised synthetic spectra. | Changed: new contract C5 pins fftSize 2048, smoothing 0, float data converted to linear power, hop-based advance, 200 ms median window and a fallback; cadence specs at 30/60/144 fps in S2. |
| F4 | high | The muddiness outcome is not measurable by any AC. AC4 and AC5 test an architectural negative (does not read the spectrum). AC7 asks only for 'at least as many tapped hits with fewer off-hit reactions', with no number, track set or tolerance. The baseline is the audit's cubes.out 16 of 61, and the plan itself says kick versus bass is unsolved (audio-alignment-findings.md). Those tapped hits are human-recorded. Also, kick, snare and hats come from onsets that the plan cites as poorly aligned, so focused cubes could get sparser without improving hit alignment. The success metric 'near rest between hits' is easy to satisfy by a gate set too strict (K1). | Changed: AC7 is now quantitative with named tracks, hit share at least full mode, at least 30 percent fewer off-hit reactions and a no-kick liveness floor, measured before the S3 and S4 merges. |
| F5 | medium | Singleton reader lifecycle is under-specified. C2 says 'reset on source change', but the hub snapshot exposes no source-change signal (onReset is internal; section.changeCount tracks songs only). SalienceGate state (slow mean, deviation, running peak) persists across route changes, pauses and hidden tabs. On remount or after a long rAF pause, dt is large or the history is stale, so the first seconds run dead or flash. The analyser is bound only while a consumer is mounted. Two scenes sharing one gate, and idempotence keyed on 'now', also hide a bug when hub.update() resets lastUpdateTime to NaN in rest(). | Changed: C2 specifies reset triggers (source change, mount, dt over 250 ms, hub rest) and dt clamping; new AC11 with specs. |
| F6 | medium | The dominant layer is part of frozen-by-intent C1 and is in the goals as the 'main accent' for both scenes. It lands in S5, after the S3/S4 scene wiring. S5's draft_paths hold only dominantLayer.ts, so the scene accent wiring is in no slice. AC9 tests only the unit, and AC4/AC5 do not mention dominant. S1 also adds telemetry columns for lead, percussive and dominant before those signals exist. The S5 dependency on S4 is spurious. The extra analyser, descriptors and the dominant argmax stack on one reader even though S5 is called 'droppable'. | Changed: dominant reserved in C1 from S1; S5 now includes the scene accent wiring files and new AC10; telemetry added per slice. S5 still depends on S4 because it wires both scenes. |
| F7 | medium | The risk class is under-stated and the rollback is thin. The plan is R2 overall, but S2 to S6 are R1, and the default flips to focused=true in production for two shipped visualizers. D4 relies on 'additive reading' (not editing types.ts), so frozen-contract risk is low. The visual change is large, though, and no fixed tuning is provable in CI. The repo shows no persisted visualizer controls (grep found no localStorage in visualizers), so 'flip the default' means a redeploy, not a user-side setting. The e2e visual baselines change (settings panel), and the plan only says to regenerate them. | Changed: one exported default constant per visualizer, rollback stated as a one-line redeploy or Cloudflare rollback, baseline regeneration explicit in S3 and S4. Risk stays R2: the change is reversible and touches no sensitive boundary. |
| F8 | medium | C4 (frozen hub, no diff) is met by wrapping hub.update(). The reader calls audioHub.update(now) itself, while cubes and bass-ink also call hub.update() today. The plan says the scenes 'use the layers reader' but the dancer path and scorecard replay use the hub snapshot only. The scorecard:check offline replay uses a fixed gateBass reader and no analyser. The LayerReader needs an analyser spectrum, so the offline harness cannot exercise focused cubes or bass-ink, and scorecard:check cannot guard the new mappings (AC6 'green' proves only that nothing else moved). K5 relies on specs for kick versus bass that use synthetic onsets, which the repo says are the unsolved case. | Changed: C5 makes the spectrum source injectable for offline replay; observability states scorecard:check only proves nothing else moved and AC7 guards focused mode; K5 adds the real-track check on syncopationbass2.wav. |
| F9 | low | Assumption that 'closest' means the dominant of drums, bassline and lead via argmax with a 400 ms hold. The listener's 'closest' element is often loudness or stereo-position related, and the plan itself admits the lead heuristic fires on pads and guitars (K2, rated high likelihood). Lead is then excluded from the primary pulse but used by dominant for the 'main accent', which contradicts K2's mitigation. The 'sustain' factor and the argmax margin have no defined constants. | Changed: dominant selects accent colour/shape only, never the pulse (AC10), and its constants live in layerConfig.ts with the AC9 spec. Lead stays a candidate because the user asked for a 'closest' signal. |
| F10 | low | Gaps in edge cases. The ACs have no silence/no-source case (C1 says layers read 0, but no AC checks it), no reduced-motion or accessibility check beyond a label on the toggle, and no check of the CPU cost of the extra analyser. K3 is rated low likelihood with only a vague 'PerformanceStats' check. The 'focused mode reduces motion' claim in design.accessibility is unverified. The 348.5 kB budget was just raised in 6467d6f, and K4 says to lazy-load the layers code, but the reader is imported through the hub feature and the scenes, which may sit in the entry chunk. | Changed: silence AC11, a 0.3 ms per-frame benchmark spec (advisory) and an npm run size chunk check in S1. |

## Hand-off

A verified-diamond draft DAG with 6 task(s) and 5 contract(s) to freeze first is embedded in plan.json under `handoff.verified_diamond` (plan hash `9b5d7e78c36b1643`).
