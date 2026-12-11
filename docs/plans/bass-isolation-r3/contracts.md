# Bass isolation r3: frozen contracts

Plan: `bass-isolation.plan.json` (revision 1, hash `8fab10d524c8309b`, status final). The plan was written against
`d307f3e`; this work branches from `origin/main` at `8df2483`, which adds only the `.size-limit.json` raise of
`965ab0b` (already known to the plan, critic finding F9). Frozen by the orchestrator before any task was dispatched: a
change to anything here is an escalation, not a task decision. Where this file is more precise than the plan, this file
wins.

## C1a `BassFrame` and C5 `BassSourceReader`

**Status: C1a frozen at the exit of S6d (every qualifying reader migrated without a field change).**

The types and their comments are in `app/features/audio/hub/bassTypes.ts`; that file is the contract. In short:

- `BassFrame` holds `kickOnset` (0/1), `kickStrength`, `bassEnv`, `presence`, `lowEnd` (all 0..1) and `gateInput`
  (linear RMS, >= 0). Legacy sources: the hub's `kick` onset count, `HubLayers.kick`, `HubLayers.bassline`,
  `HubLayers.low` (until S5 replaces it with BassPresence), `hubLowEnd(snapshot.bands)` and `snapshot.gateBass.pulse`.
- `BassSourceReader.read(target, audioNow?)` fills a caller-owned frame in place. Every field is read at
  `renderTime(audioNow, timing)` from `app/features/audio/timingModel.ts` (display delay plus the user's sync offset),
  the snapshot's rule, through one shared helper. `gateInput`, which the hub reads unshifted, comes from a ring of
  (audio time, level) pairs BassSource records at each read, looked up at the render time like the hub's frames (newest
  at or before, the oldest when the time precedes all of them). Same render time, same values. No allocation per read.
  Deviation from the plan's wording: `audioNow` is optional (the bound source's clock when absent), because today's
  readers call `hub.update()` without a time.
- `activeKind` reports the backing in use (`legacy` or `tracker`; `tracker` falls back to `legacy` until S8). (`activeKind` and
  `BassSourceKind` were retired in S10, PR 216.)
- Readers get it from a hook `useBassSource(reader: BassReaderId)` in `app/features/audio/hub/`, which acquires the
  layer reader for the component's lifetime. Specs use a fake in `app/test/`.
- The DEV switch: only under `import.meta.env.DEV`, a query parameter `bass` or the localStorage key
  `av.dev.bassSource`, value `legacy` or `tracker` for every reader, or a comma list of `<reader>:<kind>` pairs. The
  production build contains neither key string (an e2e check reads the built assets). debug:viz records each reader's
  `activeKind` as a probe column, `syncOffsetMs` stays the last column. The whole switch, the key and the probe column
  were retired in S10 (PR 216).
- C1 (full) is frozen by the orchestrator at S8 after the stage decision: the fields above unchanged, plus
  `bassNoteOnset`, `bassPitchHz`, `bassConfidence`, reserved `nextKickDeltaMs`, `predictedKickValid`, `section`,
  `sectionAgeBeats` and two spare slots, all 0 until filled, under one `FEATURE_MESSAGE_VERSION` 2 to 3 bump.

## C1 (full): the bass part of the packed frame

**Status: frozen before S8.** Appended to the packed frame after the chroma, so every existing offset is unchanged.
`FRAME_BASS_OFFSET = FRAME_CHROMA_OFFSET + CHROMA_BINS`, `FRAME_BASS_COUNT = 12`,
`FRAME_STRIDE = FRAME_BASS_OFFSET + FRAME_BASS_COUNT`, `FEATURE_MESSAGE_VERSION` 2 to 3. Slots, in order:

| Slot | Field | Meaning |
|---|---|---|
| 0 | `kickOnset` | 1 on the frame where the tracker reports a kick, else 0 |
| 1 | `kickStrength` | 0..1, set by a kick and decaying |
| 2 | `bassEnv` | 0..1, the bassline level |
| 3 | `bassNoteOnset` | 1 on the frame of a bass note, else 0 |
| 4 | `bassPitchHz` | 0 when unvoiced |
| 5 | `bassConfidence` | 0..1 |
| 6 to 9 | `nextKickDeltaMs`, `predictedKickValid`, `section`, `sectionAgeBeats` | reserved for stretch, 0 |
| 10, 11 | `spare0`, `spare1` | 0 |

S8 leaves slots 3 to 5 at 0: the pitch tracker it tried broke the bass-absent bound and the CPU budget, and no reader uses
them (`docs/agents/bass-isolation-research.md`, "BassTracker (S8a)"). The layout keeps them for a later pitch stage.

- `presence`, `lowEnd` and `gateInput` stay hub-side, as in C1a; the worklet does not send them.
- An event is visible on the frame that reports it, never back-dated: live, a reader cannot see it sooner. Lag is
  measured on that report time, not on a delay-compensated stamp.
- S8 lands as two PRs: S8a (`BassTracker`, the scorecard's `tracker` pipeline, the bench; no layout change) and S8b (this
  layout, the worklet, the hub parser, the tracker-backed `BassSource`; `legacy` stays the default until S9).

## C2 `.bass.json`

The shape is `scripts/ground-truth/bassSidecarTypes.ts`. The writer (S2) is byte-stable: keys in the order of the
interface, times rounded to microseconds, two-space indentation, trailing newline, absent optional keys left out.

- Generated mixes: the generator writes the WAV and its `.bass.json` into a git-ignored output folder (default
  `.bass-corpus/`, the corpus command takes `--out`); the labels are also committed under
  `scripts/ground-truth/bass-sidecars/`, and a spec regenerates them in memory and compares byte for byte.
- Tapped and silver labels sit next to the audio in `.debug-in/`; `.gitignore` whitelists `/.debug-in/*.bass.json`.
- `scripts/scorecard/inputs.ts` hashes each `.bass.json` it reads beside the `.beats.json` hashes; a ratchet test
  covers it, and `scorecard:check` fails when a hash changes. `excluded: true` files are kept and skipped.

## C3 bass scorecard cells

- Metric ids: `bass.kickF` (tolerance 50 ms on generated, 70 ms on tapped), `bass.noteF`, `bass.envCorr`,
  `bass.lagMedianMs`, `bass.lagP95Ms`, `bass.kickLeakPerBeat`, `bass.bassLeakPerBeat` (events on the absent spans
  divided by absent seconds times bpm / 60). Stretch later adds `bass.predKickErrMs`, `bass.predKickLeakPerBeat`,
  `bass.sectionRecall`, `bass.dropDelayBeats`.
- A cell's `visualizer` field names the pipeline as `bass:<pipeline>`: `hubKick`, `hubBassline`, `bassBump`,
  `gateInput`, then `legacyNormalized` (S5) and `tracker` (S8). Per-genre aggregates use the track id
  `genre:<genre>:<split>`.
- Generated mixes are `TrackClass` `synthetic`; tapped real sets are `tapped`. Blocking: `bass.kickF` and both leak
  cells on generated tracks (and `bass.predKickLeakPerBeat` once shipped); tapped, stems and silver are advisory.
- Each slice that adds cells bumps `TARGETS_VERSION` (from 9) and rewrites the baseline deliberately.

## C4 `bassConfig.ts`

`app/features/rhythm/bass/bassConfig.ts`, created in S5: named exported constants for BassPresence and later the shipped
stages, plus the stretch flags (predicted kick, section, beat feed, all off). Lab-only stage constants stay in
`scripts/bass-lab/`. Read at construction; overridable with `--set NAME=VALUE` in the lab and the scorecard. Provisional
until S8.

## C6 stretch fence

Stretch modules live in `app/features/rhythm/bass/stretch/` and `scripts/bass-labels/`. The only core-side file that may
import from `stretch/` is `app/features/rhythm/bass/stretch/register.ts`; a unit test
(`app/features/rhythm/bass/stretchFence.test.ts`) scans every `app/` and `scripts/` import and fails on any other
import of a stretch module. BassTracker (S8) exposes an optional `BassFrameStage` hook, a no-op by default.

## Verification contract (every task)

From `AGENTS.md`: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run test:coverage` (95%) and
`npm run build` must pass; affected-scope runs use `npm run test -- <paths>`. Anything that renders also needs
`npm run test:e2e` after the build, and `npm run size` is recorded in S1, S5, S8 and S9 (D28: at most +5 kB for the
core). Worktrees get their own `npm ci` and never link shared folders; local audio is read with `--dir` pointing at the
main checkout's `.debug-in`.
