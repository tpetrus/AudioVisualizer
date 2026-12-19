# Bass isolation: what each reader reads today

Purpose: one place that lists every bass input in the app before readers move onto `BassSource` (contract C5, slice S1
of the bass isolation plan). Each row names the legacy value, where it is read, the `BassFrame` field that replaces it
and the parity class that decides how the move is checked (AC19). Line numbers are from the S1 commit and drift; the
file and the name are the stable part.

Parity classes: **hub-signal** means the old input was a hub signal, so the move is checked by trigger counts (within 5
percent) and reaction F (within 0.01). **own-analyser** means the old input was the reader's own analyser bins, so the
move is checked by leakage (no worse) and reaction F (at most 0.02 below).

## Per-reader mapping

| Reader | Legacy value | Source (file) | BassFrame field | AC19 class |
|---|---|---|---|---|
| bass-ink | bass level of its own analyser's byte spectrum (`bassLevel(spectrum, bassBins)`), drives the set director's energy | `bass-ink/useBassInkScene.ts` (`source.getByteFrequencyData`, `lastLevel`) | `bassEnv` (or `lowEnd`; decided in S6) | own-analyser |
| bass-ink | band levels from the same spectrum (`readBandLevels`, not focused) | `bass-ink/useBassInkScene.ts`, `visualizers/shared/bandLevels.ts` | `lowEnd` for the bass band only | own-analyser |
| bass-ink | `BassBump(GATE_BASS_BUMP)` stepped on `hub.snapshot.gateBass.pulse` (`lastGateRaw`) | `bass-ink/useBassInkScene.ts`, `shared/reactions/bassSwell.ts` | `gateInput` | hub-signal |
| bass-ink (Focused, `inkFocused`) | `layers.kick` into the kick ripples (`layerKicks.step`); `max(layers.bassline, layers.low)` as bass in `inkFocused.ts` | `bass-ink/useBassInkScene.ts`, `bass-ink/inkFocused.ts` | `kickStrength`; `max(bassEnv, presence)` | hub-signal |
| cubes | bass energy of its own analyser spectrum (`getByteFrequencyData`) | `cubes/useCubesScene.ts` | `lowEnd` | own-analyser |
| cubes (`cubesBass`) | `BassBump` on `snapshot.gateBass.pulse`, drives the backdrop flash | `cubes/cubesBass.ts`, `cubes/useCubesScene.ts` | `gateInput` | hub-signal |
| cubes (`cubesFocused`) | `layers.kick` into the ripples, `layers.bassline` as the bass swell | `cubes/cubesFocused.ts` | `kickStrength`, `bassEnv` | hub-signal |
| dancing-character | `hubLowEnd(hub.snapshot.bands)` | `dancing-character/useDancingCharacterScene.ts`, `hub/bassBump.ts` | `lowEnd` | hub-signal |
| dancing-character | `BassBump(DANCER_BUMP)` on `gateBass.pulse`, input of the bass gate | `dancing-character/useDancingCharacterScene.ts`, `dancingCharacterConfig.ts` | `gateInput` | hub-signal |
| trio-color-wave | bass bars from its own analyser (`createAnalyser` in the sheet) | `trio-color-wave/trioColorWaveSheet.ts` | `lowEnd` | own-analyser |
| trio-color-wave (`trioFocused`) | `max(layers.bassline, layers.kick, layers.low)` as the bass bar | `trio-color-wave/trioFocused.ts` | `max(bassEnv, kickStrength, presence)` | hub-signal |
| RhythmStats, bass-ink set director, trio enhanced look | `tracker.state.bandOnsets[0]` (kick band onset level) | `components/RhythmStats/RhythmStats.tsx`, `shared/reactions/setDirector.ts`, `trio-color-wave/enhanced/trioEnhancedLook.ts` | `kickStrength` | hub-signal |

`readBandLevels` (`visualizers/shared/bandLevels.ts`) is shared by bass-ink and keeps its displayed behavior when the
bass band moves.

## Legacy backing of BassSource

| BassFrame field | Legacy signal |
|---|---|
| `kickOnset` | the hub `kick` onset count advanced since the previous distinct render time |
| `kickStrength` | `HubLayers.kick` |
| `bassEnv` | `HubLayers.bassline` |
| `presence` | `snapshot.bassPresence` (BassPresence, from S5; `HubLayers.low` before) |
| `lowEnd` | `hubLowEnd(snapshot.bands)` |
| `gateInput` | `snapshot.gateBass.pulse`, shifted to the render time through a ring of (audio time, level) pairs |

All fields are read at one render time: the audio clock minus the display delay and the user sync offset
(`bassReadTime` in `app/features/audio/timingModel.ts`).

## Bundle size

`npm run size` after a build. Before (main at the S1 base) and after the S1 change:

| | Total JS | Notes |
|---|---|---|
| before | 400.13 kB gzipped (limit 400.5 kB) | |
| after | 400.17 kB gzipped | the seam is not imported by any reader yet, so only the tracker accessors ship |
| after S5 | 400.72 kB gzipped (limit raised to 401 kB) | BassPresence and its config in the hub; D28 allows the core +5 kB |
| after S6b | 401.92 kB gzipped (limit raised to 402 kB) | cubes is the first reader to bundle BassSource and useBassSource |
| after the BassSource repair | 402.04 kB gzipped (limit raised to 402.5 kB) | per-view kick onsets and the DEV frame probe; the layer analyser is no longer built for bass-only pages |

## Legacy baseline

Measured by `npm run scorecard` (targets version 10) on the 20 generated corpus mixes, offline, with the 60 Hz render
clock of the replay. Values are the mean of the genre's mixes in the split (tuning has the mix and its +6 dB variant;
held-out the same, plus the short mix). Kick-role pipelines (`hubKick`, `bassBump`, `gateInput`) are scored against the
kicks, `hubBassline` against the notes and the bass envelope. Lags are ms, matched event minus label, median / p95; `-`
means no event matched. Leaks are events per beat on the absent spans (floor 0.1). Floors: kickF 0.9, noteF 0.85,
envCorr 0.8. Only 24 of the 140 blocking bass cells pass; the legacy pipelines fail the floors almost everywhere, as the
plan expected.

| Genre | Split | Pipeline | kickF | noteF | envCorr | lagMedianMs | lagP95Ms | kickLeakPerBeat | bassLeakPerBeat |
|---|---|---|---|---|---|---|---|---|---|
| drum-and-bass | heldout | bassBump | 0.194 | n/a | n/a | 34.0 | 49.7 | 0.124 | n/a |
| drum-and-bass | heldout | gateInput | 0.762 | n/a | n/a | 23.8 | 32.4 | 0.105 | n/a |
| drum-and-bass | heldout | hubBassline | n/a | 0.000 | -0.117 | - | - | n/a | 0.101 |
| drum-and-bass | heldout | hubKick | 0.113 | n/a | n/a | 2.6 | 7.8 | 0.842 | n/a |
| drum-and-bass | tuning | bassBump | 0.218 | n/a | n/a | 26.1 | 48.9 | 0.085 | n/a |
| drum-and-bass | tuning | gateInput | 0.736 | n/a | n/a | 22.8 | 31.0 | 0.117 | n/a |
| drum-and-bass | tuning | hubBassline | n/a | 0.000 | -0.149 | - | - | n/a | 0.094 |
| drum-and-bass | tuning | hubKick | 0.621 | n/a | n/a | 4.3 | 8.6 | 0.983 | n/a |
| dubstep-bass | heldout | bassBump | 0.282 | n/a | n/a | 34.1 | 43.3 | 0.078 | n/a |
| dubstep-bass | heldout | gateInput | 0.240 | n/a | n/a | 21.6 | 31.1 | 0.135 | n/a |
| dubstep-bass | heldout | hubBassline | n/a | 0.017 | -0.118 | 16.2 | 16.2 | n/a | 0.100 |
| dubstep-bass | heldout | hubKick | 0.146 | n/a | n/a | 6.1 | 12.3 | 1.268 | n/a |
| dubstep-bass | tuning | bassBump | 0.419 | n/a | n/a | 26.2 | 47.6 | 0.079 | n/a |
| dubstep-bass | tuning | gateInput | 0.257 | n/a | n/a | 21.4 | 26.2 | 0.123 | n/a |
| dubstep-bass | tuning | hubBassline | n/a | 0.025 | -0.173 | 14.3 | 14.3 | n/a | 0.142 |
| dubstep-bass | tuning | hubKick | 0.549 | n/a | n/a | 5.5 | 12.0 | 0.535 | n/a |
| hiphop-trap | heldout | bassBump | 0.443 | n/a | n/a | 34.5 | 46.0 | 0.200 | n/a |
| hiphop-trap | heldout | gateInput | 0.725 | n/a | n/a | 21.4 | 31.0 | 0.100 | n/a |
| hiphop-trap | heldout | hubBassline | n/a | 0.246 | -0.129 | 15.9 | 30.2 | n/a | 0.174 |
| hiphop-trap | heldout | hubKick | 0.242 | n/a | n/a | 7.0 | 13.2 | 1.215 | n/a |
| hiphop-trap | tuning | bassBump | 0.334 | n/a | n/a | 40.5 | 48.8 | 0.114 | n/a |
| hiphop-trap | tuning | gateInput | 0.773 | n/a | n/a | 22.6 | 38.1 | 0.076 | n/a |
| hiphop-trap | tuning | hubBassline | n/a | 0.162 | -0.249 | 10.7 | 31.0 | n/a | 0.115 |
| hiphop-trap | tuning | hubKick | 0.763 | n/a | n/a | 4.1 | 9.1 | 0.400 | n/a |
| house-techno | heldout | bassBump | 0.219 | n/a | n/a | 39.3 | 46.6 | 0.130 | n/a |
| house-techno | heldout | gateInput | 0.709 | n/a | n/a | 26.6 | 34.4 | 0.078 | n/a |
| house-techno | heldout | hubBassline | n/a | 0.000 | -0.104 | - | - | n/a | 0.161 |
| house-techno | heldout | hubKick | 0.092 | n/a | n/a | 5.3 | 12.3 | 1.500 | n/a |
| house-techno | tuning | bassBump | 0.305 | n/a | n/a | 32.7 | 48.8 | 0.106 | n/a |
| house-techno | tuning | gateInput | 0.630 | n/a | n/a | 22.6 | 33.3 | 0.088 | n/a |
| house-techno | tuning | hubBassline | n/a | 0.000 | -0.117 | - | - | n/a | 0.111 |
| house-techno | tuning | hubKick | 0.796 | n/a | n/a | 4.3 | 9.1 | 0.229 | n/a |

AC6 reference: the legacy kick lag, the `hubKick` median on the generated mixes, is 2.6 to 7.0 ms (p95 7.8 to 13.2 ms)
and the cubes and bass-ink bump (`bassBump`) is 26 to 40 ms (p95 43 to 50 ms); the dancer's gate input is 21 to 27 ms.
The bump's lag is probably mostly the envelope rule (the rise through half the running peak happens after the onset), so a later
slice compares like with like by running the same rule on its own envelope.

Reading it: `hubKick` finds the kicks on the tuning mixes (kickF 0.55 to 0.80) but not on the held-out ones (0.09 to
0.24) and leaks heavily (0.23 to 1.5 events per beat of kick-free time), so it fires on the bassline; `hubBassline` has
almost no recall of the notes (noteF 0 to 0.25) and a negative envelope correlation, so it does not follow the bass
stem; `bassBump` and `gateInput` are late by one envelope rise and miss many kicks, with leaks near the 0.1 floor. The
held-out gap says the legacy detectors are tuned to material like the tuning mixes.

## Early win (S5): the bass's share of the music (BassPresence)

The hub scales every band by its own running peak and the input runs through AGC, so a quiet bass fills its range and a
loud non-bass passage moves the bass signals as much as the bass does. `BassPresence`
(`app/features/rhythm/bass/bassPresence.ts`, constants in `bassConfig.ts`) measures how much of the music the bass is: the
fast follower (30 ms) of the loudest low band (`sub`, `kick`, `bass`, 20 to 300 Hz) over the 0.25 power of the slow (5 s)
loudness of the loudest upper band, each as a linear power (`expm1(energy)` squared, because the frames carry log-squeezed
energies), divided by its own decaying peak (30 s) to land in 0..1. It is computed per frame in `AudioHub.pushFrame` from the
unscaled band energies and exposed as `snapshot.bassPresence` (the one additive hub field; read at render time, so it follows
the sync offset). `presence` of `BassSource` now maps to it.

Where it is applied now:
- **The kick and bassline layers** (`HubLayers.kick`, `HubLayers.bassline`, read by cubes, bass-ink, trio-color-wave and
  the dominant-layer logic): the kick layer's input is weighted by `presenceWeight(presence)` (0 at no presence, linear to 1
  at 0.8); the bassline layer's by the presence averaged over 1 s, because a bass note is held and a kick is over in 0.1 s.
  `HubLayers.percussive` and everything the aurora reads are not weighted and stay bit-identical. The raw hub onsets
  (`snapshot.onsets`) are unchanged, so the tracker and RhythmStats see what they saw.
- **`BassBump`** has an optional `presence` option that weights its target by the same weight. Cubes, bass-ink and
  the dancing character construct `BassBump` in their own folders (`cubesBass.ts`, `useBassInkScene.ts`,
  `useDancingCharacterScene.ts`), which this slice may not edit, so their bump does not use it yet and its effect for them
  waits for S6. The scorecard measures it as `legacyNormalized.bump`. What changes for visualizers now is therefore the
  layers (`HubLayers.kick` and `HubLayers.bassline` readers), not their bump. The dancer's gate input is untouched.
- **`HubLayers.dominant`** follows the weighted kick and bassline layers (so the dominant accent does not name the bass when the bass is not there); with `normalize` off it follows the legacy ones.

### Tuning sweep (tuning split only, means over the four genres; each row changes one constant from the defaults)

| Setting | kick leak /beat | kickF | bassline leak /beat | noteF | envCorr | bump leak /beat |
|---|---|---|---|---|---|---|
| legacy (no presence) | 0.537 | 0.682 | 0.116 | 0.047 | -0.172 | 0.096 |
| first defaults (exp 0.25, upper 2 s, reference 12 s) | 0.041 | 0.772 | 0.030 | 0.032 | 0.217 | 0.102 |
| exponent 0.5 | 0.030 | 0.765 | 0.039 | 0.031 | 0.211 | 0.089 |
| exponent 0.1 | 0.053 | 0.766 | 0.028 | 0.030 | 0.214 | 0.106 |
| full weight at 0.95 | 0.038 | 0.760 | 0.008 | 0.036 | 0.209 | 0.099 |
| full weight at 0.6 | 0.048 | 0.779 | 0.083 | 0.026 | 0.216 | 0.102 |
| upper 0.7 s | 0.044 | 0.767 | 0.041 | 0.027 | 0.200 | 0.104 |
| upper 5 s | 0.040 | 0.773 | 0.020 | 0.030 | 0.224 | 0.104 |
| reference 30 s | 0.010 | 0.774 | 0.021 | 0.033 | 0.218 | 0.087 |
| low 0.1 s | 0.045 | 0.768 | 0.079 | 0.035 | 0.227 | 0.099 |
| **upper 5 s and reference 30 s (chosen)** | 0.009 | 0.778 | 0.013 | 0.037 | 0.223 | 0.091 |
| chosen and full at 0.95 | 0.002 | 0.757 | 0.008 | 0.013 | 0.211 | 0.091 |
| chosen and exponent 0.5 | 0.000 | 0.771 | 0.020 | 0.017 | 0.198 | 0.087 |

Chosen: `BASS_PRESENCE_EXPONENT` 0.25, `BASS_PRESENCE_LOW_TAU_S` 0.03, `BASS_PRESENCE_UPPER_TAU_S` 5,
`BASS_PRESENCE_REFERENCE_TAU_S` 30, `BASS_PRESENCE_FULL` 0.8, `BASS_PRESENCE_SUSTAIN_TAU_S` 1 (floors in `bassConfig.ts`). The
chosen row keeps the full weight at 0.8 because 0.95 and exponent 0.5 buy a little leakage at the price of recall.

### Held-out before and after (mean of the genre's held-out mixes: legacy > normalized)

| Pipeline and measure | drum-and-bass | dubstep-bass | hiphop-trap | house-techno | mean |
|---|---|---|---|---|---|
| kick layer, kickF | 0.113 > 0.211 | 0.146 > 0.348 | 0.242 > 0.381 | 0.092 > 0.123 | 0.148 > 0.266 |
| kick layer, kick leak per beat | 0.842 > 0.005 | 1.268 > 0.000 | 1.215 > 0.010 | 1.500 > 0.016 | 1.206 > 0.008 |
| bassline layer, noteF | 0.000 > 0.009 | 0.017 > 0.018 | 0.246 > 0.000 | 0.000 > 0.022 | 0.066 > 0.012 |
| bassline layer, bass leak per beat | 0.101 > 0.038 | 0.100 > 0.076 | 0.174 > 0.066 | 0.161 > 0.063 | 0.134 > 0.061 |
| bassline layer, envCorr | -0.117 > 0.172 | -0.118 > 0.359 | -0.129 > 0.287 | -0.104 > 0.158 | -0.117 > 0.244 |
| bump, kickF | 0.194 > 0.222 | 0.282 > 0.331 | 0.443 > 0.440 | 0.219 > 0.238 | 0.285 > 0.308 |
| bump, kick leak per beat | 0.124 > 0.097 | 0.078 > 0.073 | 0.200 > 0.201 | 0.130 > 0.151 | 0.133 > 0.130 |

AC10 gate on the held-out split (tapped excerpts are absent for now): the kick layer's leak is 150 times lower and its kickF is
0.12 higher (the gate allows 0.02 lower); the bassline layer's leak is 2.2 times lower (gate: 2). Shortfall: the bump's
leak is not lower (1.02 times), because the bump's leak already sits near the 0.1 floor that the gate input sets; its
presence weighting acts only once the visualizers pass it (S6). The bassline's noteF is still near 0 (the layer is not a
note detector; the later tracker slices own that) and its envCorr turned positive (0.24) but is far from the 0.8 floor: the
floors of S8 are not met by this early win and are not meant to be.

### AC7 (tests in `bassPresence.test.ts` and `scripts/scorecard/bassPresence.replay.test.ts`)

With a 6 dB step on the whole input before analysis (AGC on) on a bass-dominant dubstep and a trap mix, measured against the
same mix replayed without the step: the share is within 10% from 3 s after the step (passes, both directions). In the 3 s of
the step itself it moves by 46 to 69%, not the 25% the contract asks: the long-term reference and the gain control follow a
step at different speeds. This shortfall is recorded as `it.fails` tests; the tie-break (leakage wins) applies. 6 dB more on
the non-bass bands alone does not raise it (within 5%) and lowers it by less than 15%; it keeps at least 80% of the bass stem's
relative dynamic range on both mixes; leakage with AGC on is no worse than with it off.

## Stage lab (S7)

Slice S7 of the bass isolation plan (`docs/plans/bass-isolation-r3/`): prototype the four likely winning stages of D22 in
`scripts/bass-lab/`, measure each as gain over the BassPresence-normalized legacy pipelines (`legacyNormalized.kick` and
`legacyNormalized.bassline` of the scorecard), and decide the stage set S8 builds. The lab is dev only: nothing under `app/`
imports it, and it adds no `package.json` script.

### Running the lab

```
npm run bass:corpus                       # once: renders .bass-corpus/ (about 45 s)
npx esbuild scripts/bass-lab/lab.ts --bundle --platform=node --format=esm --packages=external --log-level=warning --outfile=node_modules/.cache/bass-lab.mjs
node node_modules/.cache/bass-lab.mjs --split heldout                 # per genre tables; --split tuning|heldout|all
node node_modules/.cache/bass-lab.mjs --split heldout --bench         # ns per 10 ms hop per stage set
node node_modules/.cache/bass-lab.mjs --unlabeled fredagain1.wav,fredagain2.wav --real-dir <.debug-in>   # real sets
```

`--stages a,b+c,...` picks the sets (`+` runs stages together, in the order written), `--set NAME=VALUE` overrides a constant of
`scripts/bass-lab/config.ts`, `--dir` is the labeled folder (any folder with `<name>.wav` and `<name>.bass.json`, so tapped
excerpts in `.debug-in` work as soon as they exist). Every stage is a causal class over a 4th-order 300 Hz low pass decimated to
about 2 kHz (factor 22 at 44.1 kHz, 24 at 48 kHz), stepped per 10 ms hop and allocation-free; its events are gated by the
replay's BassPresence the way a tracker would (kicks by the presence, notes and the envelope by its 1 s average, under 0.25 of
weight dropped). Scoring is the scorecard's own `measureBassPipeline` (tolerance 50 ms on generated labels), on the AGC'd
audio the engine would see.

### Techniques reviewed

1. **Crossover chain with decimator** (prototyped as `crossover`): an LR4 split at 110 Hz inside the decimated low band gives a
   kick band and a bass band (110 to 300 Hz), each with a fast and a slow envelope; onsets are the fast envelope passing a
   multiple of the slow one. Cheapest by far, and the envelopes are what the reactions need.
2. **Low-band HPSS** (prototyped as `hpss`): the hub's causal median split (`descriptors.ts`: harmonic is the lesser of a bin
   and its median over the last 170 ms, the rest percussive) on a 128-sample, 64 ms spectrum of the decimated band. Percussive
   energy is the kick, harmonic energy the bassline; note onsets are a rise of it or its dominant bin moving.
3. **Kick template matching** (prototyped as `template`): a normalized matched filter of a 50 ms kick shape, seeded by a decaying
   sweep and pulled toward the first hits and then the confident ones.
4. **Sub-bass f0 tracking** (prototyped as `f0`): YIN on the decimated band (window 64 ms, 30 to 280 Hz), voicing from the
   dip depth, note onsets on voicing start, a pitch step held two frames, or a re-strike; masked right after a kick of an earlier stage.
5. **Spectral flux on the kick band alone** (the band-onset detector `bandOnsets.ts` the hub already uses): not prototyped; it
   is what the baseline already is, and the crossover stage's envelope rule is the same idea at a lower rate.
6. **Sidechain pumping / amplitude-modulation detection** (kick from the dip it leaves in the bass): not prototyped; it needs a
   steady sidechained bass, which the genres here (trap, dubstep) do not have, and it fires late by construction.
7. **Non-negative matrix factorization of the low band**: not prototyped; it needs iterations per frame or a learned
   dictionary, which is the cost of ML separation for a gain HPSS already gives on a band this narrow.
8. **Harmonic comb or sinusoidal tracking of the bass**: not prototyped; the f0 stage covers the pitch, and a comb adds cost
   for the same fields.
9. **Grid prediction** (next kick time from the analyzer's beats): not prototyped here; it is a stretch slice (S12) that needs the
   stage's kick events to be trusted first, and it adds no new evidence about which stage isolates the bass.
10. **Section detection** (breakdown, build, drop from BassPresence, the percussive balance and boundary.ts): not prototyped; stretch
    slice S13, a consumer of the stages rather than a stage.
11. **ML source separation** (Demucs and the like): not prototyped as a stage; it cannot run in the audio worklet or in real
    time in the browser at this cost. It stays the offline source of silver labels (stretch S11).

### Held-out results (means per genre of the held-out mixes; lags in ms; the full per-genre tables come from the command above)

Baseline is `legacyNormalized` (kick layer for the kick columns, bassline layer for the rest). Tuning was done on the tuning
split only: the kick and note time shifts (the filters' delay taken back out; kick shifts were picked for the best F, so the
kick lags below are not true delays), the template seeding, and the slow-follower time constants. Nothing was tuned on held-out.

| Stage set (mean of 4 genres) | kickF | kick leak /beat | noteF | bass leak /beat | envCorr | note lag med | declared latency | ns per hop | vs worklet today |
|---|---|---|---|---|---|---|---|---|---|
| baseline (legacyNormalized) | 0.266 | 0.008 | 0.012 | 0.061 | 0.244 | 23 | - | - | - |
| crossover | 0.610 | 0.003 | 0.234 | 0.038 | 0.696 | 7 | 4 ms | 2 683 | 0.06 |
| hpss | 0.607 | 0.008 | 0.135 | 0.088 | 0.724 | 4 | 32 ms | 10 035 | 0.24 |
| template | 0.360 | 0.003 | - | - | - | - | 50 ms | 4 740 | 0.11 |
| f0 | - | - | 0.342 | 0.101 | 0.733 | 29 | 32 ms | 10 180 | 0.24 |
| crossover + hpss + f0 | 0.610 | 0.003 | 0.250 | 0.091 | 0.696 | 17 | 32 ms | 18 861 | 0.44 |
| template + hpss + f0 | 0.360 | 0.003 | 0.188 | 0.086 | 0.724 | 20 | 50 ms | 20 632 | 0.49 |
| crossover + template + f0 | 0.610 | 0.003 | 0.250 | 0.091 | 0.696 | 17 | 50 ms | 14 829 | 0.35 |

Gain over the baseline: kickF +0.34 (crossover, hpss) and +0.09 (template); noteF +0.22 (crossover), +0.33 (f0); envCorr +0.45 to
+0.49 for all three envelope stages. The baseline's kickF is 0.78 on the tuning split but 0.27 on held-out (the presence tuning
of S5 was fitted on tuning), which is the K1 overfit seen in the baseline itself. ns per hop is the median of 7 runs over 30 s at
44.1 kHz in node (front end included in each row; combos share one front end); today's worklet frame analysis
(`OnsetExtractor` plus `BandOnsets`) is 42 392 ns per hop on the same machine and clip.

Per genre, held-out kickF (baseline / crossover / hpss / template): house-techno 0.123 / 0.667 / 0.683 / 0.436; drum-and-bass
0.211 / 0.751 / 0.687 / 0.281; dubstep-bass 0.348 / 0.340 / 0.581 / 0.445; hiphop-trap 0.381 / 0.682 / 0.476 / 0.277. The
overlap case (K2) is as expected: the crossover's kick band also holds the 808 and the sub, so on dubstep it only ties the
baseline (0.340 against 0.348) where HPSS, which calls a held 808 harmonic, gains 0.23; the template regresses on trap (0.277
against 0.381) and on drum-and-bass its kickF gain (+0.07) is small. Leaks: the notes of hpss and f0 leak more than the
baseline in house-techno (0.20 and 0.23 per beat against 0.063) and drum-and-bass (0.11 and 0.14 against 0.038), where the kick
and the pads put voiced low energy in the spans labeled bass-absent; crossover is below the baseline's leak in three of four genres.

### Real DJ-set transitions (advisory; fredagain1 and fredagain2, 87 s and 100 s, house, no labels)

Events per beat in 30 s windows at the tracker's median tempo (133 and 137 bpm), with the share of intervals under 0.35 beat
in brackets (a double fire). A house kick is about 1 per beat when the kick plays. Per-frame CSVs of every set are in
`.debug-out/bass-lab/` (git-ignored): `time,presence,kickOnset,kickStrength,bassEnv,noteOnset,pitchHz,confidence`.

| Window | hub kick today | crossover | hpss | template | f0 notes |
|---|---|---|---|---|---|
| fredagain1 0 s | 0.46 (0.17) | 0.22 (0.00) | 0.54 (0.03) | 0.76 (0.06) | 0.96 |
| fredagain1 30 s | 0.78 (0.25) | 0.00 (0.00) | 0.28 (0.00) | 0.45 (0.07) | 0.66 |
| fredagain2 0 s | 0.61 (0.29) | 0.00 (0.00) | 0.04 (0.00) | 0.00 (0.00) | 0.32 |
| fredagain2 30 s | 0.57 (0.29) | 0.09 (0.00) | 0.19 (0.00) | 0.42 (0.21) | 0.48 |
| fredagain2 60 s | 0.63 (0.17) | 0.07 (0.00) | 0.09 (0.00) | 0.17 (0.00) | 0.19 |

Reading: no stage double-fires except the template in one window; the hub kick today doubles on 17 to 29% of its intervals. All
three kick stages go quiet in the breakdowns and transitions (fredagain2 at 0 s and 60 s), as they should, but on real house
the crossover and HPSS are under-sensitive (0.0 to 0.54 per beat where the kick plays), and the template is the closest to one
per beat once it has learned the kick (0.76). So the generated corpus favors the envelope stages more than this real material
does: this is the K13 warning, and the real-set check by Trevor (the CSVs) is still needed before S8.

### Decision for S8

Ship `crossover`, `hpss` and `f0` (one front end: 0.44 of today's worklet frame analysis, so a BassTracker costs about 1.44
times today's worklet per frame, inside the 1.5x budget of K3; measured in node at 10 ms hops, not inside the worklet).
Reasons: each wins its fields on held-out by a wide margin over BassPresence alone (envelope correlation 0.70 to 0.73 against
0.24, noteF 0.23 to 0.34 against 0.01, kickF 0.61 against 0.27), they are cheap, and their weaknesses differ (the crossover is
fast and exact in time but ties the baseline where an 808 overlaps the kick; HPSS separates the held 808; f0 gives the only
pitch and confidence).

| BassFrame field | fed by |
|---|---|
| kick, kickStrength | `hpss` percussive rise first (best on dubstep and trap overlap, quiet in breakdowns), `crossover` kick band as the second opinion (best on house and drum-and-bass); S8 chooses by the tapped excerpts |
| bassline, bassEnv | `crossover` bass-band envelope (or `hpss` harmonic envelope: both 0.70 to 0.72 envCorr) times the sustained presence weight |
| bassNoteOnset | `f0` (voicing start, pitch step, re-strike), masked by the kick; fall back to `crossover` note rise where `f0` is unvoiced |
| bassPitchHz, bassConfidence | `f0` |

Not shipped: the **template** (kickF 0.36 held-out, regresses on trap, and the 50 ms window adds latency); it is cheap, though,
and the closest to 1 kick per beat on the real house sets, so it is the first candidate for a spare slot after the tapped
excerpts arrive. The two spare slots are reserved for it (a second kick strength) and for the confidence of a predicted kick
(S12), not for anything else until the tapped data decides.

The lag figures are not delays: they are measured against labels after the shifts were tuned for F, so the shipped tracker must
re-derive its group-delay compensation (S8's "frame time is the block end minus the chain's group and decimation delay") from
the filters, not copy these constants. The note leaks of `hpss` and `f0` in house-techno and drum-and-bass are above the
baseline's: S8 must not ship the note onsets as blocking until the leak is brought under it (a stricter presence or voicing
gate is the first thing to try; the stage constants are overridable with `--set` for that).

### K13 exit gate (no shipped stage may regress against BassPresence on tapped excerpts per genre)

**PENDING for drum-and-bass, dubstep-bass and hiphop-trap** (no tapped set yet; house-techno is below) (Trevor taps them later; run the gate with
`--dir <folder with the tapped WAVs and .bass.json> --split all`). On the generated held-out split the gate would already fail
in these cells and S8 must resolve or accept them with a reason: `crossover` kickF on dubstep (0.340 against 0.348, flat),
`template` kickF on trap (0.277 against 0.381), and the note leak of `hpss` and `f0` in house-techno and drum-and-bass.

**house-techno, run on tapped `fredagain1` and `fredagain2`** (kicks and spans, no notes; `node bass-lab.mjs --dir .debug-in
--split all`, after the presence retune of FU10, so the baseline is the retuned BassPresence):

| stage | kickF | kick leak per beat | kick lag med / p95 ms | bass leak per beat |
|---|---|---|---|---|
| baseline (legacyNormalized) | 0.547 | 0.045 | 10 / 58 | 0.021 |
| crossover | **0.370 (fails)** | 0.019 | -33 / 23 | 0.071 |
| hpss | 0.636 | 0.064 | -30 / 47 | 0.041 |
| template | **0.707** | 0.057 | -30 / 43 | 0.000 |
| f0 | - | - | - | **0.201 (fails)** |

- **The crossover fails K13 on real house** (kickF 0.37 against 0.55): its kick is nearly silent on these sets, as the S7
  advisory warned. It must not be the kick of S8.
- **The template wins the kick on real house** (0.71), reversing the generated held-out order (where it was 0.52 and HPSS
  0.71); HPSS also beats the baseline (0.64). Both leak a little more kick into kick-absent spans (0.06 against 0.045).
- **Every stage leaks more bass into tapped bass-absent spans than BassPresence**: f0 reports 0.20 notes per beat where
  there is no bass (ten times the baseline), HPSS 0.04, the crossover 0.07. S8's bass events must be gated by presence
  (or by a stage's own absence test) to pass.
- **Lag**: the stages' compensated stamps are about 30 ms before the tapped kicks (median), the baseline 10 ms after. The cause
  is not established: the best shift is +50 ms on fredagain1 and 0 on fredagain2, so an offset of fredagain1's labels is as
  likely as the stages' delay compensation. S8 scores report times instead, which need no compensation.
- **The template here learned each track's kick, and that was unstable** (40 ms window: fredagain2 recall 13% at threshold
  0.60, 88% at 0.65), so the shipped one does not learn. See "BassTracker (S8a)".
- Notes and envelope cells stay unavailable: no bass notes were tapped (optional in C2).

**Revised decision for S8 (supersedes "Decision for S8" above for the kick):** kick from `template` with `hpss` as the
second opinion, drop the crossover's kick (keep the crossover only as the shared front end), and gate `f0` notes by
presence. The other three genres stay PENDING until tapped sets exist; S8 may ship on house-techno evidence only with that
gap stated.

### D19 result (Trevor, Chrome 158.0.8127.108 and DuckDuckGo 0.183.3)

A display-capture audio track reported `echoCancellation`, `noiseSuppression` and `autoGainControl` all **true**: the engine
asked only for `{ audio: true, video: true }` and got Chrome's voice-call defaults. #209 asks for all three off, as device
capture already does; rerun the check on the live site after it merges to confirm the browser honors it for display audio.

### D19 check (needs a browser and a human; no code)

Check once that `getDisplayMedia` does not apply voice processing to the captured audio: open the app in Chrome, pick tab or
screen audio, and in DevTools run `stream.getAudioTracks()[0].getSettings()` on the stream the engine holds (or log it at
`audioEngine.ts` where the display stream is opened); `echoCancellation`, `noiseSuppression` and `autoGainControl` should all
read `false`, or be unsupported on a display track. If any reads `true`, record it here and in S8: the engine must pass those
constraints explicitly. Record the browser version.

## Measurement timing fix

Repair R2 (follow-ups FU2 and FU4 of the independent review). What changed:

- **Hub kick events are stamped at the render tick that reveals them**, one event per counted kick, as every envelope pipeline
  is (`replay.ts`). Before, the kick carried its analysis time, so a lag compared two different quantities.
- **`envelopeEvents`** compares each tick with the peak of the previous `ENVELOPE_PEAK_WINDOW_S` excluding the current tick and
  requires the value to exceed `ENVELOPE_MIN_EVENT` (0.02), so the first tick after a silent stretch no longer fires.
- **Replay latency is optimistic by about `FFT_SIZE / 2` samples (512, 11.6 ms at 44.1 kHz) compared with live**: the replay
  delivers a batch at its last frame's centre time, live the batch exists only at its end sample. Delivering at the end sample
  was tried and moved five blocking `beat.errorMedianMs` cells through the replay's beat derivation, so it was left (a replay
  restructure); every replayed bass lag is that much better than a live one.
- **The lab's tuned time shifts are gone** (`XO_*_SHIFT_S`, `HPSS_*_SHIFT_S`, `TEMPLATE_SHIFT_S`, `F0_*_SHIFT_S`). The cause of
  FU2 was not the measure (`bassMeasures.test.ts` now proves that a constant delay comes out as that lag and that F is
  unchanged by any shift under the 50 ms tolerance) but the lab's presence gate: it read the presence at the event's
  compensated time, so a later shift read a risen presence and kept more kicks, and F followed the shift (crossover: 0.08 at 0,
  0.61 at +30 ms, 0.01 at +50 ms) while the lag of the few matched events stayed near zero. The gate now reads the presence
  at the time the stage raised the event plus `PRESENCE_GATE_DELAY_S` (0.03, the presence's own low-band time constant; 0.06
  gives the same table, and 0 is the unheld gate), and each event is stamped with the stage's group delay taken out. The delays
  (each filter's delay at DC, flat within a few percent below its corner): a front end LR4 at 300 Hz is 1.50 ms, the
  crossover's LR4 at 110 Hz 4.10 ms (kick: 5.6 ms; notes: 1.50 ms, the bass band being the front end minus the kick band),
  HPSS 1.50 ms plus half its 64 ms window (33.5 ms), the template 1.50 ms plus one low-rate sample (2.0 ms; the window start is
  taken out where the time is made), f0 1.50 ms plus half its 64 ms window for steps (33.5 ms) and 1.50 ms for re-strikes.
  The followers' time constants are not group delay and stay in the measured lag.

### Held-out before and after (mean of the 16 held-out mixes)

| Pipeline and measure | before | after |
|---|---|---|
| legacy kick (`hubKick`), kickF | 0.148 | 0.146 |
| legacy kick, lag median ms | 5.3 | 35.4 |
| legacy kick, kick leak per beat | 1.206 | 1.209 |
| legacyNormalized kick, kickF | 0.266 | 0.266 |
| legacyNormalized kick, kick leak per beat | 0.008 | 0.006 |
| legacyNormalized kick, lag median ms | 35.8 | 35.8 |
| legacy bassline (`hubBassline`), bass leak per beat | 0.134 | 0.130 |
| legacyNormalized bassline, noteF / bass leak / envCorr | 0.012 / 0.061 / 0.244 | 0.014 / 0.057 / 0.244 |
| gate input, kickF / kick leak | 0.609 / 0.104 | 0.623 / 0.072 |

The one large move is the legacy kick's lag: 5 ms was the analysis time, 35 ms is when the render tick sees the event.

### The lab's held-out table after the fix (mean over genres; lags are now true residual delays; kick lag p95 in brackets)

| Stage set | kickF | kick leak | kick lag med (p95) | noteF | bass leak | envCorr | note lag med (p95) |
|---|---|---|---|---|---|---|---|
| baseline (legacyNormalized) | 0.266 | 0.006 | 36 (45) | 0.014 | 0.057 | 0.244 | 22 (23) |
| crossover | 0.615 | 0.013 | 0 (2) | 0.210 | 0.043 | 0.696 | 24 (28) |
| hpss | 0.710 | 0.029 | -8 (6) | 0.136 | 0.099 | 0.724 | 11 (22) |
| template | 0.524 | 0.024 | -42 (-24) | - | - | - | - |
| f0 | - | - | - | 0.342 | 0.109 | 0.733 | 30 (46) |
| crossover + hpss + f0 | 0.615 | 0.013 | 0 (2) | 0.260 | 0.097 | 0.696 | 14 (37) |
| template + hpss + f0 | 0.524 | 0.024 | -42 (-24) | 0.339 | 0.109 | 0.724 | 30 (46) |

Without the 0.03 s hold (`--set PRESENCE_GATE_DELAY_S=0`) the crossover's kickF is 0.244 and the template's 0.321: their events come
before the presence has risen to the kick and the gate throws them away, so these two stages need the hold (30 ms of
latency on every gated kick) to win. HPSS reports 32 ms later and holds 0.608 without it. The template's -42 ms is a real
residual: its seeded shape is not aligned to the kick onset, so its stamp is early (not tuned away).

Real set advisory (`fredagain1.wav`, `fredagain2.wav`, house, 30 s windows, kicks per beat; the hub kick today is 0.46 to 0.78):
crossover 0.00 to 0.07 (it was 0.00 to 0.22), hpss 0.04 to 0.54, template 0.00 to 0.73, f0 kicks none (it has none), no
double fires except the template in one window (0.24). The corrected gate leaves the real-set picture of S7 unchanged for HPSS and
the template and worse for the crossover, which is nearly silent on real house.

### Does the S7 recommendation still hold?

Partly. Shipping `crossover`, `hpss` and `f0` still wins on the generated held-out split over BassPresence alone (envCorr 0.70 to
0.73 against 0.24; noteF 0.21 to 0.34 against 0.01; kickF 0.62 and 0.71 against 0.27), and the stages stay cheap. What changes:
(1) the crossover's kick needs the presence hold (a 30 ms latency) or it ties the baseline (0.244 against 0.266), so the kick
leads with `hpss` (0.71 held-out, 0.61 without the hold) and the crossover is the second opinion only with the hold; (2) the
template, at 0.52 with the hold, is no longer clearly out and stays the spare-slot candidate with an alignment fix; (3) the crossover
is nearly silent on the real house sets, so the K13 gate on tapped excerpts is more necessary, not less; (4) S8 must derive its
delay compensation from the filters as listed above, and then measure the residual lag, rather than tune it for F.

## Presence retune on tapped real sets

Follow-up FU10. Trevor's look check after S6 found Focused cubes, bass-ink and trio barely reacting to the bass on real
music, and his tapped labels (`fredagain1.bass.json`, `fredagain2.bass.json`, house-techno, split real) showed why:
BassPresence muted the bass where it was playing as well as where it was not. Measured with
`scripts/bass-lab/presence.ts`: the share of tapped bass-present time at weight >= 0.8 and of bass-absent time at weight
< 0.2, after a 3 s warm-up.

| Constants | fredagain1 present / absent | fredagain2 present / absent | held-out kick leak per beat | held-out envCorr |
|---|---|---|---|---|
| S5 (`LOW_TAU_S` 0.03, `REFERENCE_TAU_S` 30, `FULL` 0.8) | 29.2% / 97.6% | 12.6% / 90.0% | 0.006 | 0.244 |
| `FULL` 0.5 only (orchestrator sweep, lab CSVs) | 78% / 98% | 32% / 87% | - | - |
| `LOW_TAU_S` 0.1, `FULL` 0.5, `REFERENCE_TAU_S` 30 | 82.8% / 97.7% | 53.3% / 85.4% | 0.052 | 0.251 |
| `LOW_TAU_S` 0.1, `FULL` 0.5, `REFERENCE_TAU_S` 40 | 82.5% / 97.7% | 52.6% / 85.8% | 0.023 | 0.254 |
| **chosen: as above with `EXPONENT` 0.25 -> 0.15** | **82.5% / 97.7%** | **53.1% / 85.9%** | **0.022** | **0.264** |

- **fredagain2 at 86 to 96 s** (tapped bass-present, presence near 0): the bass there pulses, and a 0.03 s low-end follower
  fell between its notes, so the share read as the bass leaving. At 0.1 s the follower bridges the gaps; a kick still
  registers within a few frames. This one constant takes fredagain2's present share from 23% to 53% at `FULL` 0.5.
- **`FULL` 0.8 -> 0.5**: a real bass is rarely at its own peak; a pulsing or decaying bass sits near half its reference
  for most of the time it is audible.
- **`REFERENCE_TAU_S` 30 -> 40**: it does not move the real sets, but with the weight full at 0.5 it is what keeps the
  generated held-out kick leak at 0.023 (0.052 at 30 s, over the 0.05 bound).
- **`EXPONENT` 0.25 -> 0.15**: it barely moves the real sets or the leak, but with the slower reference AC7 needs it: 6 dB
  more on the non-bass bands alone lowered trap's presence by 21% at 0.25 (bound 15%); a smaller power of the upper
  loudness takes less of that gain into the share.
- The absent side stays above the 85% bound on both sets; the present side of fredagain2 reaches 53%, above the 50% bound
  but well short of fredagain1, since most of fredagain2 is breakdown and build (23 s of tapped bass in 100 s).

Real-split bass cells for house-techno now come from these labels (71 new cells); no non-bass cell changed status.

## BassTracker (S8a)

`app/features/rhythm/bass/bassTracker.ts`: the kick and the bassline level from the audio itself, run offline by the
scorecard (`bass:tracker.kick`, `bass:tracker.bassline`). Nothing live reads it until S8b.

- **Kick**: a fixed kick shape (35 ms, threshold 0.55) matched against the low band, gated by the presence. No learning.
- **Bass level**: the harmonic part of the low band, weighted by the sustained presence.
- **No pitch or notes**, unlike the S7 decision: f0 put 0.16 to 0.29 notes per beat where there was no bass (bound 0.1), its
  noteF was 0.04 to 0.30, it took the CPU to 1.54x (budget 1.5) and no reader uses it. C1 slots 3 to 5 stay 0.

Kicks at the report time, the moment a reader can see them. An event counts within -70 to +130 ms of a kick, so a late
detector shows as lag and not as a miss (`scripts/bass-lab/trackerSweep.ts`; the scorecard's kickF keeps its tighter bound):

| | fredagain1 recall / precision | fredagain2 | generated held-out (8 mixes) |
|---|---|---|---|
| today's kick layer | 36% / 92% | 65% / 72% | 17% / 42% |
| **BassTracker** | **89% / 92%** | **88% / 64%** | **70% / 52%** |
| BassTracker median lag, kick leak per beat | 20 ms, 0.029 | 27 ms, 0.075 | 30 ms, 0.004 |

None of these columns is an independent check. Both tapped clips informed the choice of detector, and the sweep that chose
the kick length and threshold printed the held-out mean beside them, so the held-out mixes were in view too (since S8b the
grid no longer prints it). The held-out kicks are also the same family of synthetic kick the template was drawn from. Expect
less on new material; a newly tapped clip is the next fair test. **Stability**:
over threshold +-10% and length 30 to 40 ms, recall stays within 76 to 92% (fredagain1), 88 to 94% (fredagain2) and at 70%
(held-out). Bass level correlation on held-out: 0.59 to 0.89 by genre (0.17 to 0.36 today). Cost: 1.33x today's frame
analysis.

**Missed:**
- **AC5, bass**: the bass level's events on bass-absent spans are 0.09 (drum-and-bass), 0.14 (dubstep), 0.15 (house) and 0.17
  (trap) per beat on held-out; the bound is 0.1. Both tapped clips are under 0.03. A faster presence average made it worse.
  Kicks bleeding into the level were the cause; fixed by the kick hold ("Bass leak: the kick hold" below).
- **Precision** under 70% on fredagain2 and the generated drum-and-bass, dubstep and trap mixes: extra kicks, cause
  not yet investigated.

## Migration onto BassSource (S6a-d)

Every reader that qualified now reads its bass through `useBassSource(<reader>)`, legacy-backed. At sync offset 0 each
moved input is equal frame for frame to what the reader read before (an equivalence spec per reader drives the old and
the new computation from the same fake hub and layers); with a sync offset the gate input now follows the render time
like the rest (AC17, D24). The one intended change is the S5 presence weight on the bumps of cubes and bass-ink (D12),
each behind a named constant (`CUBES_BASS_PRESENCE`, `BASS_INK_BASS_PRESENCE`).

| Reader | Moved | Stays on the old path until the tracker flip (AC19) |
|---|---|---|
| cubes (S6b) | gate bump (`gateInput`, presence-weighted), Focused kick (`kickStrength`) and bassline (`bassEnv`) | the analyser's full-spectrum columns: per-bin band levels, not one bass value |
| dancing-character (S6c) | `lowEnd`, `gateInput` (DANCER_BUMP not presence-weighted, K5); the scene no longer updates the hub itself | none |
| bass-ink (S6a) | gate bump (`gateInput`, presence-weighted), Focused kick (`kickStrength`), Focused bass `max(bassEnv, layers.low)` | the private analyser's bass level and the `readBandLevels` bass band (not measured); the aurora is untouched |
| trio-color-wave (S6d) | Focused bass sheet `max(bassEnv, kickStrength, layers.low)` | the sheet's own analyser bass bars (not measured) |
| bandLevels (S6d) | none | the shared multi-band reader (own analyser, shared with bass-ink; not measured) |
| RhythmStats (S6d) | none | it reads the tracker's kick band onset level, not `HubLayers.kick`, so hub-signal parity cannot hold |

The own-analyser inputs were not compared offline in these slices; they move at the tracker flip (S9), where AC8's
recordings measure them. C1a is frozen as of S6d (`docs/plans/bass-isolation-r3/contracts.md`).

## BassTracker live (S8b)

The rhythm worklet now runs the `BassTracker` (S8a) on every mono block, before the extractor, and steps it once per
extractor frame after the band detector. Its frame rides in the packed frame after the chroma: `FRAME_BASS_COUNT` 12 slots
at `FRAME_BASS_OFFSET` (kick onset, kick strength, bass level, then 0; contract C1), and `FEATURE_MESSAGE_VERSION` is 3.
The beat tracker never reads those slots (it reads each feature by its own offset), so its results are unchanged. The hub
parses them into rings beside the band values and reveals them at the render time like the bands; the kick is counted when
the frame arrives and the ring holds a cumulative count, so a render tick that skips frames (30 fps reveals three or four) still
steps the count once per kick. `BassSource` has a `tracker` backing: `kickOnset` from that count (per view), `kickStrength`
and `bassEnv` from the slots at the revealed frame (a kick's strength decays with a 0.12 s time constant, so the value at the
revealed frame still holds most of the peak), and `presence`, `lowEnd` and `gateInput` as legacy. `gateInput` stays legacy in
this slice by decision.

After the review of S8b: a view's kick count never goes down (a render time that steps back over a kick, when the sync
offset grows, no longer reports it twice), the bass level eases in over 0.5 s after a start or a reset instead of reading
full while its running peak is empty, and the kick matcher sums its window energy afresh once per pass of its ring. Legacy was the default for every reader and in production until S9 (below).

How to switch (DEV build only): `?bass=tracker` for every reader, `?bass=cubes:tracker` or a comma list such as
`?bass=cubes:tracker,bass-ink:tracker`, or the local-storage key `av.dev.bassSource`. `debug:viz` records each reader's
backing in its `bassSource.<reader>` column and the tracker's `trackerKicks` and `trackerKickStrength` in the `bass` probe. (The switch, `av.dev.bassSource`, `debug:viz --bass` and the `bassSource.<reader>`
column were retired in S10, PR 216; the `trackerKicks` probe columns remain.)

What changes under `tracker`, from what each reader reads:

| Reader | Reads | Changes under the switch |
|---|---|---|
| cubes | Focused: `bassEnv`, `kickStrength`; standard: `gateInput`, `presence` | Focused on: the bassline and kick inputs of the bars come from the tracker. Focused off: nothing |
| bass-ink | Focused: `bassEnv`, `kickStrength`; standard: `gateInput`, `presence` | Focused on: the focused band levels and the layer kicks. Focused off: nothing |
| trio-color-wave | Focused: `max(bassEnv, kickStrength, layers.low)` | Focused on: the bass sheet. Focused off: nothing |
| dancing-character | `lowEnd`, `gateInput` | Nothing (the gate input stays legacy by decision) |

Measured live (`debug:viz`, cubes, 60 fps, kicks within -70 to +130 ms of the taps; one recording per clip):

| | fredagain1 recall / precision, median lag | fredagain2 |
|---|---|---|
| today's `kickStrength` | 37% / 92%, 15 ms | 65% / 67%, 39 ms |
| tracker's kick count | 88% / 93%, 35 ms | 94% / 65%, 37 ms |

Total JS goes from 402.1 to 404.6 kB (limit 405): the worklet bundles the tracker. D28 allows up to 405.5 for the core.

No reader reads `kickOnset`, so the tracker's kick count is visible only in the telemetry for now. The standard-mode bumps use
`gateInput` and so are expected not to change. The replay and the scorecard feed zeros in the bass slots, so their values do not
change.

## Bass leak: the kick hold (FU12)

**Cause, tested.** Of the bass level's events on bass-absent spans of the held-out mixes, 10 of 11 (drum-and-bass), 10 of
12 (dubstep) and 18 of 19 (house) land within 80 ms of a kick; trap 3 of 8. Almost all come from the kick-only intros,
not from the long breaks: there the generated kicks ring like 808s (decay 0.13 s, driven), and the ringing lasts longer
than the harmonic split's median looks back (17 frames), so it passes as harmonic about 0.1 to 0.16 s after each kick and
the level rises with every kick. A fixed hold after the kick at the level before it did not help (the ringing arrives
after the hold's reference is taken), nor did an early release on any rise (the late ringing is itself a rise).

**Fix.** `KickHold` (`app/features/rhythm/bass/bassKickHold.ts`): after every kick the matcher finds, the bass level is
capped at what was heard between kicks (a follower released over 0.6 s) for up to 0.45 s. The cap ends early when the
harmonic level shows a note: it holds within 95% of its peak for 0.1 s, or it rises by 0.05 after falling. A ringing kick
only falls. Chosen on the tuning mixes only (hold 0, 0.3, 0.45, 0.6 s by rise 0.05, 0.1 by sustain 0.03 to 0.15 s by share
0.9 to 0.98); 0.45 s is the only hold that puts every tuning genre under the bound. The held-out mixes were looked at
while finding the cause (above), not while choosing the values; they are not unseen.

| Bass leak per beat (bound 0.1), bass level correlation, bass level lag | before | after |
|---|---|---|
| tuning dnb / dubstep / house / trap | 0.090 / 0.162 / 0.192 / 0.154 | 0.033 / 0.081 / 0.061 / 0.092 |
| held-out dnb / dubstep / house / trap | 0.099 / 0.146 / 0.174 / 0.165 | 0.054 / 0.097 / 0.055 / 0.082 |
| held-out correlation | 0.83 / 0.86 / 0.59 / 0.91 | 0.79 / 0.83 / 0.63 / 0.84 |
| held-out lag (best-correlation shift) | 30 / 90 / 40 / 70 ms | 30 / 180 / 40 / 160 ms |
| fredagain1 / fredagain2 leak | 0.029 / 0.025 | 0.029 / 0.025 |

**Cost.** A bass note that starts with a kick rises later, by its peak plus 0.1 s: on the dubstep and trap held-out mixes,
whose 808 notes start on kicks, the level's lag goes from 90 to 180 ms and from 70 to 160 ms. Kicks are unchanged (the hold
only touches the bass level). The tapped clips have no bass-level labels, so whether the later rise shows on real sets is
for the side-by-side review of S9.

## The tracker becomes the default (S9)

`DEFAULT_BASS_SOURCE_KIND` is `tracker` (`app/features/audio/hub/bassSource.ts`), in production too. Every reader takes
the kick, its strength and the bass level from the BassTracker, and presence, low end and gate input from the legacy
signals, as the tracker backing always did. `?bass=legacy` (DEV) brought the legacy signals back until S10 (retired in S10, PR 216).

**What changes.** Cubes, bass-ink and trio with Focused on (their default). Focused off and the dancer read only
`presence`, `lowEnd` and `gateInput`, which are legacy under both backings, so they cannot change; `sweep:gate` and
`replay:gate` replay the gate's inputs, which are identical, so they were not re-run. All three visualizers move in one
change rather than one per PR: they share the one source, and Trevor reviewed them together.

**AC18 review.** 2026-12-10, Trevor, with the DEV switch on his own sets (cubes, bass-ink and trio, Focused on): the
tracker preferred ("the new tracker looks good"). Before it, the legacy detector "only catches maybe 50% of the beats".

**AC8 recordings** (`debug:viz --bass legacy|tracker`, a flag retired in S10, PR 216; headless, Focused on, fredagain1 0 to 86 s and the generated house
held-out mix 0 to 75 s; reactions scored by the live scorecard's `hitShare` and `falseFireShare` against the labelled
kicks, F from the two; fires per beat inside the kick-absent spans; mean of the runs n):

| | n | fredagain1 F legacy / tracker | kick-absent fires | house F legacy / tracker | kick-absent fires |
|---|---|---|---|---|---|
| bass-ink (`bass-ink.kicks`) | 1 | 0.27 / **0.53** | 0.029 / 0.029 | 0.02 / **0.50** | 0 / 0 |
| cubes (`cubes.out`) | 3 | 0.21 / 0.20 | 0.029 / 0.029 | 0.21 / 0.22 | 0.005 / 0.010 |
| trio (`trio-color-wave.out`) | 1 | 0.11 / 0.11 | 1.26 / 1.17 | 0.58 / 0.61 | 0.17 / 0.19 |

Bass-ink's kick flashes follow the kicks far better. Cubes and trio are level within the run-to-run spread (one cubes run
on house gave 0.29, its repeats 0.19 and 0.15). Their `out` columns follow the whole picture, not the bass alone, so the
plan's "F at most 0.02 below" is met only within that spread; the kick-absent fires differ by one fire over three runs
(cubes, house). On fredagain1 the one kick-absent span holds the same single fire for every run. These are the kicks
the visuals react to, not a measure of how they look; the review above is that.

## Results and what is next (S10)

S10 retired the legacy kick and bassline backing: `BassSource` reads the kick, its strength and the bass level only from
the BassTracker, and its DEV switch (`?bass=`, `av.dev.bassSource`), the per-reader `bassSource.<reader>` telemetry column,
`debug:viz --bass` and the e2e check that the switch did not ship are gone. Not moved to `scripts/`, by decision: the hub
layers' `kick` and `bassline` still feed the layers' other readers (`dominant`, the Focused snare and hats), and
presence, low end and the gate input (`BassPulse`) are hub signals the readers still use, not the retired detectors. The
scorecard's `hubKick` and `hubBassline` pipelines keep measuring them offline as the reference.

**Before and after, per genre** (generated held-out mixes, offline scorecard at the live report time; kickF within 50 ms,
leak per beat on the absent spans, bound 0.1; envCorr against the generated bass envelope):

| Genre | kickF legacy / tracker | kick leak legacy / tracker | bass leak legacy / tracker | envCorr legacy / tracker |
|---|---|---|---|---|
| drum-and-bass | 0.07 / **0.58** | 0.84 / **0** | 0.099 / **0.054** | -0.17 / **0.80** |
| dubstep | 0.13 / **0.54** | 1.15 / **0.016** | 0.085 / 0.097 | -0.15 / **0.83** |
| house | 0.07 / **0.76** | 1.45 / **0** | 0.183 / **0.055** | -0.12 / **0.63** |
| trap | 0.26 / **0.53** | 1.06 / **0** | 0.226 / **0.082** | -0.16 / **0.84** |

On Trevor's tapped sets, live: 88% and 94% of the kicks against 37% and 65% (S8b). Trevor preferred the tracker side by
side (S9). Every bass leak cell is under its bound; dubstep's rose from 0.085 to 0.097, still under it.

**Stretch slices: not started.** Kick prediction (C1 slots 6 and 7), sections (8 and 9) and bass pitch (3 to 5) stay 0; the
plan's goal is met without them.

**Next work, in order of value:**
- Kick precision: about a third of the tracker's kicks on fredagain2 and the generated drum-and-bass, dubstep and trap
  mixes are not labelled kicks (precision 50 to 65%).
- The kick hold delays a bass note that starts on a kick (dubstep and trap held-out lag 90 to 180 ms and 70 to 160 ms);
  check on real 808-heavy sets.
- More tapped real clips, so a choice can be checked on material nothing was tuned on.
- The dancer's gate input on the tracker (needs a `sweep:gate` retune; today it is the hub's `BassPulse`).
- Bundle headroom: 404.8 of 405 kB.

## Fewer extra kicks: a longer refractory

Most of the tracker's extra kicks came 100 to 250 ms after a real one: the matcher firing again on the kick's own ringing,
or on a bass note right behind it (on dubstep about half of them sit on a labelled bass note). The kick strength cannot
tell them apart (both at the 0.6 floor). `BASS_KICK_REFRACTORY_S` goes from 0.1 to 0.15 s, chosen on the tuning mixes and
the tapped clips (0.15, 0.2, 0.25, 0.3 swept; from 0.2 s real kicks start to drop), then the held-out mixes checked once.

| Recall / precision, -70 to +130 ms | dnb | dubstep | house | trap | fredagain1 | fredagain2 |
|---|---|---|---|---|---|---|
| tuning, 0.1 s | 83 / 60 | 73 / 40 | 74 / 73 | 75 / 75 | 89 / 92 | 88 / 64 |
| tuning, 0.15 s | 83 / 74 | 73 / 46 | 74 / 83 | 75 / 90 | 89 / 94 | 88 / 74 |
| held-out, 0.1 s | 84 / 48 | 71 / 44 | 71 / 82 | 50 / 55 | | |
| held-out, 0.15 s | 84 / 65 | 71 / 48 | 71 / 90 | 50 / 60 | | |

In the scorecard's tighter kickF (50 ms on generated mixes, 70 ms on tapped ones) drum-and-bass rises the most (held-out
0.58 to 0.71), trap tuning 0.75 to 0.82 and fredagain2 0.68 to 0.74, while house (held-out 0.76 to 0.73) and dubstep (0.54
to 0.52) dip: an early extra kick now sometimes holds off the real one right behind it. Kicks in kick-absent spans fall
everywhere (fredagain2 0.075 to 0.050 per beat). The bass level moves by at most 0.01 (its kick hold starts on fewer kicks).
What is left on dubstep is mostly 808 bass notes that start like a kick. The synthetic ratchet (`scripts/scorecard/bass-synthetic-baseline.json`) is rewritten on
purpose for it: on the short held-out mixes kickF goes 0.55 to 0.68 (drum-and-bass), 0.71 to 0.68 (house), 0.52 to 0.50
(dubstep) and 0.38 to 0.37 (trap), and every kick leak cell falls.

## Dancer gate with a sync offset (FU9)

Since r3 (D24) the dancer's gate input, `BassFrame.gateInput`, is read at the render time, which includes the user's
sync offset. The offline replay used to step the gate at offset 0 only. `replayPcm` now takes `syncOffsetMs`: the shipped
gate's pulse is recorded at the audio time and read back at audio time minus the offset through a `TimeRing`, as
`BassSource` does. Only that input moves; the tracker, the dancer's lock (which never reads the gate input), the
comparison gates and every output at offset 0 are unchanged. Run it with
`npm run probe:gate-inputs -- --dir <folder> --sync-offset-ms 100`. Seconds from the dancer's lock to the shipped gate's
first opening on every kick track of `.debug-in`:

| Track | Lock (s) | Offset 0 | Offset 100 ms |
|---|---|---|---|
| drifting-tempo | 3.17 | 3.40 | 3.50 |
| drums-100 | 3.13 | 3.38 | 3.48 |
| drums-128 | 3.13 | 2.82 | 2.92 |
| drums-150 | 3.13 | 3.00 | 3.10 |
| half-time-shuffle | 11.40 | 7.18 | 7.65 |
| high-bpm-dnb | 8.17 | 1.72 | 1.82 |
| imyourgirl | 3.13 | 0.15 | 0.25 |
| lonley | 8.13 | 5.37 | 10.93 |
| low-bpm-rnb | 3.13 | 14.92 | 24.13 |
| summer2000 | 8.13 | 6.10 | 6.20 |
| syncopationbass | 3.13 | 1.73 | 1.83 |
| syncopationbass2 | 3.13 | 1.80 | 2.35 |
| trap-2to1-double-90 | 3.13 | 3.07 | 3.17 |
| trap-2to1-half-140 | 3.18 | 0.77 | 0.87 |
| trap-4to3-120 | 8.13 | 0.77 | 0.87 |
| bassline-kick-120 | 3.13 | 3.83 | 2.85 |
| **Sum** | | **60.0** | **75.9** |

Reading: a 100 ms offset delays the opening but does not prevent it on any kick track. On 11 of 16 tracks the delay is
the offset itself (0.10 s), as the shifted input reaches the same gate rule 100 ms later. Four tracks lose more:
half-time-shuffle (+0.47 s), syncopationbass2 (+0.55 s), lonley (+5.6 s) and low-bpm-rnb (+9.2 s), where the shifted
pulse misses a beat window the gate needed once and waits for the next qualifying beat; the last two were already the
slowest to open at offset 0. bassline-kick-120 opens 1.0 s earlier, so the shift can also move a first qualifying beat
earlier. The sum rises by 15.9 s, of which 14.8 s is lonley and low-bpm-rnb. The dancer's lock times are identical at
both offsets. Whether a gate retune should absorb the offset (for example by judging the pulse on the beat clock shifted
by the same offset) is not decided here.

