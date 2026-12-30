# Visualizer debug harness

A development-only way to play a local music track through the real audio chain (gain, AGC, analysers) into a
visualizer and record how the scene's bass-driven values react. The developer watches it live in `npm run dev`; an agent
runs one command and reads a short windowed summary. Nothing here ships to production.

## Using it

**Live, as a developer.** Run `npm run dev`, open a visualizer, and in the audio source dialog choose
**Play a file (dev only)**. The track plays audibly through the normal chain. The DEV-only scope (see below) can show the
pre-gain bass (`bassRaw`), post-gain bass (`bassPost`), the AGC gain, fps and the visualizer's own bass input and
output as lanes.
- The scope's "Scope" toggle button (right edge, halfway down) can appear in `debug:viz` screenshots. Keep the scope
  closed (or at least its Layers and Bass frame lanes unchecked) while recording: a lane of a reader no visualizer
  holds makes the scope lease it, and the lease registers that reader's telemetry probe, which restarts the recording's
  rows.

**Headless, as an agent.** One command per run; read the printed summary first, and open the CSV or a screenshot only
for a window the summary flags:

```
npm run debug:viz -- --dir "C:/Music/samples" --track song.mp3 --viz cubes --seconds 60 --shots 12,45
```

- Output goes to `.debug-out/<viz>-<track>-<stamp>/` (git-ignored): `telemetry.csv` (one row per rendered frame) and
  `shot-<t>.png` per requested time.
- The summary (at most 60 lines) gives per-window means and the visualizer's out/in ratio, and flags a window
  `FALLOFF` when the ratio drops below half the first window's. A window under 50 fps is marked `unreliable` instead,
  because the visualizers' followers advance per frame and behave differently at low frame rates.
- Headed is the default (real GPU, real frame rate). `--headless` uses Chromium's new headless mode, which still uses
  the GPU on a machine that has one; check the reported fps.
- Playback is real time: a run takes the requested seconds plus about 15 to 25 s to start the dev server and page.
- `npm run debug:summary -- <csv> [--bpm N] [--window S]` reprints a summary without re-running.
- **Tempo checks.** Put a sidecar named after the track next to it (`song.mp3` and `song.bpm`, one number, the format
  `eval:rhythm` reads) and the summary also judges the tempo against it, octave-normalized. Without a sidecar the tempo
  block is printed as a report with no pass or fail.
- `npm run debug:repeat -- <a.csv> <b.csv> [...] [--bpm N]` compares two or more recordings of one track on track time.
  After the tempo lines, and before the verdict (which stays last), a reaction section compares every reaction column
  that all the recordings have, matched by name under the `bass-ink.` or `lab.` prefix (a table with any `bass-ink.`
  column uses that one), so a lab recording can be held against a bass-ink one. It covers only the track time they all
  share. Levels (`swell`, `glow`, `rawSwell`, `gateIn`, `gateRaw`, `corePulse`, `mid`, `high`, `flash`, `fast`, `slow`,
  `ratio`, `secLevel`, `secTrend`, `tension`) get each run's time-weighted mean, maximum and share of time above 0.05,
  then the median and 95th percentile of the difference between runs over 0.25 s bins and the difference of the means.
  States (`coreGate`, `secPhase`, `phase`, `focused`) count the share of time not 0 and the number of changes.
  Counters (`kicks`, `transitions`) list the events (the first 12 times), the difference in their number, and how each
  run's events pair with run 1's within 150 ms (share of the larger count, median absolute offset). Columns that only
  some recordings have are named as skipped. The section has no pass or fail.
- `npm run replay:gate -- <telemetry.csv> --rule NAME` feeds a recording's `in`, `beatPhase`, `tempoLocked`, `beatCount` and
  `songChanges` columns into the real `stepBassGate` and prints the first open time, the delay after lock and the open
  share, next to the opening the recording's own `gateOpen` column shows. `--rule current` is the shipped rule; the
  rules are the small table `GATE_RULES` in `scripts/rhythm-tools/gateReplay.ts`, so a candidate is one more entry, and an
  unknown name is an error. A recording made before the last change to the gate will not reproduce its own opening under
  `current`; that is the gate having changed, not the replay. Trimmed recordings of the kick-bearing tracks are in
  `scripts/fixtures/rhythm/gate/` and replayed by `scripts/rhythm-tools/gateReplay.test.ts`.
  `--bump-margin N` and `--bump-gain N` (either one turns it on; the other defaults to the shipped `BUMP_MARGIN` /
  `BUMP_GAIN`) replay the recording's `lowEnd` column through a fresh `BassBump` with those values and feed the result
  to the gate instead of the recorded `in`. That was how the dancer's envelope over the hub's low end was chosen; since
  hub-regressions S4 the gate hears the hub's gate-input bass (`gateBass` column) through `DANCER_BUMP`, so the flags
  replay the input before S4. The output gains an `input:` line naming which input was used. A recording without a
  `lowEnd` column is an error with that flag.
  `--input gateBass` (`--input lowEnd` is the default and today's behavior) replays the recording's `gateBass` column
  through a fresh `BassBump` with the shipped `GATE_BASS_BUMP` settings (margin and gain from
  `app/features/audio/hub/bassBump.ts`), which is the input the gate hears since S4; `--bump-margin` and `--bump-gain`
  still override margin and gain. The `input:` line then names `gateBass`. A recording without a `gateBass` column is
  an error with that option.
- The telemetry CSV writes `NaN`, `Infinity` and `-Infinity` each under its own name, and the scripts read all three back
  (`scripts/debug-visualizer/csv.ts`).
- `npm run ablate:rhythm -- <wav> --set NAME=VALUE [--set ...]` (`scripts/rhythm-ablate.ts`) runs the real `OnsetExtractor` and
  `RhythmAnalyzer` over a WAV with `rhythmConfig` constants overridden by an esbuild plugin, so `app/` does not change. It is
  deterministic and an unknown constant is an error, but it leaves out the AGC and block timing of the live chain.
- `npm run probe:rhythm -- <dir> [--write-fixtures <dir>]` (`scripts/rhythm-probe.ts`) prints, for each WAV with a `.bpm` sidecar,
  the Markdown evidence for telling a tempo from its dotted rival. `--write-fixtures` writes the derived onset envelopes that
  `scripts/fixtures/rhythm/` commits; they hold no audio.
  Record them with separate `debug:viz` runs (fresh page loads) or with `--reselect N` (one page, the track chosen again
  each time).

## Lab concepts
`--viz` also takes the id of a lab concept (`LAB_PROTOTYPES` in `app/features/visualizers-lab/core/prototypes.ts`), for
example `--viz mercury-foundry`; the run opens `/lab?p=<id>`. An unknown name prints every valid one, lab ids marked
`(lab)`. A spec fails if a lab id and a landing visualizer ever share a name.

- `--toggle <label>` works: the lab shows the concept's settings directly, with no settings button to open.
- `--then`, `--reselect` above 1 and `--character` are refused before anything starts, because they need the landing
  page cards or the full settings panel. Use separate runs.
- A lab run exits 1 with the first message when the page logs a console error or an uncaught error at any time. The CSV,
  if there is one, is written first. Nothing is ignored. Landing visualizers are not judged this way.
- After the recording, a warning is printed for each of `lab.swell` and `lab.kicks` (a running count) that is missing or
  never rises. It does not change the exit code.

## Notes from implementation
- Telemetry rows are written only while the engine has a source; after a track ends the engine stops and no rows are
  added. The CLI also trims rows after the first backward step in `t`.
- The CLI closes the source dialog once playback starts, so screenshots show the scene.
- Beyond C2, `devTelemetry.ts` exports `getTelemetryView`, `telemetryProbeCount` and `subscribeTelemetryProbes` for
  the dev scope (DEV only).
- To make probe values readable, a few visualizer class fields became public and a few new fields store values the code
  already computed (`BassPulse`, `TrioColorWaveSheet`, `DancingCharacterScene`). No maths changed. These assignments
  are in production code, which costs about 0.1 kB.

## Alignment against ground truth
Alignment of the visuals to the music is measured against exact beat and onset times, stored in a sidecar
`<track name without extension>.beats.json` beside the audio (type `BeatSidecar` in
`app/features/rhythm/eval/evalTypes.ts`: `track`, `tempo`, `beats`, optional per-band `onsets`, `source` of
`synthetic` or `tapped`, `tapOffsetMs`, optional `tapNoiseFloorMs`). The figures (type `EvalReport`) are the tempo ratio
(detected over labelled, not folded to an octave) and lock time, the median, p95 and signed bias of the beat error in
ms from the lock on, and onset precision, recall and F per band at 50 ms (the gate) and 20 ms (the headroom). A tapped
track's report prints its tap noise floor beside the beat error.

- **Synthetic tracks:** `npm run ground-truth -- <out-dir>` writes deterministic `<name>.wav`, `<name>.beats.json` and
  `<name>.bpm` files: click tracks, drum patterns with distinct kick, bass, snare and hi-hat voices, a 4:3 trap, a 2:1
  trap and a no-kick pattern. The sidecars are committed in `scripts/ground-truth/sidecars/` and a spec checks that the
  generator reproduces them; the WAVs are not committed.
- **Offline:** `npm run eval:rhythm -- <wav-dir> --alignment` runs the real pipeline over each WAV and prints its report.
  A WAV with only a `.bpm` gets the tempo ratio and lock time. Onsets come from the three flux bands (kick to `kick`,
  mid to `snare`, high to `highs`); `bass` is not scored.
- **Live:** `debug:viz` copies `<track>.beats.json` to `track.beats.json` in the output folder, and
  `npm run debug:summary -- <csv>` then prints the same report from the telemetry (beats from the beat phase wrapping,
  tempo from the `bpm` column). The recording must start at the start of the track. Times are the CSV's `t`, which is
  track time (the file playback's position), so they line up with the sidecar.
  - **Onsets:** every recording has the base columns `onsetKick`, `onsetMid`, `onsetHigh`: the tracker's
    `RhythmState.bandOnsets` (0..1, peak-held and decaying) exactly as the visualizers read them, sampled once per
    frame. `devTelemetry.ts` cannot reach the tracker itself, so the dev scope (`DevScope`) passes `rhythmTracker.state` to
    `attachTelemetry(engine, onsets)`; they are 0 when nothing is passed. The report peak-picks each column with
    `pickPeaks` (radius 1 frame and a mean over 15 frames, since frames are about 16.7 ms apart, not 10 ms) and scores
    kick against `kick`, mid against `snare` and high against `highs`; `bass` is not scored. It needs a sidecar with
    `onsets` (synthetic tracks) and prints the frame allowance, the median row interval, because a peak time is a row
    time.
  - **Reaction offset:** `npm run debug:summary -- <csv> --reaction <column>` takes the beats of `track.beats.json` as
    click times (use it with a click track) and finds, for each, the first row at or after the click where the column
    rises above its level just before the click by 20 percent of the column's range, within 250 ms (for a counter
    column such as `kicks` or `beats`, the first increment). A click with no reaction is a miss. It prints
    `reactionOffsetMs` as the median and p95 of reaction time minus click time, in ms, with hits, misses and the
    frame allowance (the median row interval; a reaction can be read up to that much late). It also counts every
    separate reaction of the column over the recording (a rise by the same fraction of its range from its lowest point
    since the previous reaction fell back, or one counter increment) and how many of them start outside every
    click's 0.25 s window (`off the clicks`), so a sparser, better-aimed reaction can be told from a busy one. Example:
    `--reaction cubes.out`. Logic: `scripts/debug-visualizer/reactionOffset.ts`.
  - **Normalization off:** `npm run debug:viz -- ... --no-normalize` turns the engine's volume normalization off for the
    run through `window.__vizTelemetry.setNormalize(false)` (the hook also has `normalize()`). The harness opens a new
    browser context for every run, so the setting the engine saves to storage disappears with it and the developer's
    own profile is never changed. The run writes `options.json` (`viz`, `track`, `from`, `noNormalize`) beside the CSV;
    `debug:summary` prints it first as `Run options:`, and `debug:viz` prints an `Options:` line, so recordings can be
    told apart.
  - **Settings toggles:** `npm run debug:viz -- ... --toggle <label>` (repeatable) clicks the settings panel's checkbox
    of that accessible name once the track plays on each freshly mounted visualizer (the first play and a `--then`
    play, not a `--reselect` play, whose page keeps its controls), before the recording starts. A label the panel does
    not have is an error. `--toggle Focused` records cubes or bass-ink in their full-spectrum mode, so a pair of runs
    with and without it compares the focused layers against the old mapping. The labels go into `options.json` as
    `toggles`.
  - **Character:** `--character <id>` (kebab-case) selects that value in the settings panel's "Character" select after
    the toggles and before the recording, then waits 1.5 s for the swap and fails if the select or option is absent
    (any visualizer but dancing-character), the page logged a console error, or the select fell back to another value.
    It applies to the first visualizer only; a `--then` visualizer keeps its default. The id goes into `options.json`
    as `character`.
- **Regression spec:** `scripts/ground-truth/alignment.test.ts` asserts what the pipeline meets today; the plan's targets
  are `it.fails` tests that start failing (and must lose `.fails`) once the pipeline reaches them.

## Dancer marks
The dancer's `sceneBuiltAt` and `modelParsedAt` columns exist so a recording can tell load timing from state left in the
hub when a visualizer is opened after another (hub-followups S7, `FU-S10-order-hub-spread`). Both are on the
recording's own `t` clock, which is the file playback's position (track time), or the audio context's time when no
file is playing. A scene is built before its track starts (or, with `--then`, before the same track starts again), and
the audio context may not exist yet, so the marks cannot be taken on the audio clock. They are taken with
`performance.now()` and, on every row, converted by subtracting the mark's age from that row's `t`: the value is
constant while the track plays and drifts only by the difference between the page clock and the audio clock, a frame
at most over a run. A mark made 3 s before the track began reads -3. `npm run debug:summary` and the end of a
`debug:viz` run print them with the two counters in one `Dancer marks:` line; a CSV recorded before these columns
prints nothing there. `placedKicks` and `phaseOnsets` are running counters, so the last row is the run's total.

## Bass ink
`npm run debug:viz -- --dir <folder> --track <file> --viz bass-ink` records the `bass-ink` probe: `in` (the bass level
the scene feeds its envelopes: mean of the analyser's byte spectrum below 120 Hz, after the gain stage), `out` (the
governed global brightness), `fast`, `slow` and `ratio` (the energy envelope), `novelty`, `phase` (0 groove, 1 build,
2 drop, 3 afterglow), `tension`, `grants` (brightness increases granted so far), `lockWeight` (motion-clock beat lock),
`kicks` (shockwaves started so far: from the bass gate in the standard look, from the hub's kick layer in the focused one), `transitions` (formation changes started so far), `formation` (0 sphere, 1 lissajous knot,
2 armillary rings, 3 nested shells), `tempoConf` and `beats` (the tracker's tempo confidence and beat counter), `mid` (the
followed mid-band level that drives the swirl), `gateOpen` (1 while the shared bass gate has found the bassline) and
`gateIn` (the `BassPulse` level fed to the gate), `gateRaw` (the hub's gate bass before the envelope) and
`sceneBuiltAt` (when this scene was built, on the recording's `t` clock exactly like the dancer's mark of that name, see
"Dancer marks"; negative when it was built before the track started), `fit` (the applied radius over the base radius),
`huePhase` (the color cycle's position), `sprayBursts` (spray bursts fired so far) and `sprayLive` (spray points still
alive; they live longer while they orbit with the Hyperspeed aurora, so the count runs higher there) and `postActive` (1 while the last frame went through the trails and glow composer, 0 for a plain render), then `viewTilt` and `viewYaw` (the section swing's offsets in radians, added to the cloud's tilt and drift). The last columns are `focused` (1 in the focused look), `field` (the mean of the outline's newest row) and `detail` (how uneven the focused outline is: the newest targets' mean distance from their mean, which is the shell's ripple, 0 while the swell is at rest, without a source and in the standard look) and `stars` (the mean followed level of the four star groups, hats, high, mid and lead, that the focused look hands the dust; it settles to 0 in the standard look) and `coreSwell` (the swell the core shows: in the standard look the gated core pulse times the section phase scale; in the focused look the larger of an inertia body that follows the shell's `swell` while the loudness gate is open and that pulse times the phase scale; only that body sets the focused shell's kickwave speed) and `aurora` (the aurora curtain's overall brightness, its intensity uniform, 0..1, mostly following `auroraCalm` with the mids and highs breathing on top; 0 while the Aurora setting is off) and `auroraSway` (the phase, 0..1 and wrapping, of the aurora's slow sideways sway, which follows the bar phase while the tracker has one and runs free otherwise) and `auroraCalm` (how calm the music is for the aurora, 0..1: 1 while the hub layers' percussive balance, averaged over about 2.5 s, stays below 0.4 and 0 above 0.6, as on a drum groove; it falls over a bar or two when the balance rises and rises over several seconds when it falls; 0 while the Aurora setting is off) and `rawSwell` (the gate's bump as it is, 0..1: what the glow, the focused ripple and the spray read; `swell` is the shaped swell that sizes the cloud, from the more sensitive swell bump, a floor and the bass's presence) and `swellBump` (that swell bump, 0..1) and `songEnergy` (the aurora's song energy, 0..1: the absolute mid and high level against a reference that falls over about 90 s, 0 under the noise floor) and `tempoRate` (the tempo the aurora drifts with, 0..1 over 70 to 150 BPM, held while the tracker is unsure) and `drift` (the phase, 0..1 and wrapping, of the aurora's flow along the curtain, which speeds up with `songEnergy` and `tempoRate`; the last three are 0 while the Aurora setting is off).

Four more columns record the section energy and the core's gate (bass-ink-set-energy): `secLevel` (the section energy level, 0 to 1),
`secTrend` (its signed trend), `secPhase` (the section phase: 0 warm-up, 1 build-up, 2 peak, 3 cool-down) and `coreGate`
(1 while the core pulse's level gate is open, 0 while it is closed). The core pulses on high-band hits (cymbals and
hats) and on high-pitched noise sweeps, follows the bass loosely, and only while the level gate is open; the swell it
shows is `coreSwell`. The same values show in the "Show rhythm stats" overlay on the bass-ink page. The column
`presenceSmooth` is the smoothed bass presence that gates the standard look's shell (flat 0 under
0.06, fast attack, short hold, smooth release), to compare with the bass source's own `presence`. The last column,
`corePulse`, is the core pulse before the section-phase scale is applied.

`npm run phase:check -- [--dir <folder>] [--tracks a.wav,b.wav] [--set NAME=VALUE]... [--write-fixtures] [--fixtures]`
runs each WAV (default `.debug-in`, `fredagain1.wav,fredagain2.wav`) through the rhythm and hub pipeline offline,
steps the section-energy tracker as bass ink does and scores its phase against the `sectionSpans` of `<track>.bass.json`
(it exits 1 when an acceptance floor is missed). `--set` overrides a `sectionEnergyConfig` key; `--write-fixtures` writes the per-tick features (no audio) that the unit test
scores, and `--fixtures` scores those instead of decoding audio. Dev only: the audio is never
committed.

Shockwaves come from the shared bass gate (`app/features/rhythm/bassGate.ts`, as in the dancing character), not from
the raw kick onset. The onset also fires on syncopated bass notes, toms and claps: on the reference clips it fired 2.5
to 3 times a second at 130 to 140 BPM, spread evenly across the beat, and as often on a clip with no kick drum. The
gate learns where the kick sits in the beat and pulses there on the beat clock, so once it is open `kicks` rises by
one per beat (compare it with `beats` per window). Expect no shockwaves until the tempo locks and the gate opens,
typically 4 to 6 s after the lock, and none on a track the tracker holds at a wrong tempo (`syncopationbass`, held
near 195 instead of 98 BPM). The mid and high bands are followed with attack and release times
(`bassInkSceneConfig.turbulence` and `.sparkle`) for the same reason: fed straight in, every snare and hat made the
cloud twitch.

Most of the motion is the spectrum field (`spectrumField.ts`, tunables in `bassInkSceneConfig.spectrum`): 48 log-spaced
frequencies, each measured between its own running average and its recent peak, written to a texture one row per
frame. The vertex shader gives each point the frequency of its angle on screen (bass at the bottom, highs at the top,
mirrored) and pushes it outward by that level, so the outline is the spectrum now and older rows roll inward behind
it. On top of that every beat of a locked tempo punches the cloud outward (`cloud.beatPunch`), timed by the breathing
clock. Use `--shots` a tenth of a second apart (headed, so on the real GPU) to judge it; the CSV cannot show it.

How the drop rules in `bassInkConfig.director` were tuned, and what to check when changing them:
- They read the bass, not the full-band loudness. A build is the DJ pulling the bass out (a deep cut held
  `dipSeconds`, or a softer one held `softDipSeconds`); the drop is the bass coming back (`dropRatio`, at least
  `dropRise` above the lowest ratio of the build) on a kick. A drop out of a quiet intro, with no cut before it, is a
  surge: `surgeRatio` held `surgeSeconds` on a kick. Novelty only confirms the kickless "loud" build, because it needs
  about half a minute of history and lags a cut by seconds.
- Tune against the `in` column, not `bassRaw`: `bassRaw` is tapped before the gain stage, and the automatic gain
  flattens a surge (on one clip a 2.2 ratio before the gain was 1.8 after it). A recording's `in` column can be replayed
  through the real `EnergyTracker` and `SetDirector` with a few lines of script, with no browser and in well under a
  second, by setting `bandOnsets[0]` to 1 on each frame where `kicks` increases and decaying it by 0.9 per 10 ms The
director reads the raw kick onset, while `kicks` now counts gate pulses, so this is only an approximation, and it
misses every kick while the gate is closed; recording the onset as its own column would make it exact.
- Starting values came from six local clips of about 30 s (no labeled drop times, so the reference times were read off
  the per-second bass): every drop flagged within about 1 s of that reading, and no drop on the three clips without one.
  `warmupSeconds` exists because the first seconds of a track (or a fade-in) otherwise read as a surge. Real DJ mixes
  with labeled drops are the next step; check both missed drops and false drops in long grooves when retuning.

## Bass corpus (dev only)
`npm run bass:corpus -- [--out <dir>] [--split tuning|heldout|all] [--short-only]` renders a synthetic DJ-mix corpus for
measuring bass isolation with exact labels (default folder `.bass-corpus`, git-ignored; `--help` prints usage). Nothing
under `app/` uses it.

- **What a mix is.** Two beat-matched decks with DJ crossfades (the outgoing deck's lows cut by a high-pass swap or
  sweep), resonant filter sweeps, sidechain ducking of the non-kick layers by the kick, a deterministic mastering chain
  (glue compressor and limiter), loud non-bass layers (pads, a vocal-like lead, snares, hats) and a
  groove, breakdown (no kick, spans without bass), build (riser and snare roll, no kick), drop arc. Every mix also has
  a `-loud` variant with the non-bass layers 6 dB louder. Voices: kick, 808 (sine with an exponential glide down to
  the note, soft saturation) and sub-bass (sustained near-pure sine). Each voice is rendered to its own stem; the mix is
  the processed sum, and the labels and the bass envelope come from the stems.
- **Genres and splits.** `house-techno` (about 124-128 BPM, four on the floor), `drum-and-bass` (172-174, broken kicks),
  `dubstep-bass` (140 half-time) and `hiphop-trap` (70 or 140 half-time, 808 glides over the kicks). `tuning` and
  `heldout` differ in seed and in synth parameters (kick pitch and decay, 808 tuning and glide, mastering), so a rule
  tuned on one is tested on the other. Each genre has full mixes of 60-90 s and one short held-out mix of 40 s or less
  with a kick-absent span, a bass-absent span and a drop (`--short-only`, the subset a CI spec can afford).
- **Files per mix.** `<name>.wav` (44.1 kHz mono), `<name>.bass.json` (`BassSidecar`, contract C2 in
  `scripts/ground-truth/bassSidecarTypes.ts`), `<name>.beats.json` (source `synthetic`) and `<name>.bpm`. A kick below
  the audibility threshold after mix gain is not labelled and counts as kick-absent; the absent spans are exact from the
  arrangement and the deck gains. The envelope is the bass stem's RMS (hop 0.01 s, 0..1 of the stem peak, 4 decimals).
- **Byte stability.** The audio is seeded and has no file I/O in the render code, so a rerun gives identical files.
  The labels of every recipe are committed in `scripts/ground-truth/bass-sidecars/`; a spec
  (`bassCorpus/committedLabels.test.ts`) re-renders the short mixes in memory and compares byte for byte, and checks the
  full mixes' recipe hashes and writer round trip. After changing a recipe or the renderer, regenerate and copy the
  `.bass.json` files over. The audio is never committed.
- **Real recordings.** A hand-labelled `<stem>.bass.json` beside a WAV in `.debug-in` is allowed through `.gitignore`;
  `npm run scorecard` hashes it into the header (`bassSidecarHashes`), and `npm run scorecard:check` fails when a
  baseline's hash changes or disappears. A label with `excluded: true` is hashed but reported as skipped.

## Beat trace and tracker benchmark (dev only)
Two offline tools for the rhythm tracker; neither touches `app/`.

`npm run trace:beats -- <wav> [--set NAME=VALUE]... [--from S] [--to S] [--window S] [--json <file>]` runs the pipeline as
`npm run scorecard` does (AGC, whole batches of frames, `.beats.json` and `.bpm` read from beside the WAV) and prints one
row per declared beat: the time, the error against the nearest tap (beat minus tap, ms), the phase check's best place (bin
and fraction of a beat from the grid) and its ratio (best 3-bin window over the grid's), `phaseWins`, `phaseBeats` (a `*`
marks a reset to 0), the offset in ms of the onset the correction chose (blank on a miss), the period, `phaseShiftCount`,
`gridEpoch`, the move a phase shift made (`mv`), and the scorecard's own beat for the row (`sc_dt`, `sc_err`). The header
gives the tracker's lock time, the dancer gate's first opening and `dancerLockSeconds` from `replayPcm`, and
`beat.errorMedianMs` computed as `measureTrack` does, so at default constants it equals the scorecard's cell. A table of the
median error per window (default 5 s) shows when the grid settles. `--set` overrides `rhythmConfig.ts` constants through the
same bundle-time plugin as `ablate:rhythm`, and the gate, lock and median figures then follow the override too.

- The tracker's private fields (`pendingBeat`, `missedBeats`, `phaseBins`, ...) are read through a typed cast, and its
  `push` is wrapped on the instance, because nothing public exposes them. A rename in `beatTracker.ts` breaks the tool and its
  spec rather than printing wrong numbers.
- The rows are the tracker's declared beats (`lastBeatTime`). The scorecard instead derives its beats from the rise of the
  beat counter and the phase (`replay.ts`), and the two differ on some beats: on `summer2000` 40 of 47 differ, several by
  about a period, so its `beat.errorMedianMs` is a median over those. The header says how many differ, and `sc_dt` is the gap.
  `sc_err` is the scorecard's beats against the nearest tap; the summary runs from each tap to the nearest scorecard beat
  after the lock at the true tempo (the other way round for a half-time lock), so it is close to the median of `sc_err` but
  not the same sum. `err` is the declared beats' own.

`npm run bench:tracker -- [--dir <folder>] [--tracks a.wav,b.wav] [--runs N] [--base <git ref>]` extracts the base ref's `app/`
with `git archive` into `node_modules/.cache`, bundles it and the working tree, precomputes each track's packed feature frames
once (not timed), then alternates base and working tree N times per track and prints the median ns per frame of each, the
median of the per-pair ratios and the same overall. With the working tree equal to the base the ratio sits within a few
percent of 1.0. It is advisory: a shared machine is noisy, and nothing in CI runs it. The two need not share the frame layout: a base ref from before the bass slots (`FRAME_STRIDE` 19) is fed the same features
repacked at its own stride; the tool stops only when the base's stride is larger than the working tree's.

## Frozen contracts

These were frozen before implementation. Change them only deliberately, and update every consumer in the same change.

### Production budget rules (apply to every contract below)
- The production bundle has almost no headroom (Total JS ~0.3 kB, CSS ~0.2 kB at the time of freezing). The only
  production delta allowed is the C1 engine seam.
- Every DEV-only code path is behind `import.meta.env.DEV` at the call site (`if (import.meta.env.DEV) { ... }`,
  `import.meta.env.DEV && <Jsx/>`, or an `import.meta.env.DEV`-guarded dynamic `import()`), so the production build drops
  the call and the import.
- DEV-only UI must not introduce new Tailwind class names (Tailwind scans all sources, so a new class grows production
  CSS even if the JSX is dropped). Reuse classes that already exist in the codebase, or use inline `style`.
- Production check (AC6): after `npm run build`, `grep -rE "__vizTelemetry|bassRaw|Play a file|Audio file|devFileSource|devTelemetry" build/client`
  finds nothing and `npm run size` passes.

### C1 AudioEngine source seam (production) and DEV file source
`app/features/audio/types.ts`:
```ts
// What a source opener hands the engine: the node that feeds the gain stage and raw meter, plus how to free it.
export interface SourceInput {
    node: AudioNode;
    stop: () => void; // frees the source (stops stream tracks, or stops/disconnects buffer nodes)
    stream?: MediaStream; // present for capture sources; used by trackInfo and latencyInfo
    label?: string; // trackInfo text for non-stream sources
}
export type SourceOpener = (context: AudioContext) => SourceInput | Promise<SourceInput>;
```
`AudioGraph` replaces `audioStream: MediaStream` with `input: SourceInput`, and `source` becomes `AudioNode`.

`AudioEngine`:
- `public startSource(open: SourceOpener): Promise<void>` replaces the private `connect(stream)`. It creates and resumes
  a new `AudioContext`, awaits `open(context)` and wires `input.node` exactly as `connect` wired the stream source (into
  the gain node and the raw meter). If anything up to and including the wiring throws or rejects, it stops the opened
  input (if any), closes the new context and rethrows, and the previous graph keeps running untouched. Otherwise it tears
  down the old graph, installs the new one, starts the AGC timer and notifies. The capture methods also stop their
  stream's tracks when `startSource` fails, and save the source only on success.
- `startScreenCapture` / `startDeviceCapture` call `startSource` with an opener that wraps the stream in
  `createMediaStreamSource`, and `stop` stops the stream's tracks. They still call `saveSource` afterward. `startSource`
  itself never calls `saveSource`, so `resumeSavedSource` never resumes a non-capture source.
- `teardown` calls `graph.input.stop()`, disconnects `graph.source`, and closes the context.
- `trackInfo`: stream sources unchanged; non-stream sources return `input.label ?? ''`.
- `latencyInfo`: `captureLatencyMs` is `undefined` for non-stream sources (there is no capture pipeline); everything else
  is unchanged.
- `public getInputNode = () => this.graph?.source` (the pre-gain source node) and
  `public getGain = () => this.graph?.gainNode.gain.value ?? 1` (current AGC gain, read per frame by DEV telemetry).

`app/features/audio/devFileSource.ts` (DEV only, reached only through an `import.meta.env.DEV`-guarded dynamic import):
```ts
export interface FilePlayback {
    readonly label: string;
    readonly duration: number; // seconds
    readonly ended: boolean;
    position(): number; // seconds into the buffer, clamped to [0, duration]
    seek(seconds: number): void; // restarts playback at `seconds` (clamped)
}
export function startFileSource(
    engine: AudioEngine,
    data: ArrayBuffer,
    options?: { label?: string; audible?: boolean; offset?: number }, // audible defaults to true, offset to 0
): Promise<FilePlayback>;
export function getActivePlayback(): FilePlayback | undefined;
```
- Calls `engine.startSource` with an opener that decodes `data` in the given context. A decode failure rejects with the
  one-line message `Couldn't play <label>: unsupported or corrupt audio file.` (and the engine keeps the old source).
- The graph's source node is a `GainNode` bus. Each play or seek creates a new `AudioBufferSourceNode` (no loop) into the
  bus; the old one is stopped with its `onended` ignored. When audible, the bus also connects to `context.destination`
  (pre-gain, so the user hears the track at its own level).
- When the track plays to its end: `ended` becomes true and, if it is still the engine's active source, it calls
  `engine.stopCapture()`.
- `stop` (engine teardown, including a switch to another source) stops the buffer node, disconnects the bus, and clears
  the active playback.

`SourceChooser.tsx`: in DEV only, a third `SourceCard` titled `Play a file (dev only)` with
`<input type="file" accept="audio/*,.mp3,.wav,.flac" aria-label="Audio file">`. Choosing a file runs through the existing
`run` helper: dynamic-import `devFileSource`, `startFileSource(engine, await file.arrayBuffer(), { label: file.name })`,
then `onStarted()`. Errors show in the existing one-line alert.

### C2 Telemetry probe registry (DEV only)
`app/features/audio/devTelemetry.ts`:
```ts
export type TelemetryRead = (out: Float32Array) => void; // writes this probe's columns, in order, from index 0
export function registerTelemetryProbe(name: string, columns: readonly string[], read: TelemetryRead): () => void;
export function tickTelemetry(dtSeconds: number): void;
export function attachTelemetry(engine: AudioEngine, onsets?: { bandOnsets: ArrayLike<number> }): () => void; // installs window.__vizTelemetry; returns detach
```
- All three are no-ops outside DEV. Scenes call them only inside `if (import.meta.env.DEV)`.
- A scene registers in its `useThreeScene` setup and unregisters in the returned `dispose`. The probe's `read` closure is
  created once and must not allocate.
- Scenes call `tickTelemetry(delta / 1000)` at the end of their `update`, after their own maths. One row per tick.
- Row layout: `t, dt, fps, bassRaw, bassPost, gain, onsetKick, onsetMid, onsetHigh`, then each registered probe's columns as `<name>.<column>` in
  registration order. `t` = `getActivePlayback()?.position()` when a file is playing, else the analyser context's
  `currentTime`. `dt` in seconds, `fps` = `1 / dt` (0 when `dt` is 0). `bassRaw` / `bassPost` = mean byte frequency
  magnitude / 255 over bins up to 120 Hz, from two DEV-only analysers (fftSize 4096, smoothing 0) connected in parallel
  from `engine.getInputNode()` (pre-gain) and `engine.getAnalyser()` (post-gain), rebound when the engine's graph
  changes and disconnected on detach. `gain` = `engine.getGain()`.
- Storage is one preallocated row-major `Float32Array` sized `capacitySeconds * 120` rows (default 600 s). When full it
  stops recording and sets `overflowed`; it never overwrites. Registering or unregistering a probe resets the rows
  (the column layout changed).
- Probe names and columns. Every probe has an `in` column (the bass value the visualizer reads) and an `out` column (the
  bass-driven value it renders); the summary relies on those two names.
  - `cubes`: `in` (the hub's gate-input bass, `snapshot.gateBass.pulse`: BassPulse's feature read by the hub's own tap from the newest audio, not shifted by the sync offset, linear
    RMS, since hub-regressions S4; from S7 of the hub plan until then the hub's normalized low end, and before it
    BassPulse's own RMS), `fast`, `slow`, `ratio` (1 at rest), `out` (the bass flash, `cubes/cubesBass.ts`).
  - `trio-color-wave`: `in` (bass sheet frame level before balancing), `peak` (its decaying peak), `out` (bass level
    after balancing), `focused` (1 or 0) and `shown` (`out` after the focused gate, the reaction column).
  - `dancing-character`: `in` (bass input to the gate), `out` (gate output), `gateOpen`, `gateScore`, `gateWeight`,
    `tempoLocked` (booleans as 0/1), then the tempo columns of C5.
  - `bass` (DEV, one probe while any reader holds the bass source; the frame all readers share at their render time): `presence`, `gateInput`, `kickStrength`, `bassEnv`, `lowEnd` and `kicks` (the BassTracker's cumulative kick count at the render time; `kickStrength` and `bassEnv` are the tracker's too). It has no `in`/`out` columns. Recordings from before S10 have `trackerKicks`, `trackerKickStrength` and a per-reader `bassSource.<reader>` backing column instead. Probe columns come after the base columns, so `syncOffsetMs` stays the last base column.

### C3 Window telemetry hook (DEV only)
Installed by `attachTelemetry`, removed on detach:
```ts
window.__vizTelemetry = {
    readonly columns: string[];
    readonly rowCount: number;
    readonly overflowed: boolean;
    snapshot(): Float32Array; // copy of the recorded rows, row-major, rowCount * columns.length
    reset(capacitySeconds?: number): void; // clears rows; optionally resizes capacity
    playback(): { position: number; duration: number; ended: boolean } | null; // the active file playback
    seek(seconds: number): void; // seeks the active file playback (no-op without one)
};
```
The dev scope (`app/features/dev-scope/DevScope.tsx`) is mounted once in `app/root.tsx` through an
`import.meta.env.DEV`-guarded `React.lazy` import. It calls `attachTelemetry(useAudio())` in an effect, always, open or
closed, which is what `window.__vizTelemetry` (read by `debug:viz`) relies on. Its lanes read the recorder's latest
rows through refs, not React state per frame, and the panel is `aria-hidden`.

### C4 CLI, CSV and summary
`app/features/audio/devTelemetrySummary.ts` (pure, no DOM):
```ts
export interface TelemetryTable { columns: string[]; rows: number[][] }
export function formatTelemetryCsv(columns: readonly string[], data: ArrayLike<number>, rowCount: number): string;
export function parseTelemetryCsv(text: string): TelemetryTable; // throws a one-line Error on a malformed file
export interface SummaryOptions { windowSeconds?: number; dropThreshold?: number; minFps?: number; maxLines?: number }
export function summarizeTelemetry(table: TelemetryTable, options?: SummaryOptions): string[];
```
- CSV: a header line of column names, then one line per row, values written with at most 5 significant digits.
- Summary defaults: `windowSeconds` 5, `dropThreshold` 0.5, `minFps` 50, `maxLines` 60. It uses the first `<name>.in` /
  `<name>.out` pair in the columns. Per window by `t`: mean bassRaw, mean in, mean out, ratio = mean out / mean in (blank
  when mean in is near zero), mean gain, mean fps. The baseline is the first reliable window with a ratio. A reliable
  window whose ratio is below `(1 - dropThreshold) * baseline` is flagged `FALLOFF`; a window with mean fps under
  `minFps` is marked `unreliable` and never flagged. If the windows would not fit in `maxLines` with the header lines,
  the window is widened. Total output never exceeds `maxLines` lines.

`scripts/debug-visualizer/run.ts`, run as
`npm run debug:viz -- --dir <folder> --track <file> --viz <name> [--seconds N] [--from T] [--shots t1,t2] [--toggle <label>]... [--character <id>] [--no-normalize] [--headless]`:
- `--viz` is one of the paths in `app/features/landing/visualizations.ts` without the slash. Starts `react-router dev`
  on a free port, waits for it, launches Chromium (headed unless `--headless`) with
  `--autoplay-policy=no-user-gesture-required`, opens `/<viz>`, uploads the track through the `Audio file` input with
  `setInputFiles`, seeks to `--from`, resets the recorder with the clamped duration, waits until playback reaches
  `from + seconds` (or ends), takes `shot-<t>.png` as playback passes each requested shot time, then writes
  `.debug-out/<viz>-<track>-<stamp>/telemetry.csv` and prints the run parameters, the row count, the measured fps and
  the summary. The dev server and the browser are always stopped in a `finally`.
- Errors exit non-zero with a one-line reason: missing or empty folder, unknown track (it lists the audio files found),
  unknown visualizer, decode failure (the alert text). `--seconds` past the end is clamped (reported); shots past the
  end are reported as skipped.
- A recording is at most 600 s: an explicit `--seconds` that would record more than 600 s of the track is an error (record a long track in parts with
  `--from`); without `--seconds` a longer remainder is recorded for 600 s and the Run line says so. The recorder is
  sized for 240 Hz displays.
- A run fails as stalled when the playback position stops advancing for 15 s. Ctrl+C (exit 130) or SIGTERM (143)
  stops the dev server and browser within about 5 s; a second signal exits at once.
- `npm run debug:summary -- <csv> [--bpm N] [--window S] [--reaction <column>]` (`scripts/debug-visualizer/summarize.ts`)
  reprints the summary of a CSV, plus `options.json` and the alignment report when they sit beside it.
- `.debug-out/` is git-ignored.

### C5 Tempo telemetry and reports
Added for the rhythm stability work. Everything here stays DEV-only or outside the app bundle, except the read-only
accessors named below.

**Probe columns.** The `dancing-character` probe's columns are, in this exact order, the six in C2 followed by:

| Column | Value |
|---|---|
| `bpm` | `rhythm.state.bpm` |
| `rawBeatBpm` | `60 / beat period` from the analyzer's `BeatTracker`, 0 without a grid |
| `rawTempoBpm` | `TempoTracker.rawBpm`: the latest estimate before hysteresis |
| `heldTempoBpm` | `TempoTracker.bpm`: the held tempo that drives the beat grid |
| `tempoConfidence`, `meterConfidence` | from `rhythm.state` |
| `beatsPerBar`, `beatPhase`, `barPhase` | from `rhythm.state`, NaN while undefined |
| `beatCount`, `songChanges` | `rhythm.state.beatCount`, `rhythm.state.songChangeCount` |
| `gridEpoch` | the analyzer's grid epoch (back to 0 on a hard reset) |
| `timeScale`, `phaseNudge`, `meterLocked` | the scene's latest `computeDanceTiming` result and state (0/1), read after its update |
| `clipPhase` | the position in the dance loop, 0..1, the value passed to `computeDanceTiming` this frame; 0 before a rig is loaded |
| `bumpCount` | new monotonic `BassGateState.bumpCount`, raised each time a bump starts |
| `kickPhaseOffset` | new `BassGateState.kickOffset`: the latest kick's signed distance from the learned place, in beats, (-0.5, 0.5], NaN until one was measured |
| `rivalBpm` | `TempoTracker.rivalBpm`: the latest estimate's strongest rival pulse, 0 when it has none. Recordings made before this column still load |
| `gridMoves` | `BeatTracker.phaseShiftCount`: times the phase check moved the beat grid; back to 0 on a reset. Recordings made before this column still load |
| `octaveHolds` | `TempoTracker.octaveHoldCount`: estimates where an octave-away challenger was held back for low confidence; back to 0 on a reset. Recordings made before this column still load |
| `barVetoes` | `TempoTracker.barVetoCount`: estimates where a dotted challenger was refused because bar evidence did not favor it; back to 0 on a reset. Recordings made before this column still load |
| `lowEnd` | the hub's louder of the `sub` and `kick` bands this frame (`hubLowEnd`, normalized), 0 with no source: the gate's input until hub-regressions S4, now recorded only for comparison. Recordings made before it still load, but cannot be replayed through BassBump |
| `gateBass` | the hub's gate-input bass this frame (`snapshot.gateBass.pulse`, contract C1: BassPulse's feature read by the hub's own tap from the newest audio, not shifted by the sync offset, linear RMS), 0 with no source: what the dancer's `BassBump` is fed since S4, so `in` is its output. Recordings made before it still load |
| `beatsPerLoop` | tracker beats one loop of the active clip spans this frame (`DanceTimingResult.beatsPerLoop`: while locked its own beats over the step multiple, times the tracker tempo over the dance tempo; its own beats otherwise), 0 before a rig is loaded. `clipPhase` times it is the dancer's place in tracker beats, which the scorecard's AC7 cell compares within the bar or the beat (hub-regressions S8, targets version 8). Last column. Recordings made before it still load, but have no AC7 cell |
| `placedKicks` | `BassGateState.placedKickCount`: kicks the gate placed from before the lock (its S4 field), running, back to 0 with the gate's state. Recordings made before it still load |
| `phaseOnsets` | `RhythmTracker.phaseOnsets`: the worklet's running count of low-end phase onsets (`BandOnsets.phaseOnsetCount`), from its latest batch; 0 until one arrives and with a new source. Development builds only: the worklet adds the count to its message there, so a production build records 0 |
| `sceneBuiltAt` | when this dancer scene was built, in seconds on the recording's `t` clock (see "Dancer marks"); negative when it was built before the track started |
| `modelParsedAt` | when the latest character model finished loading and parsing, on the same clock; NaN until one has |
| `showLevel`, `showPhase`, `showDropCount` | the intensity signal (`dancingCharacterIntensity.ts`): its eased level 0..1, the section phase (0 warm-up, 1 build-up, 2 peak, 3 cool-down) and the running count of drops |
| `showStrobe` | the opt-in strobe's level this frame, 0..1 |
| `frameLuma`, `luma0` to `luma11` | the mean luminance of the whole picture and of each cell of a 4 by 3 grid (row by row from the bottom left), for counting flashes on a real track. The scene is drawn a second time into a 64 by 36 target for it, only while a recording reads the probe, so frame times of a recording are a little pessimistic (`dancingCharacterFrameLuma.ts`) |

`rawBeatBpm`, `rawTempoBpm`, `heldTempoBpm`, `rivalBpm` and `gridEpoch` are read-only getters of those names on `RhythmAnalyzer`. The three counters are read through its read-only `beat` and `tempo` fields (`beat.phaseShiftCount`, `tempo.octaveHoldCount`, `tempo.barVetoCount`), because a forwarding getter each does not fit the production JS budget.
`RhythmTracker` exposes the current analyzer through one read-only getter, `analysis`, which is `undefined` before a bind.
The new gate fields are written only, never read by the gate's own logic, so its output does not change. `read` must not
allocate. These are the only production changes, and the bundle delta is measured with `npm run size` in the same pull
request.

**Sidecar.** `run.ts` looks for `<dir>/<track without extension>.bpm`. When it exists, the number is written to
`<outDir>/track.bpm` so the output folder stays self-contained. `debug:summary` takes the reference from `--bpm`, else a
`track.bpm` beside the CSV, else there is none. A sidecar that does not parse prints one warning line and counts as none.

**Pure report functions** (no DOM or node APIs; exported for specs) live in `scripts/debug-visualizer/`, outside the app
bundle.

`tempoReport.ts`:

```ts
export function parseBpmSidecar(text: string): number | undefined; // first whitespace token; finite and above 0, else undefined
export function normalizeOctave(bpm: number, reference: number): number; // bpm * 2^round(log2(reference / bpm)); 0 stays 0
export interface TempoSummaryOptions {
    referenceBpm?: number;
    windowSeconds?: number; // default 5
    tolerance?: number; // default 0.01
    lockHoldSeconds?: number; // default 2
    minFps?: number; // default 50
    maxLines?: number; // default 40
}
export interface TempoMetrics {
    lockTime: number | undefined; // first t at which tempoLocked has held 1 for lockHoldSeconds; post-lock starts here
    medianBpm: number; // post-lock, of the bpm column; NaN when never locked
    withinTolerance: number | undefined; // post-lock share of rows, octave-normalized; undefined without a reference
    songChanges: number; // rises of songChanges within the recording, so a re-select before the first row never counts
    gridRebuilds: number; // rises of gridEpoch within the recording
    lockedShare: number; // post-lock share of rows with tempoLocked = 1
    gateShare: number; // share of rows with gateOpen = 1, from the gate's first opening on; 0 when it never opens
    gateOpenTime: number | undefined; // first post-lock t with gateOpen = 1
    gateOpenDelay: number | undefined; // seconds from lockTime to gateOpenTime
    bumpIntervalShare: number | undefined; // post-lock intervals within 0.1 beat of a whole number of beats (at least 1)
    meanFps: number;
    gridMoves: number | undefined; // informational: summed positive rises of gridMoves from the lock row on; undefined when the column is missing or it never locked
    octaveHolds: number | undefined; // the same for octaveHolds
    barVetoes: number | undefined; // the same for barVetoes
}
export function computeTempoMetrics(table: TelemetryTable, options?: TempoSummaryOptions): TempoMetrics | undefined;
export function summarizeTempo(table: TelemetryTable, options?: TempoSummaryOptions): string[];
```

- Columns are found by the first name ending in `.bpm`; its prefix locates the others. A table without one returns
  `undefined` from `computeTempoMetrics`, and one line saying so from `summarizeTempo`.
- `summarizeTempo` prints one line per window by `t` (mean, min and max bpm; largest octave-normalized deviation in
  percent and the share of rows in tolerance when there is a reference; mean `rawTempoBpm`, min `tempoConfidence`, rises
  of `songChanges` and `gridEpoch`, locked and gate shares, bumps, and `unreliable` under `minFps`), one line per song
  change and per grid rebuild with its `t`, the `TempoMetrics` values (`grid moves N, octave holds N, bar vetoes N` ends the
  second metric line, `n/a` when the recording never locked, and is left out when the recording has none of the three
  columns, so older recordings print as before; the three counts never affect the verdict), and a last line that is one of
  `TEMPO VERDICT: PASS`, `TEMPO VERDICT: FAIL (<which target>)` or `TEMPO VERDICT: report only (no sidecar)`. Pass means
  `withinTolerance` at least 0.98, no song changes, no grid rebuilds, `lockedShare` at least 0.99, a `gateOpenDelay` of at most 4 s, `gateShare` at least 0.99 and `bumpIntervalShare` at least 0.95. A recording that never locks fails. Windows are widened to fit `maxLines`, and the
  output never exceeds it.
- `debug:viz` and `debug:summary` print `summarizeTelemetry` with `maxLines: 20`, then `summarizeTempo` with its default,
  so the total stays within the 60 lines above. A probe without the columns adds only the one line.

`repeatReport.ts`:

```ts
export interface RepeatTargets { bpmPercent: number; beatMs: number; clipLoops: number; lockSeconds: number } // defaults 1, 40, 0.05, 2
export interface RepeatSpread { median: number; p95: number; max: number }
export interface RepeatComparison {
    runs: number;
    lockTimes: (number | undefined)[];
    meterLockTimes: (number | undefined)[]; // first meter lock after each run's tempo lock; undefined when there is none
    medianBpms: number[];
    sameOctave: boolean;
    samples: number;
    // Each is the spread across runs at one sample time, summarized over all samples.
    bpmPercent: RepeatSpread;
    beatMs: RepeatSpread;
    clipLoops: RepeatSpread;
    lockSeconds: number; // Infinity when a run never locked
}
export function compareRuns(tables: readonly TelemetryTable[]): RepeatComparison;
export function formatRepeatReport(comparison: RepeatComparison, targets?: Partial<RepeatTargets>): string[];
```

- Sample times are every 0.25 s of `t` from the latest run's meter lock (its `lockTime` if no run has one, because a dance cannot align to a bar before the bar is known) to the earliest run's end; each run uses its last
  row at or before the sample with a defined `beatPhase` and `bpm > 0`. With no sample time, the spreads are NaN and the
  verdict fails.
- A beat time is `t - beatPhase * 60 / bpm`, so frame rate does not limit it. Beat times and `clipPhase` are compared
  around a circle (one beat, at the first run's median period, and one loop), and the spread is the smallest arc holding
  every run. `bpmPercent` is `(max - min) / mean` of the values, octave-normalized to the first run.
- `sameOctave` compares `round(log2(medianBpm / first run's medianBpm))`; when false the beat spread is NaN and the report
  says so.
- The last line is `REPEAT VERDICT: PASS` when `sameOctave` holds and each `p95` and `lockSeconds` is within its target,
  else `REPEAT VERDICT: FAIL (<which target>)`. Fewer than two tables throws a one-line Error.

**Commands.**

- `scripts/debug-visualizer/repeat.ts` is `npm run debug:repeat -- <a.csv> <b.csv> [...] [--bpm N]`. `--bpm` is used only for
  a line per run giving its median's octave-normalized deviation.
- `debug:viz` gains `--reselect N` (a whole number from 1 to 10, default 1): play the track N times in one page,
  choosing it again in the source dialog each time, each play with its own output folder and summary. `--reselect` above
  1 with `--shots` is an error. A play counts as started once the position is back near 0 or goes backward, so a very
  short previous play cannot time out the wait.
- `debug:viz` gains `--then <name>` (hub-regressions S10, AC11): after the play on `--viz`, the page moves to the
  landing page and opens `<name>` from its card without a reload (a window marker set first must survive, or the run
  fails), chooses the track again and records a second play there. Play 1's `options.json` gets `then`, play 2's
  `after`; `scorecard:live` ignores both, since its cells are fresh page loads. It cannot be combined with `--reselect`
  above 1. `npm run scorecard:order` drives it. `--settle S` (0 to 10 seconds, default 0, only with `--then`) waits S
  seconds after the navigation before the track is chosen again, so the second visualizer's scene build and model
  parse (the dancer does both in its first second) no longer overlap the track's start and its early volume
  normalization gain. Play 2's `options.json` gets `settle: S` only when S is above 0; `scorecard:order --settle S`
  passes it on and reports only the sessions recorded with that value (a folder with no `settle` counts as 0).
- With `--from 0` the harness no longer seeks after the upload, because restarting the track a moment after it began feeds
  the tracker a discontinuity of a different length on every run. It resets the recorder only, so the first row's `t` is
  slightly above 0.
