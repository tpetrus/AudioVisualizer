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
