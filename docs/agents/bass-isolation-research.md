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
| `presence` | `HubLayers.low` |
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
