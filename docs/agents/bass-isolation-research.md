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
| bass-ink | `BassBump(GATE_BASS_BUMP)` stepped on `hub.snapshot.gateBass.pulse` (`lastGateRaw`) | `bass-ink/useBassInkScene.ts`, `bass-ink/bassInkBass.ts` | `gateInput` | hub-signal |
| bass-ink (Focused, `inkFocused`) | `layers.kick` into the kick ripples (`layerKicks.step`); `max(layers.bassline, layers.low)` as bass in `inkFocused.ts` | `bass-ink/useBassInkScene.ts`, `bass-ink/inkFocused.ts` | `kickStrength`; `max(bassEnv, presence)` | hub-signal |
| cubes | bass energy of its own analyser spectrum (`getByteFrequencyData`) | `cubes/useCubesScene.ts` | `lowEnd` | own-analyser |
| cubes (`cubesBass`) | `BassBump` on `snapshot.gateBass.pulse`, drives the backdrop flash | `cubes/cubesBass.ts`, `cubes/useCubesScene.ts` | `gateInput` | hub-signal |
| cubes (`cubesFocused`) | `layers.kick` into the ripples, `layers.bassline` as the bass swell | `cubes/cubesFocused.ts` | `kickStrength`, `bassEnv` | hub-signal |
| dancing-character | `hubLowEnd(hub.snapshot.bands)` | `dancing-character/useDancingCharacterScene.ts`, `hub/bassBump.ts` | `lowEnd` | hub-signal |
| dancing-character | `BassBump(DANCER_BUMP)` on `gateBass.pulse`, input of the bass gate | `dancing-character/useDancingCharacterScene.ts`, `dancingCharacterConfig.ts` | `gateInput` | hub-signal |
| trio-color-wave | bass bars from its own analyser (`createAnalyser` in the sheet) | `trio-color-wave/trioColorWaveSheet.ts` | `lowEnd` | own-analyser |
| trio-color-wave (`trioFocused`) | `max(layers.bassline, layers.kick, layers.low)` as the bass bar | `trio-color-wave/trioFocused.ts` | `max(bassEnv, kickStrength, presence)` | hub-signal |
| RhythmStats, bass-ink set director, trio enhanced look | `tracker.state.bandOnsets[0]` (kick band onset level) | `components/RhythmStats/RhythmStats.tsx`, `bass-ink/setDirector.ts`, `trio-color-wave/enhanced/trioEnhancedLook.ts` | `kickStrength` | hub-signal |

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
