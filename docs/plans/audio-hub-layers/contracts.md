# Audio hub layers: frozen contracts

Plan: `audio-hub-stems.plan.json` (revision 1, hash `9b5d7e78c36b1643`). The plan was written against `c03849a`; this
work branches from `origin/main` at `c6f4d45`, which added the enhanced looks of cubes and bass-ink and the bass-ink
orbit. The scope below is the plan's, raised to cover them (approved by the user). Frozen by the orchestrator before
any task was dispatched: a change to anything here is an escalation, not a task decision.

## C1 `HubLayers`, C2 `AudioHubLayersReader`, C5 `LayerSpectrumSource`

The types, their comments and the dominant-layer indices are in `app/features/audio/hub/layers/types.ts`; that file is
the contract. In short:

- Every layer is 0..1, 0 at rest, in silence and with no source, salience-gated against its own history, and describes
  the hub's render time. `bassline` from the hub's sub and bass bands (not `gateBass.pulse`); `kick`, `snare`, `hats`
  from the hub's onsets (`kick`, `snare`, `highs`); `low`/`mid`/`high` from grouped hub bands; `lead`, `percussive`,
  `brightness` from time-stamped analyser hops read at the render time. Those three never drive a primary pulse.
- `dominant` is an index into `DOMINANT_LAYERS` (`drums`, `bassline`, `lead`) or `NO_DOMINANT_LAYER` (-1). It reads -1
  until the dominant-layer task lands; consumers already pick their accent from it.
- `update(now?)` updates the hub first, is a no-op at the same time, and allocates nothing. Gates restart on a source
  change, on `acquire`, on a time step over 250 ms and on a hub time reset.
- `acquire(tracker?)` binds the layer analyser (fftSize 2048, smoothing 0, float dB to linear power, a new hop only
  after fftSize / 2 samples of audio time) while at least one consumer holds it; it returns the release. A hop is stamped
  with the end of its window, so `lead`, `percussive` and `brightness` run about half a window (21 ms at 48 kHz) late.
- `useAudioHubLayers()` (`useAudioHubLayers.ts`) returns the context's reader (the `audioHubLayers` singleton by
  default) and acquires it for the component's lifetime. Specs use `app/test/fakeAudioHubLayers.ts`.
- `layerReader.ts` exports `LayerReader` and `audioHubLayers`. It is a stub until task S1 replaces its body.

## C3 Focused control

- Cubes: `cubesControls` gains a checkbox `focused`, label `Focused`, section `Response`, default
  `CUBES_FOCUSED_DEFAULT` (exported from `cubesControls.ts`, `true`).
- Bass-ink: `bassInkControls` gains a checkbox `focused`, label `Focused`, default `BASS_INK_FOCUSED_DEFAULT` (exported
  from `bassInkControls.ts`, `true`), in the section that holds its response controls.
- `focused: false` runs today's code path unchanged, enhanced looks included.
- `focused: true` drives every music reaction that today reads the analyser's spectrum from `HubLayers` instead,
  through a pure step in `cubesFocused.ts` / `inkFocused.ts`:
  - cubes: the grid's band levels, which also feed the enhanced look's `CubesFxFrame.bands`;
  - bass-ink: the `SpectrumField` rows (shaders and `setSpectrum` unchanged; amended 2026-11-30: no longer one column
    group per layer but a small ripple as tall as the core's swell from the hub's bass bump, `stepFocusedRipple`, and the
    shell's kickwave runs faster by the core's size, `InkCloud.setResponse`, so the shell and the core move as one), the orbit's
    band levels (`bassInkOrbit`) and the mid and high texture levels (amended 2026-11-30: and the dust's star groups,
    `stepFocusedStars`).
- In both modes what the scorecard replays is unchanged: cubes' `stepCubesBass` over `snapshot.gateBass`, and
  bass-ink's bump, bass gate, kick ring, set director and its energy envelope. The energy envelope keeps reading
  `bassLevel` of the analyser's spectrum in focused mode too: it paces the set director over seconds and is replayed by
  `scripts/scorecard/engine/setDirector.ts`, so it is not a per-bin reaction. Focused bass-ink never calls
  `SpectrumField.update` or `readBandLevels`.
- Amended 2026-11-30: focused bass-ink learns nothing about the beat. Its kick ring reads the hub's kick layer through
  `LayerKicks` instead of the bass gate, it has no beat punch, and it breathes at the free rate. The bass gate still
  steps every frame (telemetry), and what the scorecard replays for bass-ink is the standard look's path.
- The dominant layer changes only an accent's color or shape, never the primary bass pulse (AC10).

## C4 Frozen files (invariant)

No diff in `app/features/audio/hub/types.ts` and `app/features/audio/hub/audioHub.ts`.

Amended 2026-11-30 (approved by the user): dancing-character and trio-color-wave were frozen too, as the plan's
non-goal. The user then asked for the recommendations made for them, in this PR, so they are no longer frozen:

- Trio color wave gains a `Focused` checkbox (section `Motion`, default `TRIO_FOCUSED_DEFAULT`, `true`, exported from
  `trioFocused.ts`). Focused keeps each sheet's spectrum shape and scales what its nearest row reaches by its band's
  layer (`stepTrioGates`: highs from `high`/`hats`, mids from `mid`/`snare` and half the `lead`, bass from
  `bassline`/`kick`/`low`); `brightness` only eases the bars' tip tint (`stepTrioTipTint`, standard look only), never a height. Off runs
  today's path unchanged.
- The dancer's bass gate may take a layer as its input only if `probe:gate-inputs` shows it within the gate specs'
  false-open bounds and no slower from the lock on the kick tracks than `gateBass`, and `scorecard:check` passes.
  Measured 2026-11-30 (`docs/agents/audio-presentation-audit.md`): neither `bassline` nor `kick` qualifies, so the
  dancer is unchanged; `probe:gate-inputs` keeps both as candidates.

## Telemetry (DEV only)

- The reader registers a probe `layers` while acquired with columns `bassline`, `kick`, `snare`, `hats`, `low`, `mid`,
  `high`, `lead`, `percussive`, `brightness`, `dominant`.
- Cubes adds columns `focused` (1 or 0) and `grid` (the mean of the band levels the grid shows) to its probe.
- Bass-ink adds a probe column `focused` and `field` (the mean of the newest `SpectrumField` row).
- `grid` and `field` are the reaction columns that AC7 scores with `debug:summary --reaction`.

## AC7 measurement

`debug:viz` gains `--toggle <label>` (repeatable): after the visualizer loads it clicks the settings panel's checkbox of
that accessible name, so `--toggle Focused` records full mode.
