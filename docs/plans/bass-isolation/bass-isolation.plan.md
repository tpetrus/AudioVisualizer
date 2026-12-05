# Live bass isolation and tracking for DJ sets
> wf-plan plan `bass-isolation` revision 1 | status **final** | lane full | risk R2 | base 99a1a1f53cbe | updated 2026-12-04T20:56:53.249Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Request

> I want to do a deep dive researching how to truly isolate the bass from live music so that we can get better visualizations. often times in a DJ set, the bass is what drives the entire set. Because of this, I want to hardcore deep dive into how to write the best algorithm possible to track the bass live.  This needs to be as deep of a dive as possible. We should also have sample DJ sets to test against to ensure that other sounds that accompany the bass dont drown out reactions to the actual bass, like what is currently happening

## Problem

In DJ sets the bass (kick and bassline) drives the music, but the app's low-end reactions are polluted by other sounds: pads, vocals, snares and broadband transients leak into the bass signals, kick and bassline are confused because they share 20-300 Hz, and the hub's per-band peak normalization and AGC let quiet or masked bass vanish or loud non-bass content fire bass reactions. There is no labelled bass ground truth, no bass scorecard metric and no long-form DJ-mix test audio, so nobody can measure whether a bass change helps.

**Users:** Viewer playing a DJ set or bass-heavy music through tab/device capture who expects visuals to hit with the kick and move with the bassline; Developer tuning visualizers who needs a measurable, repeatable bass benchmark instead of eyeballing debug:viz runs

**Evidence:**
- docs/agents/audio-alignment-findings.md L136: kick vs bass not solved, bassline-kick-120 kick F 0.76, bass F 0.83; no-kick track still gets 0.67 kicks per beat; syncopationbass2 gets almost no bass events
- docs/agents/audio-alignment-findings.md L52: bass has no band and is not scored; band onsets fire on other drums (precision 0.34-0.57)
- docs/agents/audio-alignment-findings.md L75: bass gate opens on a no-kick track in 2 of 4 live plays
- docs/agents/audio-alignment-findings.md L140: the doc itself says the next attempt needs labelled real music from separate drum and bass stems
- docs/agents/audio-alignment-findings.md L79: each visualizer derives its own bass levels (cubes/bands.ts, bass-ink spectrumField/energyEnvelope); only BassPulse and the bass gate are shared
- Scout brief: no WASM/ML dependency, no labelled bass ground truth, no long-form DJ mix in .debug-in

## Goals

- Produce a written research report (in docs/agents/) surveying bass/kick isolation techniques for live audio (crossover filter banks, streaming harmonic-percussive separation, kick template matching / NMF, sub-bass f0 tracking such as YIN/pYIN and low-latency bass f0 methods, sidechain-pump detection, loudness-independent normalization) with measured results on our corpus for each candidate we prototype
- Build a test corpus: generated DJ-style mixes from stems with exact kick-onset and bassline note/energy ground truth (recipes and labels committable, audio regenerable), plus the user's local real DJ-set recordings with tapped/annotated bass labels kept in .debug-in
- Add a bass scorecard: offline metrics for kick detection, bassline note onsets, bass energy envelope correlation and, critically, leakage (false bass reaction when only non-bass content is loud) that plug into npm run scorecard and scorecard:check
- Ship a single shared pure-DSP BassTracker in the rhythm/hub pipeline that emits separate kick and bassline signals (kick onset + strength, bassline energy envelope, bassline note onset, bassline pitch/confidence) robust to accompanying sounds
- Migrate the visualizers that react to bass to the new signals so DJ sets visibly drive them, beating the current pipeline on the scorecard

## Non-goals

- Shipping a neural/ML separation model now (researched and documented as a follow-up only)
- Committing copyrighted DJ-set or track audio to the public repo
- Retuning the tempo/beat tracker beyond what the new kick signal feeds it (tempo ratio errors and slow lock are separate work)
- Upgrading three.js or adding new visualizers
- Full polyphonic transcription or MIDI export of the bassline

## Success metrics

- Leakage, per signal: on kick-absent spans, kick events, and on bass-absent spans, bassline events, while other content is loud, fire at least 5x less often than the named legacy signal (hub kick layer, hub bassline layer, BassPulse); target under 0.1 events per beat, with beats taken from the track's labelled tempo
- Generated mixes (held-out recipes): kick F at 50 ms at least 0.9, bassline note-onset F at least 0.85, bassline envelope correlation with the bass stem at least 0.8, staying within 0.1 with pads/vocals/hats at +6 dB
- Real DJ-set excerpts (local, advisory): kick F at 70 ms at least 0.85 against snapped taps, and per-signal leakage on marked absent spans under 0.1 per beat
- Latency, measured on generated mixes with exact onsets: kick median lag at or below 60 ms end to end, as today; bassline median lag at most 20 ms above the kick's
- BassTracker CPU per frame within 1.5x of the current worklet per frame, checked by hand before merge with the extended bench; bundle within .size-limit.json
- Every genre (house/techno, drum and bass, dubstep/bass music, hip-hop/trap) meets the leakage and kick targets, reported per genre and separately for generated and real audio

## Constraints

- Pure DSP, client-side Web Audio; no ML or WASM dependency in this plan (user decision)
- Per-frame processing runs in the existing AudioWorklet at 10 ms hops with no allocation per frame (AGENTS.md rule 5); logic lives outside React (rule 2)
- Reuse the hub (audioHub, layers) and the existing scorecard tooling instead of parallel pipelines (rule 6); bass-ink's private analyser should move onto shared signals
- Audio never committed; only recipes, labels (.beats.json style, byte-exact, hash-checked) and generator code; scorecard baseline must be updated deliberately
- three.js pinned at 0.186.1; size budget entry 133 kB / total 400 kB gzip; coverage 95% over app/**
- Must work with any sample rate the AudioContext uses (44.1/48 kHz)

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | the stage-decision slice is merged | a developer opens docs/agents/bass-isolation-research.md | it compares at least six bass/kick isolation techniques (crossover filter bank, streaming low-band HPSS, kick template matching, sub-bass f0 tracking, sidechain-pump and beat-grid priors, loudness-independent normalization, plus ML separation as a documented follow-up) with latency, CPU per frame and per-genre scores on held-out generated mixes and on real excerpts for each prototyped one, and names the shipped stage set with reasons |
| AC2 | the committed corpus recipes | the developer runs the corpus generator command | it writes DJ-style mixes (WAV, not committed) covering house/techno, drum and bass, dubstep/bass music and hip-hop/trap with crossfades, filter sweeps, sidechain ducking, a mastering chain and loud non-bass layers, in a tuning set and a held-out set with different seeds and synth parameters, plus byte-stable .bass.json labels with kick onsets, bassline note onsets with pitch, the bass-stem envelope, tempo, kickAbsentSpans and bassAbsentSpans; rerunning yields identical labels |
| AC3 | a real DJ-set recording in .debug-in | the developer runs the bass labelling tool on an excerpt | it records kick and bass-note taps (snapped, optionally, to the nearest low-band transient within the calibrated window) and kick-absent and bass-absent spans to a .bass.json that .gitignore whitelists, is committed byte for byte and is hash-checked by scorecard:check like .beats.json |
| AC4 | the corpus and labels | npm run scorecard runs | the scorecard holds per-track and per-genre bass cells (kick F, bassline note F, envelope correlation, lag median and p95, per-signal leakage per beat) for each named legacy signal and, from the tracker slice on, for the tracker; scorecard:check fails when a blocking bass cell that passed gets worse or a .bass.json hash changes; CI runs one 20-30 s generated mix per genre in scripts/scorecard/synthetic.test.ts with the kick and leakage cells, while real-set cells are local and advisory |
| AC5 | a generated mix with pads, vocals, snares and hats boosted 6 dB and separate spans where the bass is muted and where the kick is muted | the BassTracker processes it | it emits under 0.1 bassline events per beat on bass-absent spans and under 0.1 kick events per beat on kick-absent spans, with the legacy signals' leakage on the same spans recorded beside it |
| AC6 | the BassTracker running in the rhythm worklet | audio plays | the feature batch carries the BassFrame fields under a bumped FEATURE_MESSAGE_VERSION and stride, the hub parses them (covered by a round-trip test), nothing is allocated per frame beyond today's per-post batch buffers, frame times follow the documented convention, kick median lag is at or below 60 ms and bassline lag at most 20 ms above it on generated mixes, and the extended bench shows CPU within 1.5x of the current worklet per frame |
| AC7 | a quiet passage, a loud drop and AGC gain steps of plus and minus 6 dB | the bass signals are read | kick and bassline strength, computed on post-AGC audio as low-band energy over slow broadband loudness, move by less than 10 percent across a gain step with unchanged music and do not rise when only non-bass bands get louder; the AGC-on leakage cell is no worse than AGC-off |
| AC8 | each visualizer that reacts to bass (bass-ink, cubes, the dancing-character bass gate and any other reader in the inventory) | it is migrated | it reads BassFrame instead of its own analyser bins or legacy signals, its live debug:viz bass cells (reaction against taps and leakage on absent spans) are no worse than its pre-migration recording and its leakage improves, and e2e and visual checks pass |
| AC9 | the plan's work is complete | the results are written up | the research report and scorecard give before and after numbers per genre, separately for held-out generated mixes and real excerpts (the generated targets alone do not close the plan), plus a prioritized next-iteration list including the ML follow-up, ready as input to the next wf-plan session |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | What should bass reactions follow? | Split both: separate kick and bassline signals | user | Fixes kick/bassline confusion and lets visualizers react to each |
| D2 | Where does test audio come from? | Both: generated DJ-style mixes from stems with exact ground truth, plus the user's local real DJ sets with tapped labels | user | Reproducible ground truth plus real-world mixing quirks |
| D3 | Is ML allowed? | DSP first; ML researched and documented as a later follow-up | user | No bundle/CPU/tooling cost now; ML judged with the new benchmark later |
| D4 | Scope | Research report, corpus, bass scorecard, shared BassTracker, migrate visualizers | user | Confirmed framing |
| D5 | Which visualizers migrate? | All bass consumers, one slice each | user | Biggest visible win |
| D6 | Genres covered | House/techno, drum and bass, dubstep/bass music, hip-hop/trap | user | Each stresses a different bass kind |
| D7 | Latency budget | Kick at today's latency; bassline may lag up to about 20 ms more | user | Low notes need longer windows |
| D8 | Iteration model | This plan is the first pass; its exported plan and results feed a new wf-plan session to iterate | user | User wants multiple wf-plan passes; AC9 makes the output a clean input |
| D9 | Audio in the repo | Never commit audio; commit generator code, recipes and byte-exact label files only | repo-fact | AGENTS.md: repo is public, .debug-in audio is local, labels are hash-checked |
| D10 | Where does per-frame bass DSP run? | In the existing rhythm AudioWorklet feeding the hub, at 10 ms hops | repo-fact | rhythmProcessor.worklet.ts and audioHub already carry band features; reuse rule 6 |
| D11 | Stem sources for generated mixes | Synthesize stems in-repo (extend npm run ground-truth) as the committed baseline, and optionally read the user's own local stems or CC-licensed stems; the report must check each external dataset's licence before use | planner assumption (confirm) | MUSDB18 is non-commercial/educational, Slakh's licence is unclear, UnmixDB is CC BY 4.0 Mixotic material; synthetic stems avoid licence risk |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | Add one allocation-free BassTracker class that reuses worklet band energies (sub/low split with kick-vs-sustain split by envelope shape plus a cheap zero-crossing pitch tracker), score it through the existing scorecard with synthetic-stem labels from ground-truth, then swap visualizers onto the hub signals. | 4 | 3 | 4 | 3 | 4 | yes | 3.6 |
| O2 | robust | Measurement-first multi-stage pure-DSP BassTracker in the rhythm worklet (high-res low-band analysis, low-band-only streaming HPSS, kick template matching, sub-bass f0 tracker, level-independent normalization), each stage a flag-ablatable scorecard column, benchmarked on a synthetic-stem corpus plus tapped real sets. | 4 | 2 | 1 | 5 | 4 | yes | 3.05 |
| O3 | contrarian | Skip spectral separation: fix level-independent normalization and leakage first, then track kick and bassline in the time domain (IIR low-pass chain, envelope-shape classifier) with beat-grid and sidechain-pump priors, and let the corpus and scorecard decide what extra machinery is justified. | 4 | 3 | 3 | 4 | 4 | yes | 3.55 |
| **O4** (chosen) | hybrid | Hybrid of O3 and O2: build the corpus and scorecard first. Then run every candidate technique as an offline prototype in a script lab: the LR low-band chain, low-band HPSS, a kick template, YIN f0, the pump/grid priors and normalization schemes, each ablatable. Ship to the worklet only the stages that earn their CPU on the scorecard, starting from O3's time-domain chain and ratio normalization. | 5 | 4 | 2 | 5 | 5 | yes | 4.15 |

## Decision

**O4**: Hybrid of O3 and O2: build the corpus and scorecard first. Then run every candidate technique as an offline prototype in a script lab: the LR low-band chain, low-band HPSS, a kick template, YIN f0, the pump/grid priors and normalization schemes, each ablatable. Ship to the worklet only the stages that earn their CPU on the scorecard, starting from O3's time-domain chain and ratio normalization.

O4 scores highest. It keeps O3's cheap time-domain base and its fix for normalization and leakage, which is the measured root cause. It gets O2's depth by prototyping every technique offline against one corpus, so the deep dive the user asked for is real measurement and not prose. Only stages that win per genre within the CPU and latency budget reach the worklet. O1 is cheaper but its zero-crossing pitch and flux-ratio gating are likely to miss the dubstep and 808 targets. O2 puts every stage in the worklet before it is proven necessary.

**Approach:**
- S1-S3 (from all options): stem synth plus DJ-mix mixer per genre writing byte-stable .bass.json labels; tap labeller for real sets; bass scorecard cells for legacy pipeline and new tracker, with leakage on bass-absent spans and AGC-on/off variants.
- S4 technique lab (from O2's ablation idea, made offline): pure TypeScript prototypes under app/features/rhythm/bass/ (shared by worklet and scripts) plus a scripts/bass-lab runner with --stages and --set overrides, like ablate:rhythm. Candidates: LR4 low-pass chain and decimator, ratio normalization, envelope-shape kick classifier, low-band median HPSS on a decimated STFT, adaptive kick template correlator, YIN/AMDF f0, sidechain-pump and beat-grid priors. Each is scored per genre with CPU per frame, and the results go into the research report.
- S5 ship BassTracker in rhythmProcessor.worklet.ts with the winning stage set (default O3's chain plus ratio normalization plus period tracker, adding HPSS/template only where the lab shows a per-genre gain worth its CPU); hub exposes BassFrame fields; legacy layers keep running until migration ends.
- S6-S8 migrate bass-ink, cubes and the dancer bass gate, plus any other bass reader found in the S6 inventory, one slice each, gated by live scorecard cells.
- S9 results write-up with per-genre before/after and the next-iteration list (ML follow-up included) as input to the next wf-plan pass (D8).

## Design

Measurement first. The corpus comes first: generated DJ-style mixes from synthetic genre stems, in a tuning set and a held-out set, plus tapped real sets. The bass scorecard follows and records named legacy signals as the baseline. Candidate DSP stages are prototyped in scripts/bass-lab/ (outside app coverage and the bundle) and run by a lab runner: ablation over stage sets and constants, per genre, with CPU per frame. A decision slice picks the shipped set, and it must hold on real excerpts. Only winning stages move into app/features/rhythm/bass/, where BassTracker runs them inside rhythmProcessor.worklet.ts at 10 ms hops. The expected default set is a Linkwitz-Riley low-band chain with decimation; ratio normalization on post-AGC audio (low-band energy over slow broadband loudness, so a common gain cancels and no gain channel is needed); an envelope-shape kick classifier with a pitch-glide cue; a YIN/AMDF period tracker on the decimated sub-bass for bassline pitch and confidence; and the sidechain-pump and beat-grid priors as gates. Low-band HPSS and a kick template correlator ship only where they win per genre within budget. Frame-time convention: a bass frame's time is the end sample of its block minus the chain's group delay and decimation delay, so it is comparable with the FFT-centred times of the existing features; the lab and the worklet share it. The hub exposes BassFrame and visualizers migrate one by one.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| Bass corpus generator | Synthesize kick/bass/pad/vocal-like/hat/snare stems per genre, mix DJ-style with crossfades, filter sweeps, sidechain ducking, +6 dB non-bass and bass-muted spans; write WAV (not committed) and .bass.json | scripts/ground-truth/ |
| Bass labeller | Tap kicks and bass notes, mark bass-absent spans on .debug-in excerpts, write .bass.json | scripts/label-bass/ |
| Bass scorecard cells | Per track/genre: kick F50, note F50, envelope correlation, lag median/p95, leakage per beat, CPU ns/frame; legacy and new columns | scripts/scorecard/ |
| Bass stage library | LR chain, decimator, ratio normalizer, kick classifier, period tracker, low-band HPSS, kick template, pump and grid priors | app/features/rhythm/bass/ |
| Bass lab | Offline runner: --stages, --set NAME=VALUE, per-genre tables into the report | scripts/bass-lab/ |
| BassTracker | Compose stages per frame in the worklet, write BassFrame into preallocated batch slots | app/features/rhythm/bass/bassTracker.ts |
| Hub bass signals | Expose BassFrame to visualizers via useAudioHub | app/features/audio/hub/ |
| Research report | Survey of techniques, measured tables, chosen design, next iterations | docs/agents/bass-isolation-research.md |

### Contracts (freeze before dependent work)

- **C1 BassFrame** (worklet feature-batch layout and hub interface): Per 10 ms frame: kickOnset, kickStrength 0..1, bassEnv 0..1, bassNoteOnset, bassPitchHz (0 when unvoiced), bassConfidence 0..1. Added as new fields in the feature batch with a FEATURE_MESSAGE_VERSION bump and FRAME_STRIDE change, packed by packFrame and parsed by the hub's FeatureBatch parser, with a round-trip test. No allocation per frame; batch buffers stay per post as today. Frame time follows the design's convention. Strength is a post-AGC ratio normalization independent of non-bass bands.
- **C2 .bass.json label file** (file format): Sidecar next to a WAV: { version, source: generated|tapped, recipeHash?, split: tuning|heldout|real, genre, bpm, kicks: [s], notes: [{ t, hz }], envelope?: { hopS, values }, kickAbsentSpans: [[s, s]], bassAbsentSpans: [[s, s]] }. Byte-stable output; .gitignore whitelists .debug-in/*.bass.json; scripts/scorecard/inputs.ts sidecarHashes covers it, with a ratchet test for a changed or missing hash.
- **C3 Bass scorecard cells** (scorecard schema): Per track and genre, for each pipeline (legacy signals hubKick, hubBassline, bassPulse, bandOnsetKick, bandOnsetBass, gateInput; tracker): bass.kickF (50 ms generated, 70 ms real), bass.noteF, bass.envCorr, bass.lagMedianMs, bass.lagP95Ms, bass.kickLeakPerBeat, bass.bassLeakPerBeat (beats = absent-span seconds times bpm/60). The tracker column is null until S5. TARGETS_VERSION is bumped in S2 and S5, each with a deliberate baseline rewrite. Blocking in scorecard:check: kickF and both leak cells on generated tracks; real-set cells are advisory. Live cells (debug:viz) per visualizer: reaction against taps and leakage on absent spans.
- **C4 BassStageConfig** (config module): Provisional until S5. app/features/rhythm/bass/bassConfig.ts holds the stage flags and named constants for the shipped stages only (lab-only stages keep their config in scripts/bass-lab/), can be overridden with --set in the lab and the scorecard, and is read at construction, not per frame.

### Data

Audio stays local (.debug-in and a generated corpus folder, git-ignored). Committed: generator code, recipes, .bass.json labels, scorecard JSON/MD and baseline.

### UX

Visualizers react to kick and bassline separately: kicks punch, the bassline drives sustained motion and colour from pitch. There is no new UI in this pass. A settings toggle is left to the next iteration.

### Accessibility

No new UI; existing controls and axe checks are unchanged.

### Security and privacy

Client-side only; no audio leaves the browser. Copyrighted audio is never committed; external datasets are used only after their licence is checked and recorded in the report.

### Observability

debug:viz telemetry gains BassFrame columns; scorecard and bass-lab tables are the source of truth; bench:tracker covers the worklet cost.

### Rollout and rollback

The BassTracker runs alongside the legacy bass path from S5, so the hub carries both and nothing changes visually until a visualizer migrates. Each migration slice switches one visualizer, is gated by its live debug:viz bass cells and can be reverted on its own. The legacy path (BassPulse, per-visualizer bins, hub bassline/kick layers) is removed only after every consumer has migrated, with a deliberate rewrite of the scorecard baseline. Production rollback uses the Cloudflare deployment rollback.

## Test strategy

- **Unit:** Every stage: frequency response of the LR chain at 44.1 and 48 kHz, period tracker accuracy on synthetic tones 35-200 Hz, the classifier on synthetic kick and bass notes, ratio normalization invariant to gain steps, allocation-free checks (no new objects across frames); the label writer is byte-stable; 95% coverage.
- **Integration:** In CI, scripts/scorecard/synthetic.test.ts renders one 20-30 s held-out generated mix per genre and asserts the kick and leakage cells for the tracker against the legacy signals. Locally, the full scorecard runs over the generated corpus and the tapped real sets, and scorecard:check blocks regressions on generated kickF and the leak cells and on .bass.json hash changes. A worklet-to-hub round trip checks the BassFrame batch layout.
- **End-to-end:** Existing Playwright suite (every visualizer renders, no WebGL leaks, no console errors); visual baselines regenerated for migrated visualizers if they change.
- **Manual:** npm run dev with real DJ sets in each genre through tab capture; debug:viz recordings of each migrated visualizer, with kick and bass columns checked against taps.
- **Non-functional:** bench-tracker.ts gains a BassTracker path in S5. The 1.5x per-frame CPU limit is a manual pre-merge check, recorded in the PR. Lag is measured on generated mixes with exact onsets, with live debug:viz lag recorded as a sanity check. size-limit stays within budget.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | Synthetic stems are cleaner than real mixes, so tuning overfits and real-set scores fall short | high | high | Tapped real-set excerpts in every genre are a blocking part of the scorecard; report real and synthetic scores separately; add mastering-style saturation, reverb and compression to the generator |
| K2 | Kick and 808/sub overlap in trap and dubstep defeats low-pass plus shape rules | medium | high | The lab measures HPSS and the template correlator per genre; enable them for the tracker if they win; record any remaining gap as the next-iteration input |
| K3 | Worklet CPU or bassline latency exceeds budget once f0 or HPSS run | medium | medium | Decimate to about 1-2 kHz before analysis; the lab reports ns/frame; drop or simplify stages whose gain per CPU is low; bench:tracker before merge |
| K4 | Real-set labelling is slow and imprecise, so the real benchmark is thin | medium | medium | Label short excerpts (60-90 s per genre) with calibrated taps (reuse tap-calibration.json); mark bass-absent spans, which are cheap and drive the leakage metric |
| K5 | Migrating visualizers changes their look and fails visual baselines or user taste | medium | low | One slice per visualizer, check in npm run dev, regenerate baselines deliberately |
| K6 | Lab prototypes and worklet code drift apart | low | medium | The lab and the worklet import the same stage library; the scorecard runs the shipped BassTracker, not a copy |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Bass corpus generator and label format: Generate DJ-style mixes for four genres from synthetic stems (tuning and held-out sets with different seeds, synth parameters and a mastering chain) with byte-stable .bass.json labels; whitelist .debug-in/*.bass.json in .gitignore and extend sidecarHashes with a ratchet test |  | AC2 | C2 | R1 | L | scripts/ground-truth/, scripts/scorecard/inputs.ts, scripts/scorecard/ratchet.ts, .gitignore, docs/agents/debug-harness.md |
| S2 | Bass scorecard cells and legacy baseline: Score the named legacy signals per genre for kick F, note F, envelope, lag and per-signal leakage; leave the tracker column null; add the CI subset to synthetic.test.ts and live debug:viz bass cells; bump TARGETS_VERSION and regenerate the baseline deliberately | S1 | AC4, AC5 | C2, C3 | R1 | M | scripts/scorecard/, scripts/scorecard/targets.ts, scripts/scorecard/live.ts, scripts/scorecard/synthetic.test.ts |
| S3 | Real-set bass labeller: Tap kicks, bass notes and bass-absent spans on local DJ-set excerpts into .bass.json, picked up by the scorecard | S1 | AC3 | C2 | R1 | M | scripts/label-bass/, docs/agents/tap-along.md |
| S4 | Bass stage lab on generated mixes: Prototype every candidate stage in scripts/bass-lab/ with a runner (--stages, --set) and CPU per frame, and tune on the tuning set only | S2 | AC1 | C3 | R1 | L | scripts/bass-lab/ |
| S5 | BassTracker in the worklet and hub signals: Move the winning stages into app/features/rhythm/bass/, run them in the worklet under a bumped message version, parse BassFrame in the hub alongside the legacy path, wire the tracker column into the scorecard engine and regenerate the baseline, add the bench path and the AGC step test | S10 | AC4, AC5, AC6, AC7 | C1, C3, C4 | R2 | L | app/features/rhythm/bass/, app/features/rhythm/rhythmProcessor.worklet.ts, app/features/rhythm/rhythmConfig.ts, app/features/audio/hub/, scripts/scorecard/engine.ts, scripts/bench-tracker.ts |
| S6 | Migrate bass-ink and inventory bass readers: Move bass-ink off its private analyser bass bins onto BassFrame and list every other bass reader | S5 | AC8 | C1 | R2 | M | app/features/visualizers/bass-ink/ |
| S7 | Migrate cubes: Move cubes' bass bands and pulses onto BassFrame | S5 | AC8 | C1 | R2 | M | app/features/visualizers/cubes/ |
| S8 | Migrate the dancer bass gate and remaining readers: Feed the dancing character's bass gate and any other reader from the S6 inventory from BassFrame; retune the gate with sweep:gate | S6 | AC8 | C1 | R2 | M | app/features/rhythm/bassGate.ts, app/features/rhythm/bassGateConfig.ts, app/features/visualizers/dancing-character/ |
| S9 | Retire legacy bass path and write results: Remove the unused legacy bass code, rewrite the scorecard baseline and add per-genre before/after numbers and the next-iteration list to the report | S7, S8 | AC9 | C1, C3 | R2 | S | app/features/rhythm/bassPulse.ts, app/features/audio/hub/layers/, docs/agents/bass-isolation-research.md, docs/agents/rhythm-stability-results.md |
| S10 | Stage decision and research report: Score the lab's stage sets on held-out generated mixes and on S3's real excerpts, pick the shipped set (which must hold on real data), and write the research report | S4, S3 | AC1 | C3, C4 | R1 | M | docs/agents/bass-isolation-research.md, scripts/bass-lab/ |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | Which real DJ sets (one or two per genre) will the user put in .debug-in and label, and how long per excerpt? | user (Trevor), before S3 | no |
| Q2 | Should any external CC-licensed stem or mix dataset (for example UnmixDB, CC BY 4.0) be used locally in addition to synthetic stems? | implementer in S4, checking each licence in the report | no |
| Q3 | Should a user-facing toggle (legacy vs new bass) be added for A/B listening? | next wf-plan iteration | no |

## Critic pre-mortem

Passes: 1. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | high | C2 and S1/S3 assume .bass.json is committed and hash-checked 'like .beats.json', but nothing in the plan makes that true. /.gitignore ignores /.debug-in/* and whitelists only *.beats.json, *.bpm and tap-calibration.json, so real-set .bass.json taps (AC3) would be silently untracked and unrecoverable (AGENTS.md notes .debug-in has already been wiped once). The scorecard hashes only .beats.json (scripts/scorecard/inputs.ts sidecarHashes, ratchet.ts L24-29). Adding bass cells also requires bumping TARGETS_VERSION (targets.ts, currently 9), which makes compareToBaseline reject the whole baseline until it is regenerated. | Fixed: S1 whitelists .debug-in/*.bass.json, extends sidecarHashes and adds a ratchet test; C2 and AC3 updated; S2 and S5 bump TARGETS_VERSION and rewrite the baseline deliberately (C3). |
| F2 | high | The leakage metric (AC4, AC5, C3 bass.leakPerBeat) cannot test the kick/bassline split the user chose in D1. C2 has a single absentSpans list, and AC5 and the success metric count 'kick or bassline events per beat' together. In a span where the kick plays and the bass is muted (or the reverse, like the no-kick-124 case in the evidence), kick events are correct, not leakage, and one list cannot say which signal is absent. A tracker that confuses kick and bassline in kick-only spans passes. Leakage per beat is also undefined on kickless spans when the beat grid is the denominator. | Fixed: C2 has kickAbsentSpans and bassAbsentSpans plus bpm; C3 scores kick and bass leakage separately with beats = span seconds times bpm/60; AC5 and the success metric are per signal. |
| F3 | high | The 'current pipeline' comparator is never defined, so the headline success metrics ('5x less leakage than the current pipeline', AC5 'recorded for comparison', AC8 'live cells no worse, leakage improves') have no anchor. Legacy bass-ish signals live in five places: bandOnsets kick band, BassPulse, hub kick and bassline layers, bassGate, and the private analysers in bass-ink and cubes. The private analysers are main-thread AnalyserNode bins that the offline scorecard engine likely cannot replay. S2 'scores the current pipeline' but names no signal. AC8 also needs live bass cells, yet targets.ts live cells are advisory debug:viz measurements and S2 adds no live bass metric or recording path. | Fixed: C3 names the legacy signals (hubKick, hubBassline, bassPulse, bandOnsetKick, bandOnsetBass, gateInput); the private analysers are compared only through live debug:viz bass cells, which S2 adds; AC8 now refers to those live cells. |
| F4 | high | C1 says BassFrame is 'written into preallocated Float32Array slots', but rhythmProcessor.worklet.ts transfers its batch buffers on each post() and then allocates fresh typed arrays (L145-158, about 50 per second). The 'no allocation' rule holds only per frame, not per batch. The message is also a versioned layout (FEATURE_MESSAGE_VERSION, FRAME_STRIDE, packFrame, FeatureBatch parsed in the hub). The plan does not mention a version bump, the stride change, or the main-thread parser. AC6's 'no per-frame allocation' check is therefore underspecified. The worklet also reduces the signal to a mono mix before the extractor, so a time-domain LR chain on the raw block must be time-aligned to the FFT frame centre (time = endSample - FFT_SIZE/2) or lag will be mis-measured against the existing 49-60 ms baseline. | Fixed: C1 is restated as new batch fields with a FEATURE_MESSAGE_VERSION and stride bump, a hub parser and a round-trip test; the allocation rule is per frame, with per-post buffers as today; the frame-time convention is in the design overview; AC6 updated. |
| F5 | medium | AC7 and the design promise ratio normalization 'with AGC gain compensated', but the worklet is fed after the AGC gain node (audioEngine.ts L108 graph.gainNode.connect(node), AGC step every 30 ms). C1 and C4 carry no channel to give the worklet the current gain, and the hub's per-band peak normalization is a separate downstream stage. The plan does not say whether bass strength is normalized in the worklet (post-AGC, so gain steps still pump it) or in the hub. The AGC-on/off recordings in S2 depend on that choice. | Fixed: normalization is on post-AGC audio as a ratio of low-band energy to broadband loudness, so no gain channel is needed and the compensation claim is dropped; AC7 adds a plus and minus 6 dB step test in S5. |
| F6 | high | The real-set targets are not measurable with human taps. Kick F >= 0.85 at a 50 ms window, bassline note F >= 0.85, and a bassline-vs-kick lag difference of <= 20 ms are asserted against taps. Human tap jitter and the calibration offset are of the same order as 20 ms, and tapping bass note onsets on fast DnB or reese lines is unreliable. K4 treats labelling as 'slow and imprecise' but the success metrics still make real sets the arbiter (K1 mitigation). The result will be failing or noisy real-set cells, with no way to tell tracker error from label error. | Fixed: note-F and lag targets come from generated mixes only; real sets use kick F at 70 ms against snapped taps and per-signal leakage, and are advisory; the labeller can snap taps (AC3). |
| F7 | high | CI cannot enforce most of what the plan calls blocking. CI sees bass only through scripts/scorecard/synthetic.test.ts, which renders 8 short tracks (max 40 s each, 60 s timeout) in memory, and scorecard:check needs .debug-in. The test strategy's 'scorecard runs over the generated corpus (in CI)' with four genres, stems, sidechain and sweeps will not fit that budget unless trimmed. bench:tracker is advisory and times RhythmAnalyzer on the main thread (AGENTS.md, bench-tracker.ts L1), not a worklet BassTracker, so the 1.5x CPU limit (AC6) is not gated anywhere and bench-tracker.ts has no bass path. K1 calls real-set cells 'blocking', but the ratchet reports a missing sidecar as a problem on any machine without the audio. | Fixed: CI subset of one 20-30 s mix per genre in synthetic.test.ts (AC4, S2); real-set cells are local and advisory; S5 adds a BassTracker path to bench-tracker.ts; the 1.5x CPU limit is a manual pre-merge check. |
| F8 | medium | S4 is the choke point. It builds eight candidate stages, a lab runner, the per-genre ablation and the report, and it depends on S3, which needs the user's tapped real sets (Q1 is marked non-blocking, but S4's stage choice has no real data without it). All stage code sits in app/features/rhythm/bass/, so non-winning stages (HPSS, template, pump, grid) count toward the 95% coverage gate (vitest.config.ts includes app/**) and toward the bundle once the BassStageConfig flag-switched tracker imports them. The plan never says whether losing stages ship, are deleted, or move to scripts/. C4 (BassStageConfig) is also frozen in S4 before the winning set is known. | Fixed: S4 is now the lab on generated mixes, with all candidates in scripts/bass-lab/, outside coverage and the bundle; the new S10 makes the decision with S3's real data and writes the report; only winners move to app/ in S5; C4 is provisional until S5. |
| F9 | medium | Contract and ordering gap between S2 and S5. S2 freezes C3 including bass.cpuNsPerFrame and 'legacy and new' columns, but there is no tracker until S4/S5, and K6 says the scorecard 'runs the shipped BassTracker, not a copy'. No slice owns wiring the tracker into the scorecard engine (scripts/scorecard/engine.ts measureScenarios and measureSources) or the lab's stage-set overrides (setOverrides.ts). S2 therefore either ships legacy-only cells and C3 changes later (a second TARGETS_VERSION bump and baseline rewrite), or blocks on S5. | Fixed: C3's tracker column is null until S5; S5 owns the engine wiring and a second deliberate baseline rewrite, and lists AC4 in its refs. |
| F10 | medium | D11 (planner-assumption) makes synthetic stems the committed baseline and the ground truth, so the same author writes the generator, its labels and the detector heuristics (ratio normalization, envelope-shape classifier, pitch-glide cue). The generated-mix targets (kick F >= 0.9, note F >= 0.85) will pass by construction because the synthetic kick has the pitch glide the classifier looks for. K1 is rated high likelihood and high impact, but its mitigation (mastering-style saturation) is an add-on, and S4 selects the stage set from the generated corpus, so the design is chosen on the least realistic data. | Fixed: S1 adds a held-out recipe set with different seeds, synth parameters and a mastering chain; S10 requires the stage choice to hold on real excerpts; AC9 reports generated and real results separately and says generated targets alone do not close the plan. |

## Hand-off

A wf-build draft DAG with 10 task(s) and 4 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `0e01c65e6f92f813`).
