# Architecture

How the parts fit together and the contracts between them. The reasons matter: most of these designs exist to avoid a
specific bug (stale values in render loops, leaked WebGL contexts, leaked audio nodes, a UI that doesn't update).

## Overview
```
 AudioEngine (plain TS singleton)          React (UI + lifecycles)               three.js (per visualizer)
 ───────────────────────────────          ───────────────────────               ─────────────────────────
 capture → GainNode → AnalyserNode ──▶ useAnalyser() ──▶ visualizer page ──▶ use<Name>Scene(containerRef, …)
 AGC timer, storage, listeners      ◀── engine actions (useAudio())             └─ useThreeScene(setup)
        │ notify()                                                                    setup → { camera, update,
        └──────────────▶ useSyncExternalStore re-renders subscribers                          resize, dispose }
```

## 1. Audio: `app/features/audio/`

### `AudioEngine` (`audioEngine.ts`): framework-free
Captures audio and owns the Web Audio graph. It has **no React imports**, so it can be tested on its own and outlives
re-renders. One instance per page load: `export const audioEngine = new AudioEngine()`.

- **Graph:** `MediaStreamSource → GainNode → AnalyserNode` (what visualizers read), plus two peak meters (raw input and
  normalized output). `AudioGraph` (`types.ts`) has only required fields; the engine holds `AudioGraph | undefined`. A
  graph exists completely or not at all.
- **Source switching:** `connect()` builds the new graph first, then tears down the old one, then notifies once.
  Subscribers go from the old analyser straight to the new one and never see `undefined` mid-switch (seeing it would
  unmount scenes or trip the guard).
- **AGC:** `updateGain()` runs every 30 ms and steers the gain toward `NormalizeSettings.targetPeak`.
- **Persistence:** all localStorage access goes through `storage.ts` (`read`/`write` helpers with the only try/catch;
  storage keys are unchanged from the Angular app).

### The external-store contract (engine → React)
The engine is a tiny observable store made for `useSyncExternalStore`:
```ts
private readonly listeners = new Set<() => void>();
readonly subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
public getAnalyser = () => this.graph?.analyser;          // snapshot getters are arrow properties
public getIsCapturing = () => this.graph !== undefined;
private notify() { /* calls a copy of listeners; logs (doesn't rethrow) listener errors */ }
```
Rules:
- `subscribe` and every snapshot getter are **arrow-function properties**, so `this` survives being passed as a bare
  callback (`useSyncExternalStore(engine.subscribe, engine.getAnalyser)`).
- **A getter returns the same reference until the value changes.** Return the stored object, never a fresh copy:
  `getNormalizeOptions = () => this.normalizeSettings`. Updates replace the object
  (`this.normalizeSettings = { ...old, ...changes }`). A new object per call makes React re-render forever.
- **Mutators follow the order: update state → persist → side effects → `notify()` last.** Forgetting to update the cached
  field or to call `notify()` is the classic bug (the UI won't change).
- Fast-changing values (meter levels, latency) are **not** in the store. Poll them on a timer (`useLevelMeter`,
  `PerformanceStats`).

### React bindings
| File | Purpose |
|---|---|
| `audioEngineContext.ts` | `AudioEngineContext` + `useAudio()` (throws outside the provider) |
| `AudioProvider.tsx` | provides the singleton; optional `engine` prop for tests/fakes. Mounted in `root.tsx` |
| `useAudioState.ts` | `useAnalyser`, `useCapturing`, `useNormalize`, `useNormalizeOptions`, each `useSyncExternalStore(engine.subscribe, engine.getX, engine.getX)` |
| analyser ownership | `useAnalyser()` returns the engine's tap: fixed settings (`ENGINE_TAP_SETTINGS`), assigning one throws. A visualizer that needs its own FFT size, smoothing or decibel range calls `useAnalyser(settings)` and gets a node only it owns (`engine.acquireAnalyser`), rebuilt on a source change; see `cubes/cubesAnalyser.ts`. Code may still build its own analyser downstream of the tap (`BassPulse`, the trio-color-wave sheets) |
| `useLevelMeter.ts` | polls the meters every 100 ms while a source is capturing; detects silence |

**Reading vs acting:** read state through the hooks above (re-renders on change); call actions on `useAudio()` directly
(`engine.startScreenCapture()`, `engine.setNormalize(…)`). Actions `notify()`, which updates the readers.

### Audio hub: `hub/` (contract C5)
The one place a visualizer gets audio features from: band energy, onsets per band, the beat and song changes, all read
at one render time. The analysis behind it runs once for every reader, in the rhythm worklet; nothing here is
recomputed per visualizer.

```
rhythm worklet ─ FeatureBatch v3 (band energy and the BassTracker's slots per frame, onset events stamped with audio time) ─▶ RhythmTracker
                                                         addFeatureListener: onBatch / onReset ─▶ AudioHub
visualizer render loop: hub.update() ─▶ hub.snapshot (one preallocated object, updated in place)
```

- **`AudioHub`** (`audioHub.ts`, `export const audioHub`) is framework-free and owns no React state. It keeps the last
  2.5 s of frames and the onset events not yet due in preallocated rings, and normalizes each band against its own
  running peak (half-life 3 s, constants in `hubConfig.ts`) when a batch arrives, so `update()` only reads.
- **Lifetime:** `RhythmProvider` loads the hub with a dynamic import the first time the engine has a source and starts
  it on the app's tracker, then keeps it attached across source changes and navigation until the provider unmounts.
  The first paint never loads it. On each new source the tracker calls `onReset`: held frames, pending onsets, peaks
  and old-clock times are cleared, and the counters keep counting.
- **`useAudioHub()`** (`useAudioHub.ts`) returns the hub (`AudioHubContext`, which defaults to the singleton; specs
  provide `FakeAudioHub` from `app/test/fakeAudioHub.ts`). A page passes it to its scene hook; it is a stable instance,
  so no `useLatestRef`.
- **`update(now?)`**, once per frame before reading: without an argument it reads at the tracker's render time (audio
  clock minus the user's sync offset, `timingModel.ts`). The beat is extrapolated to that time, so any offset moves
  it. Bands and onsets can only be read from frames that have arrived, which are a few tens of milliseconds old (half
  the analysis window plus one batch): at offset 0 or an earlier (negative) offset they are the newest frame and every
  onset received, and only a later (positive) offset delays them. A second
  call at the same time does nothing, so several readers in one frame cost nothing. It allocates nothing. With no
  source (a stopped capture) it puts the snapshot at rest: bands, gate bass and onset strengths 0, the beat unlocked,
  the counters kept.

`hub.snapshot` (types in `hub/types.ts`; never copy it into React state):

| Field | Meaning |
|---|---|
| `time` | the render time (AudioContext seconds) the snapshot describes |
| `bands` | `Float32Array`, one value per band in `HUB_BANDS` order: `sub` 20-60 Hz, `kick` 60-130, `bass` 130-300, `lowMid` 300-800, `mid` 800-4000, `highs` 4000-16000. 0..1, where 1 is the band's loudest of the last few seconds and silence is 0 |
| `onsets.kick` / `.bass` / `.snare` / `.highs` | `{ lastTime, strength, sinceSeconds, count }` for the newest onset at or before `time`. Available without a tempo lock. `strength` is not decayed: fade it with `sinceSeconds`. `count` only increases (the counters pattern). `strength` has two scales that are not normalized to each other: a phase onset's (a re-struck low note, reported as bass or kick) is relative to the phase function's own decaying peak, a level onset's to the decaying peak of its onset band, so kick and bass each mix both and equal strengths of two kinds are not equally loud. The names are frequency ranges, not instruments, and real music fires several per beat: gate on `strength` |
| `beat` | `phase`, `barPhase` (`undefined` until known), `tempo` (BPM, 0 unknown), `confidence`, `locked` (tempo and phase known), `beatsPerBar`, `barLocked` (a confident meter: gate downbeat effects on it), `beatCount`, `downbeatCount` |
| `section` | `changeCount` (song changes) and `lastChangeTime` (when the hub first saw the current one) |

### Hub layers: `hub/layers/` (focused signals)
An opt-in reader on top of the hub that turns its snapshot, plus a few descriptors of its own analyser, into named
musical layers a visualizer can react to without touching FFT bins. It is separate from the hub so the hub's snapshot
(and everything the dancer and the scorecard read) stays as it is; only the visualizers that call it pay for it. Cubes,
bass-ink and trio color wave use it by default (their `Focused` control; off restores their full-spectrum mapping).
Trio keeps each sheet's spectrum shape and scales its height by the band's layer. Contracts:
`docs/plans/audio-hub-layers/contracts.md`; types in `hub/layers/types.ts`.

- **`useAudioHubLayers()`** returns the reader (`AudioHubLayersContext`, the `audioHubLayers` singleton by default;
  specs provide `FakeAudioHubLayers` from `app/test/fakeAudioHubLayers.ts`) and acquires it while the component is
  mounted. Acquiring binds the layer analyser (fftSize 2048, smoothing 0, read as linear power) to the tracker's source
  and restarts the gates; the last release unbinds it. A page passes the reader to its scene hook like the hub.
- **`update(now?)`**, once per frame: updates the hub first, then the layers, so calling `hub.update()` as well costs
  nothing. A second call at the same time does nothing; it allocates nothing.
- **Salience gates** (`salienceGate.ts`): each layer is compared with a slow running mean and deviation of its own
  input and only opens when it clears `mean + k * deviation + floor`, with a fast attack and a slow release, so a
  layer reads 0 between the moments it stands out. Constants are in `layerConfig.ts`.
- **Restarts:** every layer goes back to 0 (no flash) on a new source, on each acquire, when the hub's time steps back
  or by more than 250 ms (a seek, a stall, a hidden tab), and while the tracker has no source.
- **Time basis:** every layer describes the hub's render time (sync offset applied). The descriptors are computed per
  analyser hop, stamped with its audio time and read from a ring at the render time, so they line up with the bands
  and onsets and do not depend on the frame rate.

`reader.layers` (one preallocated object; never copy it into React state). Every value is 0..1 and 0 at rest, in
silence and with no source. Latency is on top of the hub's own (a few tens of milliseconds for bands and onsets):

| Layer | Reacts to | From | Added latency |
|---|---|---|---|
| `bassline` | a new or louder bass note; a held one fades out of it after a few seconds. Its input is weighted by `snapshot.bassPresence` averaged over 1 s (S5), so a loud non-bass passage does not read as bass | hub bands `sub`, `bass` | attack 12 ms, release 0.3 s |
| `kick` / `snare` / `hats` | a drum hit that stands out from that kind's recent hits; the kick's input is weighted by `snapshot.bassPresence` (S5), so a kick needs the bass's share of the music to be really there (`snare` and `hats` are not weighted) | hub onsets `kick`, `snare`, `highs`, decayed by age (0.12 s) | attack 8 ms, release 0.16 s |
| `low` / `mid` / `high` | a rise in that range: `sub`+`kick`+`bass`, `lowMid`+`mid`, `highs` | hub bands | attack 12 ms, release 0.3 s |
| `lead` | heuristic lead or vocal presence: harmonic, not flat, 300 Hz-4 kHz, held. Pads and guitars can raise it | layer analyser | a hop (21 ms) plus rise 0.1 s, fall 0.4 s |
| `percussive` | percussive against harmonic energy (1 drums, 0 sustained tones), a causal median split over 200 ms of hops; the hub's onsets over its bands until 3 hops are held | layer analyser | a hop plus rise 30 ms, fall 0.15 s |
| `brightness` | spectral centroid, 200 Hz (0) to 8 kHz (1) on a log scale | layer analyser | a hop plus 0.15 s |
| `dominant` | which of `drums` (max of kick, snare, hats), `bassline`, `lead` stands out most, an index into `DOMINANT_LAYERS` or -1. It switches only when another leads by 0.12 for 0.5 s | the layers above | at least the 0.5 s hold |
| `beat` | the hub's `snapshot.beat`, by reference | hub | none |

`lead`, `percussive`, `brightness` and `dominant` are for slow shaping (color, texture, an accent's style), never for a
primary pulse: they are heuristics. The bass pulse the scorecard replays stays on `snapshot.gateBass`.

**When a private analyser is still right:** when a visualizer needs a raw or fine spectrum, for example a column per
log band whose count follows the window width (cubes) or a waveform. Ask for it with `useAnalyser(settings)` and use it
for that only; band levels, onsets, the bass and the beat come from the hub. Measured reaction delays and the migration
check (a move onto the hub may not get more than 10 ms later) are in `docs/agents/audio-presentation-audit.md`.

### Guard: `RequireAudio.tsx`
Wraps visualizer routes via the layout route `app/routes/requireAudioLayout.tsx`. It starts as `'ok'` if already
capturing; otherwise it renders nothing and calls `engine.resumeSavedSource()` once on mount (a saved input device
reopens silently if mic permission is already granted). If that resumes, it renders the children. If not, it opens the
**required** `AudioSourceDialog` (no ×/Escape/backdrop until capturing) with a "Back to home" button that navigates to
`/`. While the guard is `'denied'`, a small watcher observes capture state; the first time a source is capturing it
latches the guard to `'ok'` and unmounts itself. After that the guard **never subscribes to capture state**, so a source
switch (stop, then start the new source) can't unmount the visualizer or show the required dialog again. The dialog
stays open over the visualizer until the user closes it. It uses a `cancelled` flag in the effect cleanup.

### Source dialog: `components/`
`AudioSourceDialog` (modal shell: backdrop, Escape; can't close until capturing unless `dismissible`, as on the landing
page, where it opens from the "Connect audio" / "Audio settings" button and is never opened automatically) → `SourceChooser` (screen/device,
owns busy/error/device state, calls `onStarted()` after success) or `ActiveSourcePanel` (meter, normalize switch,
`NormalizeSettings` sliders, `SilenceWarning`). Shared Tailwind button classes are in `buttonStyles.ts`.

## 2. Routing: `app/routes.ts`
```ts
index("routes/landingPage.tsx"),
layout("routes/requireAudioLayout.tsx", [          // visualizers need audio
  route('/cubes', "routes/cubesPage.tsx"),
  route('/trio-color-wave', "routes/trioColorWavePage.tsx"),
]),
```
Route modules are thin: `meta()` + a default-exported component that renders the feature page. All logic lives in
`app/features/`. Landing cards are data (`VISUALIZATIONS` in `features/landing/visualizations.ts`). The end-to-end tests
import the same list, which is why it lives in its own module.

SPA mode (`ssr: false`): `index.html` is prerendered at build time, so module-level code and `useState` initializers
must not touch `window`/`document` unguarded. Browser-only work goes in effects or event handlers.

## 3. Scenes: `useThreeScene` (`app/hooks/useThreeScene.ts`)
One hook owns everything every three.js scene needs; a visualizer supplies only its content.
```ts
useThreeScene(containerRef, setup, { antialias? });
// setup({ scene, renderer, size, signal }) => { camera, update?(time, delta), render?(), resize?(size), dispose?() }
```
- **The hook owns:** renderer creation (pixel ratio capped at 2), sizing from the container (not the window), a
  `ResizeObserver`, the `renderer.setAnimationLoop` loop, and teardown in reverse order: stop loop → disconnect observer →
  abort `signal` → `handle.dispose()` → `disposeScene(scene)` → `renderer.dispose()` → `forceContextLoss()` → remove the canvas.
- **The visualizer owns:** its camera (settings differ per scene), its content, per-frame `update`, extra `resize` work,
  and `dispose` for anything `disposeScene` can't reach (orbit controls, audio nodes, mesh classes, render targets).
- `render`, when given, draws each frame instead of the hook's `renderer.render(scene, camera)`, right after `update`.
  It is for post-processing (an `EffectComposer`), which the visualizer then owns, sizes in `resize` and frees in
  `dispose`.
- `setup` runs **once**; the hook reads it through a ref so inline setup functions don't rebuild the scene.
- `signal` is aborted on teardown; async work in setup (e.g. loading a texture or font) checks `signal.aborted` before
  touching the scene.
- `antialias` is constructor-only, hence an option rather than something set in setup.
- Containers need a real size: visualizers use `fixed inset-0`.

Helpers in `app/lib/three/`:
- `disposeScene(scene)`: frees geometries, materials (incl. arrays and their textures), `InstancedMesh` buffers,
  `scene.environment` and texture backgrounds.
- `createOrbitView(camera, domElement, { locked, onViewChanged })` → `{ setLocked, reset, dispose }`. **Position the
  camera before calling it**: that position becomes the reset target. `onViewChanged` only fires when "moved" flips.

## 4. Visualizer anatomy (`app/features/visualizers/<name>/`)
| File | Role |
|---|---|
| `<Name>Page.tsx` | page: `useAudioHub` (and `useAnalyser(settings)` only for a raw spectrum), `useControlValues(defs)`, `cameraLocked`/`viewChanged` state, container div, `<ControlPanel>` |
| `use<Name>Scene.ts` | builds the scene with `useThreeScene`; takes plain values, mirrors them with `useLatestRef`; returns `{ resetView }` |
| `<name>Controls.ts` | control definitions `as const satisfies readonly ControlDefinition[]` + `ControlValues` type |
| `<name>Config.ts` | tuning constants and static tables (optional) |
| pure-maths modules | e.g. `bands.ts`, `spectrum.ts`: no three.js, no React, buffers passed in |
| resource classes | e.g. `CubeGrid`, `TrioColorWaveSheet`: own GPU objects and/or audio nodes, expose `update()` + `dispose()` (the shared `BassPulse` in `features/rhythm/` has the same shape) |

**Audio binding happens inside the render loop**, not in an effect: `update()` compares `analyserRef.current` with the
analyser it last bound (`boundAnalyser`) and rebinds when it changes (re-tap analysers, reallocate buffers). This keeps the
scene alive across source switches with no cross-effect plumbing. If the analyser is momentarily absent, `update` skips
the audio part and keeps rendering.

**Audio features come from the hub.** Band levels, onsets, the bass and the beat are read from `useAudioHub()`'s
snapshot after `hub.update()` (see "Audio hub" in section 1), never derived again in the visualizer. A visualizer that
should react only to what stands out in the music reads `useAudioHubLayers()` instead ("Hub layers" in section 1). Only a raw or fine
spectrum justifies an analyser of the visualizer's own: `useAnalyser(settings)` gives a node only it owns (cubes' columns),
and the engine's tap (`useAnalyser()`) has fixed settings that may not be changed. Nodes a visualizer taps from an
analyser itself (`source.connect(myAnalyser)`) are disconnected on rebind and on dispose (`TrioColorWaveSheet`).

### Shared reactions: `app/features/visualizers/shared/reactions/`
How a visualizer answers the music without following the tracked beat. Pure steps over plain numbers, used by bass-ink and
by the focused cubes, so both answer the same event on the same frame. Retuning `reactionConfig.ts` changes both, on
purpose; `reactionsGolden.test.ts` shows every such change in review.

| Module | Gives |
|---|---|
| `bassSwell.ts` | the bass swell: a sensitive envelope over `BassFrame.gateInput`, weighted by `BassFrame.presence`, exactly 0 with no bass |
| `corePulse.ts` | a pulse on high-band hits and sweeps, gated by loudness |
| `phaseScale.ts` | how big that pulse may get per section phase (`sectionEnergy.ts`), glided |
| `energyEnvelope.ts` | fast and slow loudness and their ratio, from a bass level of the spectrum |
| `setDirector.ts` | builds, drops and song changes: tension, and one of `FORMATION_COUNT` formations per transition |
| `dominantPitch.ts`, `hash01.ts` | the steady pitch class; a deterministic hash for layouts |
| `reactionAnalyser.ts` | the analyser settings the levels above were tuned on |

`rig/` holds the frame around them. `ReactionRig` (`reactionRig.ts`) reads the bass source, the hub's layers, the spectrum,
the tracker and the hub in one fixed order, runs the steps above and returns one reused `ReactionSignals`
(`reactionSignals.ts`): the swell, the kicks, the core pulse, texture, detail, spectrum levels, section and the director's
cue, for both Focused modes. Two hosts step it:
- Bass ink (`useBassInkScene.ts`) draws from it and keeps everything visual. It passes in its `SpectrumField`, which is the
  rig's `SpectrumLevels` plus the texture it draws.
- The DEV-only lab (`visualizers-lab/LabCanvas.tsx`) hands the signals to every concept, so all of them react as bass ink
  does. Only the lab calls `resetSource()`, when its source goes away or is replaced. See `lab-concepts.md`.

A change in the rig changes bass ink and every lab concept together. The golden in the bass-ink folder shows it in review.

The focused cubes compose them in `cubes/cubesFocusedReactions.ts`, whose input type has no beat, bar or tempo field.
`useCubesScene` takes a second analyser (`REACTION_ANALYSER`) and the tracker for it, and reads both only while Focused is
on. The result drives the column levels (`cubesFocused.ts`), the grid's four patterns (`cubesPatterns.ts`, one per
formation; `CubeGrid` blends them by weight) and, from the hub's layers, the glints of the resting cubes (`cubesGlints.ts`).

## 5. Controls: `app/components/ControlPanel/`
- `controls.ts`: a discriminated union `RangeControl | CheckboxControl | ColorControl` (`key`, `label`, `section`, `default`,
  optional `shownWhen` = key of a checkbox), the mapped type `ControlValues<T>` (typed values object), and the pure helpers
  `defaultValues`, `isModified`, `isShown`, `groupBySection`.
- `useControlValues(definitions)` → `{ values, valuesRef, setValue, resetAll }`. `values` drives the panel; `valuesRef`
  is read by the render loop. Updates are immutable.
- `ControlPanel` is presentational: definitions + values + callbacks (`onChange`, `onResetAll`, `cameraLocked`,
  `onCameraLockedChange`, `viewChanged`, `onResetView`). It also hosts the "Audio settings" dialog and the
  `PerformanceStats` and `RhythmStats` overlays. Its CSS module scopes element selectors under `.panel`.

## 6. Rhythm: `app/features/rhythm/`

Detects tempo, beat phase, 3-vs-4 meter and song changes from the engine's analyser, so visualizers can pulse on the
beat, accent beat 1 and re-randomize on a new song. Pure DSP (no ML), about 5 ms of CPU per second of audio.

```
AudioEngine analyser ─▶ AudioWorkletNode (rhythmProcessor.worklet.ts: OnsetExtractor, ~100 frames/s)
                              │ port.postMessage(batch of BATCH_FRAMES packed frames)
                              ▼
 RhythmTracker.onMessage ─▶ RhythmAnalyzer ─▶ TempoTracker → BeatTracker → MeterEstimator
                              │                       BoundaryDetector (silence / novelty / tempo jump)
                              ▼
                       tracker.state (mutated in place)      tracker.subscribe (meter flip, song change only)
```

- **Pure modules** (`fft`, `onsetExtractor`, `tempo`, `beatTracker`, `meter`, `boundary`, `rhythmAnalyzer`,
  `rhythmConfig`): no Web Audio, DOM or React; buffers are passed in; they are driven by feature frames and times in
  seconds, never a wall clock, so they run in Node and in tests. All tuning constants are in `rhythmConfig.ts`.
- **`RhythmTracker`** (`rhythmTracker.ts`) is the only owner of browser resources, framework-free like `AudioEngine`
  (`export const rhythmTracker`). Its constructor touches no browser API (index.html is prerendered); `start(engine)` and
  `dispose()` are called by `RhythmProvider`'s effect. It subscribes to the engine and, whenever `engine.getAnalyser()`
  changes, creates an `AudioWorkletNode` in the analyser's context and taps it with `analyser.connect(node)`. The
  engine's graph is never altered. The worklet module is added once per `AudioContext`, and `RhythmAnalyzer` is
  imported with the first source and kept, so later sources get theirs at once. A generation counter stops a slow load of
  either from attaching a stale node after a quick source switch or StrictMode's double mount. Unbinding
  disconnects the node in try/catch (the old context may be closed) and removes the port listener.
- The worklet is loaded with Vite's `?worker&url` import. `npm run build` emits it into `build/client/assets/`; in dev
  Vite serves it as a module. The worklet global scope has no `window`; `sampleRate` and `currentFrame` are globals there.

### `state` versus the store
| | `tracker.state` | store (`subscribe`, `getBeatsPerBar`, `getSongChangeCount`) |
|---|---|---|
| Changes | many times a second | rarely (meter flips, song change) |
| Read by | render loops, polling overlays | React components via `useBeatsPerBar()` / `useSongChangeCount()` |
| Shape | one preallocated mutable object, same reference forever | stable primitives, `notify()` last |

`bpm` is the held tempo estimate, which looks at seconds of music, so a few added notes do not move it. The beat grid
corrects its own period and phase on each beat, and only `beatPhase` and the counters come from it.

`state` holds `bpm`, `beatPhase` (0..1, or `undefined` until a beat is found), `barPhase` (0..1, or `undefined` while the meter is unsure), `beatsPerBar` (`3 | 4 | undefined` = unsure), `tempoConfidence`,
`meterConfidence`, `bandOnsets` (kick, mid, high), `chroma`, `novelty`, `nextBeatTime` (AudioContext seconds) and three
counters. Never copy these into `useState`.

### Reading phase every frame
Analysis runs about 100 ms behind the audio, so a stored phase would always be late. Call
`tracker.updatePhase()` once per animation frame. Without an argument it reads at render time: the bound context's
`currentTime` minus the user's sync offset (`timingModel.ts`, a slider in the audio source panel, 0 by default), so the
offset moves everything `updatePhase` writes and nothing else. It extrapolates from
the newest declared beat and period, then writes `beatPhase`, `barPhase`, `nextBeatTime`, `beatCount` and
`downbeatCount`. It is O(1) and allocates nothing. While the meter is unsure `barPhase` is `undefined` (check it
before use) and `downbeatCount` does not advance. The tracker also calls it after each message, so the counters advance even if no
visualizer is mounted.

### The counters pattern
`beatCount`, `downbeatCount` and `songChangeCount` only ever increase, across resets too. A render loop keeps the last
value it saw and compares: `if (state.downbeatCount !== seen) { seen = state.downbeatCount; /* it happened */ }`. No
events, listeners or allocation. Initialise `seen` from the current value when the scene is built so a mounting
visualizer does not fire for a past beat. Gate on `state.beatsPerBar !== undefined && state.meterConfidence >=
METER_VISUAL_CONFIDENCE` before treating a downbeat as real.

### Reset semantics
- **Hard reset** (clears everything, increments `songChangeCount`): raw RMS below the floor for more than 1 s, or the
  engine's analyser changes after something was analysed. An `undefined` analyser only stops the analysis; the last state
  stays readable.
- **Soft reset** (keeps 20% of the accumulated evidence, increments `songChangeCount`): the last 6 s of band energy and
  chroma differ strongly from the previous 30 s, or the tempo estimate stays more than 5% away from the reference tempo
  for 3 s (half and double tempo do not count). Cheap when it fires falsely, for example on a chorus.
- **Always**: everything the meter learned has a ~20 s half-life, so an undetected change heals by itself. A rebuilt beat
  grid (tempo jump, octave change) also shrinks the meter's evidence, without counting as a song change.

### Shared bass surface
New visualizers read the bass and the beat from the audio hub (section 1, "Audio hub"); cubes does. Bass-ink and
dancing-character read the hub's `gateBass.pulse` through `BassBump` (`app/features/audio/hub/bassBump.ts`), and
dancing-character also reads `hubLowEnd` there. Bass and beat code a visualizer needs comes from the hub or this
folder, never from another visualizer's folder:

- **`BassPulse`** (`bassPulse.ts`) taps the source analyser through its own low-pass chain and returns a 0..1 bass
  envelope from `update()`, once per frame. It owns Web Audio nodes, so it is not one of the pure modules: create it when
  the analyser binds, and `dispose()` it on rebind and on teardown. Its rates are per frame, so it reacts faster at a
  higher frame rate; `BassBump` (`app/features/audio/hub/bassBump.ts`, with an optional `presence` weight from S5 that the visualizers do not pass yet) is its time-based replacement on the hub, fed by
  the hub's `gateBass.pulse` (BassPulse's feature, tapped in the worklet). Bass-ink does not use `BassPulse` itself.
- **`stepBassGate`** (`bassGate.ts`) turns that envelope plus `tracker.state` into a steady pulse on the beat, once the
  kicks repeat from bar to bar more often than chance would explain. It is pure and allocation-free: keep one `createBassGateState()` per scene
  and call `forgetBassline` when the scene's character or song context is replaced. `dancingCharacterScene.ts` shows the
  pattern. Its tuning lives in `bassGateConfig.ts` rather than `rhythmConfig.ts`, because `rhythmConfig` is in the bundle
  every page loads on first paint and only the visualizers that use the gate should pay for these constants.
- **`BassSource`** (`app/features/audio/hub/bassSource.ts`, hook `useBassSource(readerId)`) is the one seam for bass
  readers (contract C5). It fills a caller-owned `BassFrame` once per frame, with every field read at the same render
  time (one shift helper in `timingModel.ts`, so the display delay and the sync offset apply to all of them). The kick, its
  strength and the bass level come from the BassTracker that the worklet runs, whose 12 slots follow the chroma in each
  packed frame (`FRAME_BASS_OFFSET`, contract C1); presence, low end and the dancer's gate input come from the hub's own
  signals (its bass presence, its sub and kick bands, the gate-input bass). The legacy kick and bassline backing and its
  DEV switch were retired in S10; the layers' own `kick` and `bassline` remain for the layers' other readers.
  See `docs/agents/bass-isolation-research.md` for what each reader reads today.

### The dancer's intensity show
`dancing-character` reacts to how intense the music is, in three layers that each have one job:
`dancingCharacterIntensity.ts` turns section levels, the kick and the bass presence into `{ level, phase, build, dropCount,
dropAge }` (no look in it); `dancingCharacterShow.ts` is the only writer of the one `ShowFrame`
(`dancingCharacterShowFrame.ts`); the club, `dancingCharacterShowRig.ts`, `dancingCharacterDropEffects.ts` and the camera
only read it. At `REST_SHOW_FRAME`, which is also what Intensity 0 gives, the picture is the one recorded in
`dancingCharacterGolden.json`; never regenerate that file to make a change pass.

Photosensitivity rules, all covered by `dancingCharacterFlashSafety.test.ts` and `dancingCharacterStrobe.test.ts`: every
ordinary flash goes through the club's one limiter (3 a second), every other light moves at most
`SHOW_MAX_GAIN_PER_SECOND`, and the opt-in strobe shares one budget of 8 starts a second with the limiter. Reduced motion,
also when it is switched on mid-scene, takes away everything that moves on the next frame. A new light source has to join the
luminance model in the first spec.

The strobe is asked about once: `StrobePrompt.tsx` shows a photosensitivity warning on the first visit to the page, with
"Keep strobe off" focused. `strobePreference.ts` keeps the answer in `localStorage` under `audioVisualizer.strobe` (`'true'`
or `'false'`; absent means never answered, and anything but `'true'` reads as off). Escape, the close button and the
backdrop store off, while leaving the page without an answer asks again next time. The Strobe checkbox and Reset all write
the same key. It is not asked under reduced motion or when storage cannot be written, and it waits while the audio source
dialog of `RequireAudio` is open (`useAudioDialogOpen`). The E2E fixtures (`e2e/promptSeen.ts`) and the dev capture tools
store `'false'` first, so it never covers their pages.

### How a visualizer consumes it
Through the audio hub: `useAudioHub()` in the page, `hub.update()` in `update()`, then `hub.snapshot.beat` and its
counters (`useCubesScene.ts`, the downbeat accent of the full-spectrum grid). Reading the tracker directly (`useRhythm()`, `rhythm.updatePhase()`,
`rhythm.state`) is what the older visualizers do and is still needed for what the hub does not carry (chroma, novelty). Use `useBeatsPerBar()` / `useSongChangeCount()` only for UI that should re-render on those changes. The debug
overlay `components/RhythmStats/RhythmStats.tsx` (checkbox "Show rhythm stats" in the control panel) polls `state` every
100 ms like `PerformanceStats`.

## 7. Build and deploy
- `react-router build` produces `build/client` (static SPA, `index.html` prerendered) and a `build/server` used only during
  the build. `wrangler.jsonc` serves `build/client` with `not_found_handling: "single-page-application"`, so deep links
  load `index.html`.
- Static files in `public/` are served from `/` (e.g. `/title-banner.avif`, `/visualization-images/cubes-640.avif`).
  Never write `/public/...` in a URL.
- `public/_headers` caches `/assets/*` (content-hashed by Vite) for a year as `immutable`; HTML and everything else
  revalidate, so a deploy shows up at once. The `@smoke` test in `e2e/deployment.spec.ts` checks both.
- The landing page `/` loads no three.js and creates no WebGL context, which keeps it fast (Lighthouse gates it at 0.9).
  Its title is drawn ahead of time by `npm run title-banner` (the scene lives in `scripts/title-banner/`) and shipped as
  1x/2x AVIF/WebP/PNG; the card images come from `npm run images`. three.js loads only on the visualizer routes.
- Cloudflare Workers Builds is connected to the GitHub repo. A push to `main` builds and deploys production; a PR branch
  builds and deploys a preview (`wrangler preview`, which needs the empty `previews` block in `wrangler.jsonc`) and
  posts its URL on the PR. GitHub Actions never deploys: it runs the checks in `AGENTS.md` ("CI and deploys") and, after
  each production deploy, the `@smoke` tests against the live site (`smoke.yml`, triggered by Cloudflare's
  "Workers Builds" check run on `main`).

## 7a. Bundles and loading: `scripts/bundles/`
`npm run size` charges every file of `build/client` to one named bundle and checks each bundle, and each page's up-front
download, against its own limit. There is no total limit, so a failure names the part of the app that grew.

- **Ownership by source path** (`bundleMap.ts`). `app` (root, layout, the `/lab` redirect stub, components, hooks
  without three, settings, fullscreen, React and React Router), `landing`, `audio` (audio and rhythm, without the hub and
  the dev modules), `hub` (`features/audio/hub`), `three`, `viz-shared` (`visualizers/meshes`, `visualizers/shared`,
  `visualizers/hub-signals`, `lib/three`, `useThreeScene`), `dev-only`, and for every other folder under
  `features/visualizers/`, automatically, `viz:<name>`, `viz:<name>:enhanced` (its `enhanced/` code) and
  `viz:<name>:assets` (its models and textures), with its route module. A shipped module nobody owns fails the check.
- **Charging by the load graph.** The client build writes `build/client/bundle-graph.json` (`bundleGraphPlugin.ts`) from
  Rolldown's own chunk data. A chunk the root route loads statically is `shell`, one the landing route loads is
  `landing`, whatever its file name; a chunk holding code of two visualizers fails. The rest is charged by its contents:
  a visualizer's code to that visualizer, audio and hub code to `audio`, other app code loaded later (the audio guard,
  the `/lab` redirect, the slow-frame notice; also landing code the landing page loads on demand, and hub code the bundler
  puts in the same chunk) to `app`, and shared visualizer code or `three/addons` to `viz-shared`.
  `three` is the whole chunk that holds three.js, and the bundler puts the settings panel, the stats readouts and the hub
  layers in it, so growth in those shows up there. Pages sum the static import closure
  of their route chunks from the React Router manifest, so moving code into a shared chunk cannot hide it.
- **Limits** (`bundleBudgets.ts`) are gzip bytes for JS and CSS and raw bytes for media, measured plus about 5%. A new
  visualizer gets default limits with no edit; a heavier one needs an `exceptions` entry with a reason.
- **Boundaries.** `app`, `landing` and `audio` may import one another, but not three.js, `viz-shared` or a visualizer
  (and the hub only dynamically). `viz-shared` never imports a visualizer. A visualizer never imports another one, and
  its enhanced look only through a dynamic import. Code two visualizers need moves to `visualizers/shared/`. An import
  through a file that ships no code itself but re-exports (an `index.ts`) or loads others for their side effects counts
  as an import of every shipped module that file leads to, because the bundler does not say which names are used; import
  from the module's own file if that is too much. Type-only and spec imports are not in the build, so they are free.
- **Dev-only code never ships.** `features/audio/dev*.ts`, `features/dev-scope` and `features/visualizers-lab` may be
  imported statically, with every call guarded by `import.meta.env.DEV`, but nothing of them may survive tree-shaking:
  module-level state that the production build keeps (an array spread, a call) fails the check. Mark such an initializer
  `/* @__PURE__ */` or move it into the guarded function, as `devTelemetry.ts` does.
- **Lazy loading.** Routes and enhanced looks are already split. A landing card prefetches its route's JS and CSS on
  hover, focus or touch (`VisualizationCard.tsx`), unless the browser asks to save data; `e2e/lazyLoading.spec.ts`
  checks from the graph that `/` loads no three.js, visualizer or rhythm analysis code and a visualizer loads no other
  one. Split further only what neither the first frame nor the first interaction needs and what saves at least 3 kB gzip
  from a page's up-front download, then lower that page's limit in the same PR. A lazy scene part checks
  `signal.aborted` after each `await`.
- **What the 2026-12-27 audit split and left.** It measured, for every module, what a page stops downloading up front
  if that module becomes lazy. `RhythmAnalyzer` qualified (a 7.5 kB chunk, 7.3 kB off every page): `RhythmTracker` now imports it with
  the first audio source, next to the worklet module it waits for anyway. These stayed static:
  - `AudioSourceDialog` (about 4.6 kB): it is the first interaction on `/` and on a deep link with no saved source, and
    a visitor coming from `/` already has it.
  - Spinning vortex's shaders (9.4 kB), dancing character's model loading (about 16 kB, mostly `GLTFLoader`) and club,
    bass ink's post-processing (6.9 kB), cubes' focused reactions (5.1 kB, on by default) and pin wall's scene (5.1 kB):
    the first frame needs them.
  - `OrbitControls` (4.4 kB) and the control panel (3.2 kB): the first interaction needs them.
  - Everything else is under 3 kB.

## 8. Enhanced graphics preference: `app/features/settings/`
An opt-in richer look for the dancing character (reflective floor, image-based lighting and a more detailed boiler room around the floor), the cubes (bloom,
backdrop and fog, GPU grid waves and shatter, particles, beat motion) and the trio color wave (bloom, denser bars,
backdrop, dust, a backlight that follows the spectrum). It is off by default. The dancer rebuilds its scene on a toggle; the cubes and the trio
swap their look in place (see "Swap in place (cubes)" and "Trio: no rebuild" below).
- **Store:** `enhancedGraphicsStore.ts` keeps one boolean in `localStorage` under `audioVisualizer.enhancedGraphics`
  (`'true'` or `'false'`; anything else, or blocked storage, reads as off). `useEnhancedGraphics()` wraps it in
  `useSyncExternalStore` (server snapshot false), so every component sees the same value. Same-tab writes notify
  directly; other tabs are kept in sync by the `storage` event.
- **Toggle surfaces:** one component, `components/EnhancedGraphicsToggle`, renders its own "Graphics" section (a
  `Switch` with visible On/Off, a description and a `status` live region) and is shown in two places. The landing page
  renders it between the audio line and the cards; the cubes and dancer pages pass it to `ControlPanel` through the
  `header` slot, so it is the first block whenever the panel is open. `useCapabilityHint` runs one lazy, shared capability
  probe (it creates and releases a throwaway WebGL context in a worker, `capabilityProbe.worker.ts`, because making the
  context on the main thread was a 250 to 360 ms long task that cost the landing page's Lighthouse total blocking time
  score; browsers without WebGL 2 in a worker fall back to the main thread after idle) and only adds a "Recommended" badge while the
  preference is off; it never turns the preference on.
- **First-visit prompt:** `landing/EnhancedGraphicsPrompt.tsx` offers the look once, in a `Dialog`, only when the probe
  passes, no preference is stored, the seen flag `audioVisualizer.enhancedGraphicsPromptSeen` is absent, storage can be
  written, and the audio source dialog is not open (`settings/enhancedGraphicsPromptStore.ts`, checked again at the moment
  it would open). The flag is written as soon as it opens, so leaving without an answer does not bring it back; Turn on
  also sets the preference, while Not now, Escape and the backdrop only close it. E2E fixtures seed the
  flag (`e2e/promptSeen.ts`) so the prompt never covers other specs; `e2e/enhanced-graphics-prompt.spec.ts` opts out and
  fakes a capable probe.
- **Lazy look:** `dancing-character/enhanced/dancingCharacterEnhanced.ts` (`createEnhancedLook`) is loaded with a dynamic
  `import()` only when the preference is on, so the Reflector, `HDRLoader` and shaders stay out of the standard bundle. Its
  assets are `?url` imports in `enhancedAssetUrls.ts` (`ferndale_studio_02_2k.hdr` and the
  `concrete_floor_worn_001_*` maps); the build hashes them under `/assets/`, and only that chunk references them. In
  standard mode none of them is requested (`e2e/enhanced-graphics.spec.ts` checks this).
- **Rebuild on toggle:** antialiasing is fixed when the renderer is created, so `useDancingCharacterScene` passes
  `{ antialias: enhanced }` to `useThreeScene`. Flipping the preference is the only thing that rebuilds the scene: the old
  scene is torn down (aborting `signal`, which abandons an enhanced load still in flight) and a new one is built with a
  fresh context.
- **Status flow:** the scene calls `onEnhancedStatus(undefined | 'loading' | 'ready' | 'error')` a few times per toggle,
  never per frame, and the page keeps it in state for the toggle's `aria-live` line ("Loading enhanced assets", "Enhanced
  graphics on", "Could not load enhanced assets, using standard"). On `error` the standard look keeps rendering and the
  stored preference stays as the visitor set it.
- **Slow-frame notice:** in enhanced mode only, a `FrameRateMonitor` (`frameRateMonitor.ts`, thresholds in
  `SLOW_FRAME_OPTIONS`) samples frame times after a warm-up that restarts on each look phase. When a window runs slow the
  scene calls `onSlowFrames` and the page shows `SlowFrameNotice`, inside the fullscreen wrapper so it also shows in
  fullscreen. Dismissing it is remembered for the page visit, however often the scene is rebuilt.
- **Bass ink switches in place instead:** it needs no antialias (points and post-processing only), so
  `useBassInkScene` does not pass `{ antialias }` and the toggle never rebuilds the renderer. `BassInkPage` passes
  `useEnhancedGraphics()` to the hook, which reads it through a ref. The first frame that wants it imports
  `bass-ink/enhanced/bassInkEnhanced.ts` (checking `signal.aborted` when it resolves) and builds it once: shader variants
  swapped into the existing point materials with a `BASS_INK_ENHANCED` define, and fixed-strength grade, vignette and
  second-bloom passes handed to `BassInkPost.setExtraPasses`. Later flips only call `setEnabled`, and three.js keeps
  both shader programs cached. A software renderer never loads it. Every enhanced value is a constant
  (`enhanced/bassInkEnhancedConfig.ts`), so it adds no flash; a frame-time step-down only lowers the second bloom's
  resolution. Contracts: `docs/plans/bass-ink-enhanced-graphics/contracts.md`.
- **Pin wall swaps in place too:** `usePinWallScene` keeps the scene and loads `pin-wall/enhanced/pinWallEnhanced.ts`
  through `loadPinWallEnhanced(signal)` (never rejects), with the same status, timeout and slow-frame flow as the
  Spinning Vortex. The look patches a per-instance tip glow into its own pin material (`PinWall.setMaterialOverride`),
  gives only that material the room reflection (as `scene.environment` it would gray the matte backing plates), adds
  bloom and, on the full tier only, the key light's shadows, and feeds kick ripples into the springs through
  `addTargets`. The basic wall itself reads the hub's band energies directly (`pinWallZones.ts`: bass at the center,
  mids mid-wedge, highs at the rim), since HubSignals has no mid or high band. Contracts: `docs/plans/pin-wall/contracts.md`.
- **The pin wall has one conductor:** `pinWallDrive.ts` turns the wall's own analyser node (absolute levels) and the
  rhythm state into one frame: an intensity from the shared section energy tracker, the pace bass ink's hyperspeed and
  Spinning Vortex share (`shared/auroraDrift.ts`), and the big moments (a drop or a peak entry, then smaller repeats).
  Pin travel, heat color, key light, camera, sculptures, shockwave and the enhanced look all read that frame; do not give
  any of them its own follower. Bass and snare hits come from one place too,
  `pinWallHits.ts`: everything that answers a hit reads it, so it lands on the same frame, and a hit's light goes through
  its flash cap. Light anything by `PinWall.shade`, never by `shown`, or every hit flashes the screen. The camera moves by itself only (`pinWallCamera.ts`), at a distance solved per pose so the
  wall's edge never shows. Contracts: `docs/plans/pin-wall-energy/contracts.md`.
- **Opting in another visualizer:** read `useEnhancedGraphics()` in its scene hook and pass `{ antialias: enhanced }`;
  load its own look with a dynamic `import()` inside `setup` (check `signal.aborted` after every await), report progress
  through a status callback, and render `<EnhancedGraphicsToggle status={...} />` in the `header` slot. Keep its assets as
  `?url` imports in that chunk so standard mode never fetches them, and add its asset names to the request check in
  `e2e/enhanced-graphics.spec.ts`. The landing toggle's description (`EnhancedGraphicsToggle/strings.ts`) names every
  visualizer that uses the preference, so reword it when another one joins; a panel can pass its own `description`.
- **Swap in place (cubes):** the cubes need no constructor-only renderer setting, so `useCubesScene` does not rebuild on a
  toggle. It keeps the current `CubesEnhancedLook` (`cubes/enhanced/`) in a ref and its `SceneHandle.render` delegates to
  it, so the same canvas, context and camera pose carry over. `loadCubesEnhanced(signal)` is the only importer of the lazy
  chunk and resolves `{ ok: false }` instead of rejecting. The look saves every scene, renderer and light property it
  changes and puts them back on `dispose()`, holds its objects (and the grid's mesh) in one scene-root group that its beat
  motion moves instead of the camera, and gives the grid its own material through `CubeGrid.setMaterialOverride`; the
  hook re-calls `attach(grid)` whenever a resize rebuilds the grid. The per-frame inputs are a preallocated `CubesFxFrame`
  turned into uniforms by the pure `CubesFxState`, which zeroes beat and bar terms while the tracker is unlocked (with
  Focused on it gets `kickAge` instead: the wave starts with each detected kick and nothing follows the beat or bar) and
  damps motion and flashes under `prefers-reduced-motion`. The cubes panel passes its own `description` to the toggle and
  shows its Enhanced controls (`cubesEnhancedControls`) only while the preference is on. Contracts:
  `docs/plans/cubes-enhanced-graphics/contracts.md`; e2e: `e2e/cubes-enhanced.spec.ts`.
- **Trio: no rebuild.** `useTrioColorWaveScene` never passes the preference to `useThreeScene`, so its effect runs once
  however often the switch is flipped and the camera pose, sheets and analyser taps stay. Instead:
  - The subscription (`subscribeEnhancedGraphics`) lives inside `setup` and drives a small state machine
    (`standard`, `loading`, `enhanced`, `fading-out`). The handle's `render` is always set and branches: a live look draws
    through `look.render(dt)`, otherwise `renderer.render(scene, camera)`.
  - The look (`trio-color-wave/enhanced/trioEnhancedLook.ts`, `createTrioEnhancedLook`) is a lazy `import()`. Turning the
    switch off while it loads sets a cancel flag, so the resolved module is never used. Turning it on mixes the look in
    over 0.25 s by frame delta; turning it off mixes it out, then disposes it, and turning it back on mid-fade reuses
    the same look. An import or create failure warns once and reports `'error'`; the next off-to-on toggle retries. A
    `webglcontextlost` on the canvas disposes the look and stays standard. Teardown unsubscribes, cancels, disposes and
    removes the listener.
  - Software gate: the look is used only when `resolveTrioLookMode(preference, software)` says so, with
    `software = isSoftwareRenderer(renderer) && !isHardwareForced()` (`trioLookMode.ts`). Only e2e sets
    `window.__audioVisualizerE2EForceHardware = true` (CI draws with SwiftShader, which would otherwise always be standard).
  - The page passes `trioAllControls` to `ControlPanel` (so the Look section with Glow, Beat accent, Depth haze and Dust
    appears) only while the status is `'ready'`, and keeps the values of both tables meanwhile.
    The trio panel passes its own description (`trioEnhancedStrings.ts`). `e2e/trio-enhanced-graphics.spec.ts` covers the
    trio.
