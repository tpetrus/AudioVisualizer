# Dev hub waveform scope
> wf-plan plan `dev-hub-scope` revision 1 | status **final** | lane full | risk R1 | base 14c0c34d83ca | updated 2026-12-10T21:43:45.828Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Request

> assuming that the current changes to the analyzer and audio hub get done according to the plan (my other running claude session), I want to build out the dev debugging tools to be more helpful. right now it's one small window with a few wave visuals. I want to expand it to support wave forms for all values available in the audio hub for visualizations. i dont need raw number output, just wave forms. This will help me decide what data points I want to use for visualizations.  Please also allow me to customize what I see, so all the wave forms arent overlapping. This will still only display in dev as it does today

## Problem

The only dev debugging view (DevTelemetryOverlay) is a small fixed window with a text readout and one sparkline of a single visualizer probe, refreshed every 250 ms. It cannot show the audio hub's signals (bands, onsets, beat and bar phase, gate bass, bass presence, tracker bass, the opt-in layers and the bass frame) over time, so the developer cannot compare candidate signals by eye when deciding what a visualization should react to.

**Users:** The developer building and tuning visualizers in npm run dev

**Evidence:**
- app/components/DevTelemetryOverlay.tsx draws one 200x40 sparkline of probe in/out plus a pre text block (brief, Relevant code)
- AudioHubSnapshot, HubLayers and BassFrame expose many per-frame signals but the hub keeps no readable history (brief, Relevant code)
- The request: expand to waveforms for all hub values, customizable so traces do not overlap

## Goals

- Plot every hub value a visualization can read (snapshot, layers, bass frame) as a scrolling waveform, sampled every animation frame
- Let the developer choose which signals show, each in its own lane, with optional two-signal overlay lanes for comparison
- Remember the chosen layout and presets across reloads
- Stay dev-only: nothing new ships in the production bundle
- Make adding a new hub field (from the in-flight analyzer and hub plan) a one-entry change in a signal catalog

## Non-goals

- Numeric readouts, tables or CSV export (debug:viz telemetry already records CSV)
- Changing hub, analyzer or tracker behavior or the AudioHubSnapshot shape
- Showing the scope in production or behind a production flag
- Driving visualizers or editing their controls from the scope
- Spectrum or FFT views of raw audio

## Success metrics

- Every catalog signal can be shown; a unit test fails when an AudioHubSnapshot, HubLayers or BassFrame field has no catalog entry or explicit exclusion
- Production build contains no scope code (string check on build/client)
- Scope adds no per-frame allocation and keeps the visualizer frame rate within a few percent with 12 lanes shown

## Constraints

- Named exports only; per-frame values via refs, never useState; no per-frame allocation (AGENTS.md)
- Mounted only under import.meta.env.DEV lazily in app/root.tsx, as today
- 95% coverage over app/** applies to the scope code
- Inline styles for dev UI, matching DevTelemetryOverlay
- Built against the hub API as it stands after the other session's plan lands; the catalog absorbs field additions

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | npm run dev with an audio source chosen and any visualizer open | the developer opens the scope | a resizable, collapsible overlay lists every catalog signal grouped by source (bands, onsets, beat, section, gate bass, bass presence, tracker bass, layers, bass frame) |
| AC2 | the scope is open | the developer checks several signals | each checked signal draws in its own stacked lane as a scrolling waveform updated every animation frame, with lane label but no numeric readout |
| AC3 | two signals are checked | the developer pins one onto the other's lane | both draw in one lane in distinct colors on a shared scale, and can be split back into separate lanes |
| AC4 | event-type signals (onsets, beat and downbeat counters, kick count, section change) | they occur | they draw as ticks or impulses at the moment of the event rather than as a rising counter |
| AC5 | the scope is open | the developer moves the time-window slider between about 1 and 15 s | every lane rescales to that history, defaulting to 4 s, with beat and bar markers drawn across all lanes |
| AC6 | a layout with chosen lanes, order, panel size and window | the page reloads, or the developer saves and later loads a named preset | the same layout is restored from localStorage; corrupt or unknown entries are ignored without errors |
| AC7 | the production build | npm run build completes | build/client contains no scope code or catalog strings and the e2e suite shows no scope |
| AC8 | the scope shows layer or bass-frame lanes | those lanes are unchecked or the scope closes or the visualizer unmounts | any opt-in reader the scope acquired is released and no WebGL, audio node or timer leaks (StrictMode double mount clean) |
| AC9 | a visualizer that registers telemetry probes | the scope is open | its probe values appear as catalog signals in a Visualizer probes group and the old DevTelemetryOverlay text window no longer renders |
| AC10 | the landing page with an audio source chosen and no visualizer | the developer clicks the dev scope toggle | the scope opens and hub lanes scroll; probe lanes show as unavailable |
| AC11 | lanes from groups on different clocks (render-time hub values, unshifted gateBass.pulse, recorder-row probes) | they are shown together | each such lane carries a visible clock badge (render, raw, or probe) so timing comparisons across clocks are not misread |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | Where does the expanded view live? | A resizable, collapsible dev-only overlay over the visualizer, like today but larger | user | See the scene and its candidate signals at the same time |
| D2 | How is the view customized so traces do not overlap? | A grouped checklist of every hub signal; each checked signal gets its own stacked lane, with the option to pin two signals into one lane for comparison | user | Scales to many signals while keeping comparisons possible |
| D3 | Is the setup remembered? | Yes: selection, lane order and panel size persist in localStorage, plus named presets | user | Avoid re-picking signals each reload |
| D4 | How much history per lane? | Adjustable window, about 4 s default (slider about 1 to 15 s), with beat and bar markers on every lane | user | Judge timing against the music |
| D5 | Raw numbers? | No numeric readouts beyond what a lane label needs; waveforms only | user | Stated in the request |
| D6 | Framing confirmed? | Yes, the goals, non-goals and AC1 to AC8 as written | user | Full-lane checkpoint |
| D7 | Fate of the existing DevTelemetryOverlay | Absorb it: visualizer telemetry probes (in, out, gain and the recorder columns) become catalog signals and the old text window is removed | user | One dev surface, waveforms only |
| D8 | Where is the scope available? | On any page once the hub runs, opened by a small dev toggle; it samples the hub in its own animation-frame loop rather than depending on a visualizer loop | user | Signals can be watched on the landing page too; decoupled from visualizer loops |
| D9 | Which in-flight plan defines the hub fields? | bass-isolation-r3 (docs/plans/bass-isolation-r3); expect tracker bass fields such as bass note onset, pitch and confidence. The catalog completeness test flags any new field | user | Other session is executing that plan |
| D10 | How does the scope get history when the hub ring is private? | The scope keeps its own preallocated per-signal ring buffers sized for 15 s at display rate and samples the hub snapshot each animation frame | repo-fact | audioHub.ts ring is private and holds 256 frames (brief) |
| D11 | How does the scope read the hub and opt-in readers without disturbing visualizers? | Passive first. Each tick reads audioHub.snapshot; it calls audioHub.update() with no argument (never rAF time) only when snapshot.time has not advanced since its previous tick, so on a visualizer page the visualizer stays the only driver and on the landing page the scope is. It never acquires a reader someone else holds; it reads that reader's current values. It acquires and steps a reader only while it has no other holder | planner assumption (confirm) | layerReader.acquire() restarts the reader and hub update() is idempotent only for identical times (critic F1, F5) |
| D12 | Where do probe lane values come from? | The latest recorder row via getTelemetryView(), never the probe read callbacks; a row older than 250 ms shows the lane as unavailable. Base columns bassRaw, bassPost and onsetKick, onsetMid, onsetHigh and the layers probe are excluded as duplicates of hub and layer lanes | planner assumption (confirm) | Probe callbacks are stateful (layers probe clears updatedSinceProbe) and debug:viz relies on them (critic F2) |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | One lazy DEV-only DevScope component with a data-driven signal catalog, a Float32Array ring per signal sampled in its own rAF loop, a single canvas per lane, and localStorage persistence; it replaces DevTelemetryOverlay. | 5 | 3 | 4 | 3 | 5 | yes | 4 |
| O2 | robust | A fully DEV-isolated scope under app/dev/scope with a typed signal catalog (derived-from-type completeness test), zero-allocation SoA ring buffers sampled by its own rAF loop, ref-counted opt-in reader leases, and a versioned, validated localStorage store. | 4 | 4 | 2 | 3 | 5 | yes | 3.55 |
| O3 | experience | A dev-only Scope overlay with a grouped signal checklist, stacked canvas lanes (single or paired), event ticks, beat/bar markers, a time slider, explicit empty/unavailable states, and persisted layouts and presets. | 4 | 3 | 2 | 5 | 5 | yes | 3.6 |
| **O4** (chosen) | hybrid | O1's small single-folder scope, plus O2's leaf-path completeness test, ref-counted reader leases and versioned validated store, plus O3's explicit empty and unavailable states, button reordering and starter set. No drag reorder, no pause. | 5 | 4 | 3 | 4 | 5 | yes | 4.2 |

## Decision

**O4**: O1's small single-folder scope, plus O2's leaf-path completeness test, ref-counted reader leases and versioned validated store, plus O3's explicit empty and unavailable states, button reordering and starter set. No drag reorder, no pause.

O4 keeps O1's small, single-folder shape that fits the repo, adds only the robust parts that protect the stated goals (the completeness test for the in-flight bass-isolation-r3 fields, leak-safe leases for AC8, a validated store for AC6), and takes O3's state handling without its drag and pause extras, which the user did not choose. It scores highest.

**Approach:**
- Sources: O1 for structure and file count, O2 for the completeness test, leases and storage validation, O3 for states and lane controls
- app/features/dev-scope/signalCatalog.ts: SignalDef entries for every AudioHubSnapshot, HubLayers and BassFrame leaf, with kinds level, event, counter (drawn as impulses on change), phase and index, a fixed range, and an EXCLUDED map with reasons (time, lastTime and similar). Probe signals are added at runtime
- signalCatalog.test.ts flattens fully populated fake snapshot, layers and bass frame objects and fails on any leaf path that is neither cataloged nor excluded, so new bass-isolation-r3 fields fail loudly
- scopeSampler.ts: framework-free class with one Float64 time ring and one Float32Array ring per enabled signal (15 s at up to 144 Hz), allocated when a signal is enabled, never per frame. It is driven by the scope's own requestAnimationFrame loop, calls audioHub.update() (idempotent per time), and reads the opt-in readers only while leased. It pauses while document.hidden
- Reader leases: the sampler acquires the layers reader and bass source through their existing acquire() only while a lane from that group is enabled, and calls the returned release on uncheck, close and unmount
- DevScope.tsx plus LaneCanvas.tsx: a dev toggle button on every page, and a resizable and collapsible panel with a grouped checklist (Show all and Clear per group, plus a Starter set button). Lanes are stacked canvases drawn imperatively from refs, with Move up, Move down, Pin onto and Split. Beat and bar markers are drawn on every lane, a 1 to 15 s slider defaults to 4 s, and there are no-audio, nothing-checked and unavailable-probe states. Inline styles
- scopeStore.ts: versioned key av.dev.scope.v1 holding the current layout and named presets, with a hand-written validator that drops unknown ids and clamps values, and try/catch on every storage call
- app/root.tsx lazily mounts DevScope under import.meta.env.DEV in place of DevTelemetryOverlay. Probes come in through subscribeTelemetryProbes, and the old overlay and its spec are deleted. An e2e spec asserts that the production build has no scope marker

## Design

A dev-only scope under app/features/dev-scope replaces DevTelemetryOverlay. A signal catalog declares every hub, layer, bass-frame and probe value with a kind and range. A framework-free ScopeSampler, driven by the scope's own requestAnimationFrame loop, writes enabled signals into preallocated typed-array rings and leases the opt-in readers only while their lanes are shown. DevScope renders a toggle and a resizable panel with a grouped checklist and stacked lane canvases drawn imperatively from refs. Layout and presets persist through a versioned, validated localStorage store. root.tsx mounts it lazily under import.meta.env.DEV, so production never loads it.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| signalCatalog | SignalDef list and EXCLUDED map; probe signals added at runtime | app/features/dev-scope/signalCatalog.ts |
| ScopeSampler | rAF sampling, time and value rings, counter-to-impulse conversion, reader leases, pause while hidden | app/features/dev-scope/scopeSampler.ts |
| scopeStore | Load, validate, save layout and named presets | app/features/dev-scope/scopeStore.ts |
| DevScope | Toggle, panel, checklist, lane list, slider, presets UI, empty and unavailable states | app/features/dev-scope/DevScope.tsx |
| LaneCanvas | Draws one lane (one or two signals) with beat and bar markers from the rings; levels as lines, events as ticks, phase as sawtooth, index as steps | app/features/dev-scope/LaneCanvas.tsx |

### Contracts (freeze before dependent work)

- **C1 SignalDef catalog** (module interface): SignalDef { id: string (dot path, e.g. hub.bands.kick, layers.bassline, bass.gateInput, probe.<viz>.<name>); group; label; kind: level|event|counter|phase|index; range: [min,max]; source: hub|layers|bass|probe; read(ctx): number }. EXCLUDED: Record<path, reason>. Every leaf of AudioHubSnapshot, HubLayers and BassFrame is in one of the two.
- **C2 ScopeSampler** (class API): new ScopeSampler(deps: {hub, layers, bass, telemetry}); setEnabled(ids: readonly string[]); tick(); view(id): {data: Float32Array, times: Float64Array, head, length}; beatMarks(): same shape; dispose(). tick() takes no time: it reads hub.snapshot and calls hub.update() with no argument only when snapshot.time did not advance since the last tick. Layers and bass are read passively while another holder exists (C4) and acquired and stepped by the scope only while unheld. Probe values come from getTelemetryView() latest row with a 250 ms staleness limit. Rings hold 15 s at 240 Hz and clamp; allocation only in setEnabled; tick allocates nothing.
- **C3 ScopeLayout v1 storage** (localStorage schema): Key av.dev.scope.v1: { v: 1, current: Layout, presets: Record<name, Layout> }, Layout = { lanes: { ids: string[] (1 or 2) }[], windowSec: 1..15, size: {w,h}, collapsed: boolean, open: boolean }. Type frozen in S1. Ids that fail the id format check are dropped; well-formed but unresolved ids (probes not registered yet, renamed fields) are kept and render as dimmed unavailable lanes. Values clamped; storage errors fall back to defaults.
- **C4 Reader holder count** (module interface): Read-only getter holders: number on the layer reader and the bass source, returning the current acquire count. No behavior change; used only by the scope to decide passive versus owning reads.

### Data

Rings: per enabled signal 15 s x 144 Hz floats (about 8.6 KB each) plus one shared time ring. Nothing leaves the browser.

### UX

Toggle button pinned to a corner on every page. Panel: left grouped checklist (Show all, Clear per group, Starter set), right stacked lanes with label, color legend for paired lanes, Move up, Move down, Pin onto, Split, Remove. Slider 1 to 15 s, default 4 s. States: no audio source, nothing checked, probe unavailable (dimmed). gateBass.pulse labelled as not sync-shifted. No numeric readouts.

### Accessibility

Dev-only, but controls are real buttons, checkboxes and a range input with labels so the e2e axe check stays clean in dev runs.

### Security and privacy

No new data leaves the browser; only layout ids stored in localStorage under a dev key.

### Observability

The scope itself is the observability tool; frame cost can be checked with the existing PerformanceStats.

### Rollout and rollback

Dev-only by construction (lazy import behind import.meta.env.DEV). Ship as a refactor PR; revert by restoring DevTelemetryOverlay in root.tsx.

## Test strategy

- **Unit:** Completeness test derives leaf paths from a real AudioHub snapshot at rest and real reader initial values (not hand-filled fakes), and must be re-run after bass-isolation-r3 merges. ScopeSampler: passive versus driving update, no lease while holders above zero, lease release balance, probe staleness, ring wrap and clamp at 240 Hz and after a stall, counter to impulse. scopeStore: malformed ids dropped, unresolved ids kept, clamping, corrupt JSON, throwing storage.
- **Integration:** jsdom DevScope spec with the recording canvas stub from DevTelemetryOverlay.test.tsx: toggle opens panel, checking signals adds lanes, pin and split, slider changes window, layout restored after remount, presets save and load, StrictMode double mount leaves zero leases and no rAF handles.
- **End-to-end:** Production-build spec asserts no scope toggle renders and no build/client asset contains any of several markers (av.dev.scope, hub.bands.kick, DevScope); it runs with the e2e suite on every PR, so every slice is gated.
- **Manual:** npm run dev: open the scope on / and on cubes and trio-color-wave with a real source, check lanes, pin two, change the window, reload, compare a debug:viz recording with the scope open and closed using npm run debug:repeat to confirm no change in reactions.
- **Non-functional:** Median scope tick plus draw under 2 ms at 12 lanes over 30 s (dev counter); debug:repeat comparison scope open versus closed shows no reaction change; 95% coverage kept.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | The scope's hub reads could perturb visualizer reactions | low | medium | D11 passive-first rule; required debug:repeat comparison of a debug:viz recording with the scope open versus closed before S4 merges |
| K2 | Owning a reader on the landing page then a visualizer mounting causes one restart, as any new mount does | medium | low | Scope releases its own lease as soon as holders exceeds its own lease, and the restart on mount is existing behavior |
| K3 | bass-isolation-r3 renames or adds fields after this lands, breaking catalog ids and saved presets | medium | low | Completeness test fails on new fields; validator drops unknown ids silently; ids follow field paths |
| K4 | Many lane canvases cost frame time and skew what the developer sees | low | medium | Gate: median scope tick plus draw under 2 ms at 12 lanes over 30 s, measured with a dev-only performance.now counter in S2; implementer falls back to one shared canvas if over |
| K5 | Removing DevTelemetryOverlay breaks the debug:viz harness if it reads the overlay DOM | low | medium | Check scripts for overlay selectors before deleting; devTelemetry recorder and tickTelemetry stay untouched |
| K6 | Adding the C4 getter touches hub files the bass-isolation-r3 session is editing, risking merge conflicts | medium | low | Start S3 after that work merges; the change is two getters |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Catalog, sampler and basic scope for hub snapshot signals: Contract-defining slice: SignalDef catalog with completeness test for AudioHubSnapshot, ScopeSampler with rings and the passive-first update rule, frozen Layout type, DevScope toggle and panel with grouped checklist and stacked level lanes, mounted DEV-only next to the old overlay, eslint UI guard exemption extended to app/features/dev-scope, plus the multi-marker production-absence e2e check |  | AC1, AC2, AC7 | C1, C2, C3 | R1 | M | app/features/dev-scope/signalCatalog.ts, app/features/dev-scope/signalCatalog.test.ts, app/features/dev-scope/scopeSampler.ts, app/features/dev-scope/scopeSampler.test.ts, app/features/dev-scope/scopeLayout.ts, app/features/dev-scope/DevScope.tsx, app/features/dev-scope/DevScope.test.tsx, app/features/dev-scope/LaneCanvas.tsx, app/root.tsx, app/root.test.tsx, eslint.config.js, e2e/dev-scope.spec.ts |
| S2 | Event ticks, beat and bar markers, window slider, paired lanes: Draw counters and onsets as impulses, phase as sawtooth, beat and bar markers on every lane, clock badges per group, the 1 to 15 s slider, pin and split of two signals into one lane, and the dev frame-cost counter for the 2 ms gate | S1 | AC3, AC4, AC5, AC11 | C2 | R1 | M | app/features/dev-scope/LaneCanvas.tsx, app/features/dev-scope/LaneCanvas.test.tsx, app/features/dev-scope/DevScope.tsx, app/features/dev-scope/scopeSampler.ts |
| S3 | Layers and bass frame signals with reader leases: After bass-isolation-r3 merges: add the holders getter to the layer reader and bass source, catalog HubLayers and BassFrame, extend the completeness test, read held readers passively and own unheld ones only while their lanes are enabled | S1 | AC1, AC8 | C1, C2, C4 | R1 | M | app/features/audio/hub/layers/layerReader.ts, app/features/audio/hub/bassSource.ts, app/features/dev-scope/signalCatalog.ts, app/features/dev-scope/signalCatalog.test.ts, app/features/dev-scope/scopeSampler.ts, app/features/dev-scope/scopeSampler.test.ts |
| S4 | Absorb visualizer probes and remove the old overlay: Add probe signals from the latest getTelemetryView() row as the Visualizer probes group with staleness and unavailable state, exclude duplicate base columns and the layers probe, run the required debug:repeat scope open versus closed check, then delete DevTelemetryOverlay, its spec, its root.tsx mount and its eslint exemption, and update the root.test.tsx mock | S1 | AC9, AC10 | C1 | R1 | S | app/features/dev-scope/signalCatalog.ts, app/features/dev-scope/scopeSampler.ts, app/features/dev-scope/DevScope.tsx, app/components/DevTelemetryOverlay.tsx, app/components/DevTelemetryOverlay.test.tsx, app/root.tsx, app/root.test.tsx, eslint.config.js |
| S5 | Persisted layout and named presets: Versioned store for current layout, panel size and window, keeping unresolved ids as unavailable lanes, plus save, load, rename, delete of named presets and Reset layout; test save with a probe lane, reload on the landing page, then on the visualizer, and the lane is restored | S2, S4 | AC6 | C3 | R1 | S | app/features/dev-scope/scopeStore.ts, app/features/dev-scope/scopeStore.test.ts, app/features/dev-scope/DevScope.tsx |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | Which exact field names does bass-isolation-r3 add to the hub when it lands (bass note onset, pitch, confidence)? | implementer, after the other session merges | no |

## Critic pre-mortem

Passes: 1. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | high | S3/AC8/K2: the scope leases the layers reader as if acquire() were passive, but layerReader.acquire() calls this.restart() on every acquire (layerReader.ts:190). Checking a layer lane while a visualizer is running therefore resets the visualizer's own layer state, so the scope disturbs what it measures. Also, the reader only produces values when something calls its update(); the plan never says who steps the reader once the scope holds a lease. With no step, layer lanes freeze or read zero. With a second step, the reader is stepped twice per frame with a different dt. K2 only covers the tracker binding, and 'acquire without a tracker' gives a reader that cannot bind on the landing page, where no visualizer holds one. | Fixed: D11 and C4. The scope never acquires a held reader; it reads its values passively and only owns and steps an unheld one. Tests for no lease while held; K2 updated. |
| F2 | high | AC9/S4/C2: the source of probe values is unspecified. subscribeTelemetryProbes only reports that the probe set changed. Values come from the recorder, written by tickTelemetry from the visualizer's rAF loop at 120 rows/s (devTelemetry.ts:113-139). Probe read callbacks are stateful. The layers probe clears an updatedSinceProbe flag (layerReader.ts:195-200). Reading probes from the scope would steal or zero data that debug:viz recording needs, and recorder rows are on a different clock from the scope's per-frame samples. The base columns (bassRaw, bassPost, gain, onsetKick/Mid/High) also duplicate hub lanes, and the 'layers' probe duplicates the layer lanes. | Fixed: D12 and C2. Probe lanes read the latest getTelemetryView() row with a 250 ms staleness limit; callbacks are never called; duplicate base columns and the layers probe excluded. |
| F3 | high | AC6/C3/S5: the validator 'drops unknown ids and clamps', but probe ids (probe.<viz>.<name>) exist only after a visualizer registers its probes, and the catalog is static at load. On reload, every saved probe lane is dropped as unknown. The next save then writes the loss back to storage and to presets, so probe lanes are never restored. The same silent drop erases any lane renamed by bass-isolation-r3 (K3). No visible signal tells the developer a lane was dropped. | Fixed: C3 keeps well-formed unresolved ids as dimmed unavailable lanes and drops only malformed ids; S5 has the reload round-trip test. |
| F4 | high | S4 and K5: the plan's check for removing DevTelemetryOverlay covers scripts only. eslint.config.js:85 exempts app/components/DevTelemetryOverlay.tsx from the UI guard that bans raw <button>, <select> and <input type=range> and color literals (eslint.config.js:42-66). The plan's own accessibility note says the scope will use real buttons and a range input, so every new dev-scope file fails npm run lint unless the exemption moves to the new folder. app/root.test.tsx:71-84 mocks the overlay import and would break on deletion. Neither file is in any slice's draft_paths. | Fixed: eslint.config.js and app/root.test.tsx added to S1 and S4; S1 extends the UI guard exemption, S4 removes the overlay entry and updates the mock. |
| F5 | medium | K1/C2: the time basis for audioHub.update() is ambiguous. O1 passes the rAF timestamp, but C2's tick(nowMs) does not say whether the scope passes it or calls update() with no argument. hub update() is idempotent only for an identical time value (audioHub.ts:173). If the scope passes performance.now(), it runs on a different clock from tracker.renderTimeNow() and perturbs envelopes and onset reveal. The K1 mitigation relies on rAF callback ordering ('a later rAF callback'), which is not guaranteed because visualizer loops re-register each frame. The 'only call update when no visualizer updated this frame' guard is also redundant with the idempotency check. | Fixed: C2 tick takes no time and calls update() with no argument only when snapshot.time did not advance; debug:repeat open versus closed is required before S4 merges. |
| F6 | medium | AC7/S1/success metric: the production check greps for one marker, av.dev.scope, but the real leak risk (brief constraints) is code the shipped bundle imports statically. If the scope later imports devTelemetry or bassSource, shipped modules are not new strings. The marker proves only that the lazy chunk was dropped. AC7 also says 'no catalog strings', but the check names one key. Placing the e2e spec in S1, before the catalog, probes and leases exist, means it is never rerun against the later slices' imports as a gate. | Fixed: the e2e spec checks several markers and runs with the e2e suite on every PR, so each slice is gated; a separate script is not needed. |
| F7 | medium | Slice and AC mapping: S1 claims AC10 but probe unavailable states arrive in S4 (S4 also claims AC10). AC1 (a grouped list of every signal, including layers and bass) is mapped only to S3, and AC9's removal of the old window rides on S4 after S1 mounts both overlays side by side. C3 (storage) is frozen in S5, after the S2 pin and lane model it must serialize, so the layout type is likely to change in S5. S5 depends on S2 but not S4, so a probe or index signal added in S4 can be persisted before ids are resolved (F3). | Fixed: Layout type frozen in S1 (C3), AC1 across S1 and S3, AC10 only in S4, S5 depends on S4. |
| F8 | medium | Success metric and non_functional: 'no per-frame allocation' and 'frame rate within a few percent with 12 lanes' are not observable as written. The unit plan spies on typed-array constructors, which does not catch the closures, array iteration or canvas path objects that dominate a draw loop. 'A few percent' of PerformanceStats frame time has no baseline or method, and per-lane canvases at 12+ lanes are called out as a risk (K4) with no pass or fail threshold or an owner for the fallback. The rings are sized for 144 Hz regardless of the display's rate, with no behavior stated for 240 Hz or a stalled tab, so a 15 s window can silently truncate. | Fixed: 2 ms median tick plus draw gate at 12 lanes over 30 s in S2 (K4); rings sized for 240 Hz with clamping and a stall test. |
| F9 | low | D9/Q1/K3: ids are 'dot paths of field names' for fields that the other session is still renaming or adding (bassNoteOnset, bassPitchHz and bassConfidence are not yet in code). The completeness test over fully populated fakes depends on app/test/fakeAudioHub.ts and the other fakes being extended by that session. Otherwise the new fields never appear in the fixture, so the test passes without flagging them. The plan treats Q1 as non-blocking, which hides that the metric 'fails when a field has no entry' is only as good as the fixtures. | Fixed: completeness test derives paths from a real AudioHub at rest and real reader initial values; re-run after bass-isolation-r3 merges; S3 waits for that merge. |
| F10 | low | AC4/AC5 and the problem statement: the goal is to compare candidate signals by eye, yet event signals such as kickCount and beatCount are drawn from per-frame diffs. The probe rows, the sync-shifted hub values and the unshifted gateBass.pulse all appear on one shared time axis. Only a label notes that gateBass.pulse is not sync-shifted. Judging timing across lanes, the stated purpose, would be misread for any lane that is not on the render clock (the F2 recorder-row probes too). | Fixed: AC11 adds per-group clock badges, delivered in S2. |

## Hand-off

A wf-build draft DAG with 5 task(s) and 4 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `adb1536fed598cbe`).
