# Audio alignment: presentation audit

Slice S10 of the audio alignment plan. For every visualizer in the landing list: what it reads, how it smooths it, and
how long after a hit its values move. These delays are the baseline for the migration check (a visualizer moved onto
the shared hub may not get more than 10 ms worse). Measured on 2026-11-13 at commit `c1047ca`; see
`audio-alignment-findings.md` for the method and its limits.

Target: 30 ms plus one frame (16.7 ms at 60 fps) = 46.7 ms. Each figure is the median over one 30 s recording, headless
at 60 fps, read from scene state with `npm run debug:summary -- <csv> --reaction <column>`. Rows are one frame apart, so
each figure is uncertain by about 19 ms. "Hits" is how many of the track's beats got a reaction within 250 ms.

## Table

| Visualizer | Analysis inputs | Smoothing and catch-up | Input delay: click-120 | Input delay: drums-128 | Output delay | Against target |
|---|---|---|---|---|---|---|
| cubes | Own analyser (FFT 2048, smoothing 0.5): 40 Hz to 14 kHz log bands (`bands.ts`). `BassPulse` for the bass pulse (since S7: the hub's low end through `bassBump.ts`, see "cubes (S7)" below) | Bands rise fast and fall by the user's smoothing control, per frame. `BassPulse`: rises by 0.45 and falls by 0.12 of the gap per frame (settles in about 0.3 s at 60 fps) | `cubes.in` 18.7 ms (57 of 57) | `cubes.in` 35.9 ms (20 of 61) | `cubes.out` 29.5 ms on drums (16 of 61); never moves on the click track | Within target where it reacts |
| trio-color-wave | Three analysers of its own (FFT 1024, 2048, 4096; -90 dB floor; smoothing from the user control) | Analyser smoothing, plus loudness balancing against each band's recent peak | `trio-color-wave.in` 28.0 ms (59 of 59) | 16.5 ms (17 of 63) | `trio-color-wave.out` 28.0 ms on clicks, 16.5 ms on drums | Within target |
| bass-ink | Own analyser (FFT 2048, smoothing 0.8): 48 log-spaced frequencies (`spectrumField.ts`) and a bass level below 120 Hz. `BassPulse` into the shared bass gate (since S9 of hub-regressions: the hub's `gateBass.pulse` through `bassBump.ts`). Tracker beat phase, tempo confidence and kick onset | Standard look (bass-ink-set-energy): the shell keeps the tuned swell, gated by a smoothed bass presence (`presenceShaper.ts`: under 0.06 is a flat 0, attack 0.03 s, hold 0.1 s, release 0.2 s landing on 0), with no phase scale. The core (inner sphere) does not follow the tracker's beat. It follows a gated core pulse: a rise of the high-band onset strength (`bandOnsets[2]`, cymbals and hats) to at least 0.35 snaps it to 1 over 0.06 s (0.15 s under reduced motion), and it decays over 0.18 s. A sustained rise of the absolute high-band level lifts it smoothly (sweeps), and it follows the shell's bass swell at weight 0.35. All of it runs only while a loudness gate on the scene's fast energy level is open (on above `gateOn`, closed after `gateHoldSeconds` under `gateOff`); otherwise it falls to rest. Reduced motion scales it by 0.6. The core's shown swell is the pulse times the section phase scale in the standard look, and in the Focused look the larger of an inertia body that follows the shell's swell while the gate is open and the pulse times the phase scale. The section phase scales are 0.5 warm-up, 0.75 build-up, 1 peak and 0.5 cool-down, glided. The aurora has a style setting: Conical (the default, a cone around the camera-to-ink line whose bands stream toward the camera) or Horizontal (the old screen-space curtain). Both use the same drift, tints, fades and caps. The aurora's intensity and speed follow the section phase (one-pole glide about 1.2 s, weight 0.7), and off the peak (warm-up, build-up, cool-down) its drift runs at half that speed (`AURORA_OFF_PEAK_SPEED`). Kill switch: `bassInkConfig.sectionPhase.enabled`. Spectrum: attack 0.03 s, release 0.22 s against a 1.5 s running average. Mid band: 0.3 s and 1.2 s. Sparkle: 0.15 s and 0.6 s. Motion clock follows the tracker's beat phase | `bass-ink.in` 9.3 ms (59 of 59) | 19.1 ms (32 of 63) | `bass-ink.out` (governed brightness) does not react to single hits. `bass-ink.kicks` (gate pulses): 49 to 57 ms on `imyourgirl` and `syncopationbass2` (45 to 60 hits of 62 to 75); about 240 ms on `lonley` (5 to 7 of 70) | Input within target. Gate pulses miss it by 3 to 10 ms on good tracks and by about 190 ms on `lonley` |
| dancing-character | `BassPulse` into the shared bass gate. Tracker tempo, beat phase and meter. For the show: its own analyser (`shared/sectionLevels.ts`) into the section energy tracker, plus the bass source's kick and presence | `BassPulse` as above. Dance clips follow the beat clock. The show (lights, floor, camera) eases with the section over 0.6 to 2.5 s; a drop fires on the kick that ends a bass cut of 2 s or more, 0 to 200 ms after it, and never touches the dance or the gate | `dancing-character.in` never moves (a click has no bass) | 27.5 ms (15 of 60) | `dancing-character.out` no reaction to single hits on either track | Input within target. Output is beat-driven, not hit-driven |

Shared by all four: the tracker's onset bands (`onsetKick`, `onsetMid`, `onsetHigh`) arrive a median 49 to 60 ms after
the hit (p95 80 to 95 ms) in all eight recordings. That misses the target by 2 to 13 ms at the median and by about
45 ms at the 95th percentile.

## Findings
1. **Reading the analyser directly is prompt.** Every visualizer's own input reacts within 9 to 36 ms. Presentation
   smoothing is not what makes the visuals feel late.
2. **Anything that goes through the tracker is late.** Onsets by about 55 ms (batching), gate pulses by 49 to 57 ms on
   the tracks where the beat is right.
3. **Gate pulses follow the beat position, so they inherit its errors.** On `lonley` they land about 240 ms after the
   tapped beat. This is analysis error, not presentation lag.
4. **Low hit counts on the drum track are expected for bass-driven inputs.** `drums-128` has a kick on two of four
   beats, so a bass input can react to about half the beats (15 to 32 of about 61).
5. **Two outputs have no per-hit reaction to measure.** `bass-ink.out` is a governed brightness and
   `dancing-character.out` is driven by the beat clock. Their migration baseline has to be a hit-driven column
   (`bass-ink.kicks`, `dancing-character.in`), not `.out`.
6. **`cubes.out` stays at 0 on the synthetic click.** The click is a mid-frequency tone and the pulse is bass-only; the
   bars still react (`cubes.in`). Not a fault, but a click track cannot be the migration check for `cubes`: use
   `drums-128`.
7. **`BassPulse` smooths per frame, not per second** (0.45 and 0.12 of the gap each frame). At 30 fps or 144 fps the
   pulse rises and settles at a different speed. Not measured here (all recordings ran at 60 fps). No visualizer uses it
   any more: the cubes, the dancer and (since hub-regressions S9) `bass-ink` read the hub through the time-based
   `BassBump`.
   (S5: `BassBump` takes an optional `presence` weight, `snapshot.bassPresence`, which none of them passes yet; the hub's kick
   and bassline layers they read already carry that weight, see "Early win (S5)" in `bass-isolation-research.md`.)
   (Bass isolation r3, S10: cubes, bass-ink and trio with Focused on now take the kick and the bassline from the BassTracker
   through `BassSource`, not from these layers; see "The tracker becomes the default (S9)" in `bass-isolation-research.md`.
   The gate input, presence and low end are still the hub's.)
8. **The gate envelope reads bumps for the first seconds of a source** (found in bass-ink-refine S3, not a fault).
   `GATE_BASS_BUMP` is unseeded on purpose (see `bassBump.ts`), so its slow follower climbs from 0 and the ratio reads
   as bumps meanwhile; in a unit test a steady bass needed about 480 frames (8 s at 60 fps) to stop reading as bumps.
   Since bass-ink-refine, bass-ink's lock-free swell and glow follow this envelope, so they can pulse on steady bass
   just after a source starts. No hub change was made.

   Measured on 2026-11-25 (`npm run debug:viz -- --viz bass-ink --seconds 20 --from 0 --headless`, one run each, 60
   fps): the share of frames with `bass-ink.swell` above 0.3 was 0.79 and 0.71 in the first two 4 s windows of
   `beatless` against 0.86 and 0.22 later. On `syncopation-no-kick` it was 0.88 and 0.82 against 0.74 and 0.70, and on
   `low-bpm-rnb` 0.88 and 0.67 against 0.69 and 0.70. The first 8 s do not stand out, so bass-ink gets no warm-up. The
   measurement shows a different effect: `bass-ink.gateIn` (the bump) has a median of 0.22 to 0.50 on every track, and
   at bass-ink's swell gain of 3 the swell sits near full most of the time instead of pulsing (mean 0.52 on
   `beatless`, 0.74 on `drums-128`). That was a bass-ink tuning question, not a hub fault. bass-ink now measures the
   bump against its own running level (`BassSwellShaper` in `bassInkBass.ts`), so a plateau rests at 0 and a rise
   stands out. (Since bass-ink-energy the swell has its own, more sensitive bump and a presence-gated floor:
   `createSwellBump` and `swellFromBump` in `shared/reactions/bassSwell.ts`; `BassSwellShaper` no longer exists.) Re-measured the same way on 2026-11-26: mean swell 0.11 on `beatless`, 0.18 on `drums-128` and
   `low-bpm-rnb`, 0.14 on `syncopation-no-kick`; upward crossings of 0.6 per 20 s were 15, 19, 24 and 21. Open: the hub's
   gate bass carries bursts of the same size on tracks without a kick, so `syncopation-no-kick` pulses about as often
   as `drums-128`. Separating them needs a better gate input from the hub, which bass-ink-refine did not change.

   Later the same day the user chose instant feedback over accuracy, because the beat lock takes a few seconds and
   everything large waits for it. The swell is now the bump itself (`swellFromBump`, like the cubes' `bump * bgPulse`),
   at amplitude 0.12. In 15 s headless runs it first passed 0.3 within 0.0 to 0.5 s of the start, against a lock at
   about 3.8 s and a first kick ripple at 4.4 to 6.9 s (`imyourgirl`, `drums-128`, `beatless`). The mean swell is 0.50
   to 0.64 again, and it pulses on `beatless` too, by design.

## Fixes and reasons

| Delay above target | Fix or reason |
|---|---|
| Tracker onsets, 49 to 60 ms median, 80 to 95 ms p95 | Reduced in S5: the batch is 2 frames (20 ms), median 20 to 23 ms and p95 31 to 36 ms, both inside the target |
| `bass-ink.kicks`, 49 to 57 ms on good tracks | Same cause as above (the gate runs on the tracker's clock); re-measure after S5 |
| `bass-ink.kicks`, about 240 ms on `lonley` | Fix in S6: beat position stability and the gate's choice of where the kick sits |
| `bass-ink.out`, `dancing-character.out`: no per-hit reaction | Reason: by design. Baseline uses `bass-ink.kicks` and `dancing-character.in` |
| `BassPulse` per-frame smoothing | Recorded as a follow-up: make the rise and fall time-based, then re-measure at 30 and 144 fps |

## Migration baselines (S7, S8)

| Visualizer | Column | Track | Baseline median | May not exceed |
|---|---|---|---|---|
| cubes | `cubes.in` | drums-128 | 35.9 ms | 45.9 ms |
| cubes | `cubes.out` | drums-128 | 29.5 ms | 39.5 ms |
| trio-color-wave | `trio-color-wave.out` | click-120 | 28.0 ms | 38.0 ms |
| bass-ink | `bass-ink.in` | click-120 | 9.3 ms | 19.3 ms |
| dancing-character | `dancing-character.in` | drums-128 | 27.5 ms | 37.5 ms |

Each baseline is one recording. Before a migration is judged against it, record it twice more: a single run cannot show
its own spread, and the 10 ms allowance is smaller than the 19 ms frame quantization.

### cubes (S7, 2026-11-16)
Judged as the mean of three 30 s headless recordings of `drums-128` at 60 fps, before (commit `2a19e55`) and after the
move onto the hub (`8558c6e`). The limit is the mean before plus 10 ms. The runs of the old code spread by about 8 ms,
close to the allowance, which is why one run is not compared with one run.

| Column | Before: medians (mean) | After: medians (mean) | Limit | Result |
|---|---|---|---|---|
| `cubes.in` | 31.3, 28.0, 23.7 ms (27.7) | 26.5, 26.2, 26.2 ms (26.3) | 37.7 ms | pass |
| `cubes.out` | 31.5, 26.5, 31.5 ms (29.8) | 31.8, 33.0, 27.8 ms (30.9) | 39.8 ms | pass |

- `cubes.in` is a different signal now: the hub's low end (the louder of `sub` and `kick`, 0..1 normalized) instead of
  BassPulse's RMS below 120 Hz. It crosses the reaction threshold on 17 of 61 beats, against about 30 before;
  `cubes.out` reacts on 16 of 61, as before (16 to 19).
- The p95 of `cubes.out` rose from 42 to 67 ms to 59 to 74 ms.
- The synthetic onset F part of the check does not apply to cubes, which reads no onsets.

## Focused layers versus full spectrum (AC7, 2026-11-30)

Cubes and bass-ink react by default to the hub layers (`hub/layers/`, see "Hub layers" in `architecture.md`); their
`Focused` switch off restores the full-spectrum mapping. Each row is one `debug:viz --seconds 40 --headless` run on
this machine (focused, then `--toggle Focused` for full), scored with `debug:summary --reaction <column>` against the
track's tapped `.beats.json`. The reaction column is what moves the scene: `cubes.grid` (the mean column height) and
`bass-ink.field` (the mean of the newest `SpectrumField` row). "Off" counts reactions that start outside every tapped
beat's 0.25 s window. The criterion: focused hits at least the full-mode share of beats, has at least 30% fewer off
reactions, and still hits at least half the beats on the no-kick track.

| Scene | Track | Focused hits | Full hits | Focused off | Full off | Median reaction (focused / full) | Result |
|---|---|---|---|---|---|---|---|
| cubes | drums-128 | 58 of 61 (95%) | 61 of 61 (100%) | 0 | 21 | 49 / 24 ms | hit share 3 short |
| cubes | imyourgirl | 70 of 75 (93%) | 56 of 74 (76%) | 20 | 31 (35% fewer) | 31 / 24 ms | pass |
| cubes | syncopationbass2 | 60 of 61 (98%) | 48 of 61 (79%) | 4 | 20 (80% fewer) | 49 / 28 ms | pass |
| cubes | no-kick-124 | 33 of 59 (56%) | 52 of 59 | 0 | 30 | 52 / 28 ms | pass |
| bass-ink | drums-128 | 53 of 63 (84%) | 52 of 62 (84%) | 0 | 8 | 57 / 31 ms | pass |
| bass-ink | imyourgirl | 59 of 75 (79%) | 53 of 75 (71%) | 13 | 25 (48% fewer) | 38 / 31 ms | pass |
| bass-ink | syncopationbass2 | 61 of 62 (98%) | 51 of 62 (82%) | 6 | 8 (25% fewer) | 49 / 39 ms | off 1 short |
| bass-ink | no-kick-124 | 34 of 61 (56%) | 30 of 60 | 0 | 28 | 51 / 25 ms | pass |

- Two cells miss narrowly. Cubes on drums-128 misses the soft kick that opens every fourth bar (58, 57 and 58 of 61 over
  three runs; a wider drum spread did not fix it reliably and was not kept): its rise is about 0.13 against a threshold
  of 0.15, set by the burst on the first beat when every gate opens at once after silence. Bass-ink on
  syncopationbass2 has 6 off reactions against 8: five are syncopated snare hits the snare layer reads at 0.9 or more,
  real drum events off the tapped quarter notes, and one is the start of the music.
- Focused mode is sparser everywhere: off reactions fall from 8-31 to 0-20, and on the no-kick track the scenes rest
  between the snares (0 off against 28-30) while still meeting half the beats.
- Focused reacts about 10 to 25 ms later than full (median 38-57 ms against 24-39 ms). Full mode reads the newest audio
  from the analyser; the layers read the hub's onsets and bands, which come from worklet frames a batch old (see
  "Audio hub" in `architecture.md`). Every reaction still lands well inside the 0.25 s window. This is larger than the
  migration check's 10 ms; moving the layer features into the worklet (the plan's O2, its Q2) is the way to win it back.
- The tuning behind these numbers: the onset gates' `span` is 0.3, cubes' focused fall is its Smoothing scaled by 0.6,
  and a kick or snare lifts every column of both scenes by half its value (`DRUM_SPREAD`, `FOCUSED_DRUM_SPREAD`).

### With the bassline spread (2026-11-30)

The cubes rows of this section were superseded the same day ("Cubes on bass-ink's model" below); bass-ink's hold.

DJ sets are bass-forward, and with the bassline confined to its own columns the bass showed mostly in bass-ink's core
and in cubes' center columns. Now the bassline also lifts every column of both scenes by 0.6 of its value (`BASS_SPREAD`,
`FOCUSED_BASS_SPREAD`), more than a drum hit's 0.5; the larger lift wins and the two never add. The focused cells again
(full mode did not change, so its columns above still hold):

| Scene | Track | Focused hits | Focused off (full) | Median reaction | Result |
|---|---|---|---|---|---|
| cubes | drums-128 | 56 of 61 (92%) | 4 (21) | 52 ms | hit share 5 short |
| cubes | imyourgirl | 72 of 75 (96%) | 20 (31) | 31 ms | pass |
| cubes | syncopationbass2 | 59 of 61 (97%) | 3 (20) | 49 ms | pass |
| cubes | no-kick-124 | 32 of 59 (54%) | 3 (30) | 50 ms | pass |
| bass-ink | drums-128 | 51 of 63 (81%) | 0 (8) | 61 ms | hit share 3% short (51, 51 and 49 over three runs) |
| bass-ink | imyourgirl | 61 of 75 (81%) | 7 (25) | 39 ms | pass |
| bass-ink | syncopationbass2 | 61 of 62 (98%) | 3 (8, 63% fewer) | 57 ms | pass (was 1 short) |
| bass-ink | no-kick-124 | 32 of 61 (52%) | 1 (28) | 51 ms | pass |

- On the bass-forward tracks the scenes hit as many beats or more, and bass-ink's off reactions halve (13 to 7 on
  imyourgirl, 6 to 3 on syncopationbass2, which now passes).
- On drums-128, a drum-only track whose kick the bassline also reads, the lifted floor holds a little between kicks, so
  a soft kick rises less above it: cubes lose 2 hits and bass-ink 2 to 4. That is the cost of the bass reading larger.

### Cubes on bass-ink's model (2026-11-30)

Focused cubes still felt muddy: four layers drove four runs of columns at once (bassline, kick, snare, hats), the hats
were active nearly all the time and kept the edges moving, and the spreads lifted the whole grid on top, so nothing
led. Bass-ink reads clearly because every input has one job. The focused grid now does the same (`cubesFocused.ts`):

- the bassline is one mound in the middle that grows taller and wider with it (bass-ink's swell);
- a kick sends a ring from the middle out to the edges in about 0.45 s (bass-ink's kick ring), and a snare one from
  the edges in, a little lower, so a kick-snare pattern reads as out, in, out, in;
- each hit also lifts the whole grid for about 0.1 s (0.3 of a kick, 0.2 of a snare), as bass-ink's beat punch does;
- the hats raise nothing: they only make the raised cubes spin faster (bass-ink's glints).

A ring starts when its layer rises through 0.25 after falling below 0.15, so one hit sends one ring. One
`debug:viz --seconds 40 --headless` run per cell; full mode did not change, so its columns in the AC7 table hold:

| Track | Focused hits | Before (bassline spread) | Full hits | Focused off | Before | Full off | Median reaction |
|---|---|---|---|---|---|---|---|
| imyourgirl | 56 of 75 (75%) | 72 of 75 | 56 of 74 (76%) | 7 | 20 | 31 | 38 ms |
| drums-128 | 56 of 61 (92%) | 56 of 61 | 61 of 61 | 2 | 4 | 21 | 59 ms |
| syncopationbass2 | 60 of 61 (98%) | 59 of 61 | 48 of 61 | 2 | 3 | 20 | 60 ms |
| no-kick-124 | 31 of 59 (53%) | 32 of 59 | 52 of 59 | 2 | 3 | 30 | 56 ms |

- Off-beat reactions fall again on every track (7 against full mode's 31 on imyourgirl).
- AC7's hit criterion (at least full mode's share) misses in two cells: drums-128 by 5 hits (56 against 61 of 61, as
  before this change) and imyourgirl by one point (75% against 76%). Both are accepted for the clearer picture and the
  far fewer off-beat reactions; syncopationbass2 is above full mode and no-kick-124 above half.
- The grid mean (`cubes.grid`) undercounts a ring: a ring moves a few columns at a time, so its rise in the mean is
  small, and when a snare's ring arrives at the middle just as the next kick's leaves, the mean barely changes although
  both are on screen (imyourgirl at 10.8 s, 17.9 s and 18.8 s: the kick layer at 0.93 to 0.95, the mean flat). The misses
  looked at in the first 22 s of imyourgirl were those, or snare-only beats whose smaller lift stays under the scoring
  threshold; the rest of the 19 were not checked.
- The median reaction is 38 to 60 ms, a little later than before (31 to 52 ms): a ring follows its layer up for its
  first 0.06 s before its strength is known.

### Bass-ink's shell following its core (2026-11-30)

The core swells with the hub's bass bump (`swellFromBump`) and reads clearly, but in the focused look the shell's
outline had its own mind: every layer bent its own eighth of it, and its size barely followed the core's swell. Two
changes, focused look only:

- The core's swell lifts every column by 0.45 of its value (`FOCUSED_SWELL_SPREAD`), under a full drum hit's 0.5 so a
  kick still rises out of it; the largest lift wins, as before.
- The texture layers (low, mid, lead, high and hats) shape the outline at 0.2 to 0.3 of their value (it was 0.5 to 1); the
  bassline, the kick and the snare keep theirs.

One `debug:viz` run per cell, 30 s, scored on `bass-ink.field`. Alignment is the correlation of `field` with `swell`,
and detail is the mean of the probe's new `detail` column:

| Track | Alignment before, after | Detail before, after | Hits before, after | Off-beat before, after |
|---|---|---|---|---|
| imyourgirl | 0.68, 0.86 | 0.048, 0.009 | 51, 52 | 8, 6 |
| drums-128 | 0.06, 0.57 | 0.052, 0.009 | 48, 39 | 0, 2 |
| syncopationbass2 | 0.91, 0.90 | 0.031, 0.012 | 61, 62 | 2, 2 |
| no-kick-124 | -0.43, 0.47 | 0.064, 0.006 | 32, 27 | 1, 14 |

- The shell now grows and shrinks with the core on every track, and its outline is five to ten times rounder.
- The core itself follows the bass notes, not the beat: on drums-128 its swell hits 19 of 63 beats with 29 off, and on
  no-kick-124 1 of 61 with 30 off. Where it is off the beat the shell now partly is too: drums-128 loses 9 hits and
  no-kick-124 reacts 14 times off the clicks. That is the cost of the shell reading as one body with the core.
- A swell lift of 0.8, above the drums, aligned the shell even more (0.79 to 0.88) but took the beat out of it on those
  two tracks (19 of 63 and 1 of 61 hits), so 0.45 was kept.

The detail the shell no longer draws moved to the stars (the background dust). Every star belongs to one of four groups,
each following one texture layer: the hats, the high band, the mid band or the lead. A busy layer deepens its stars'
twinkle (`sparkDepth`, up to between 0 and twice their mean) and runs it faster (`sparkSpeed`), followed in 0.03 s and
released over 0.3 s. Both only change how a star swings around its own mean, with random phases, so the field's total
light stays constant (`dustField.test.ts` checks it on the real points with one group fully sparked) and a busy hat line
cannot flash. On the same four tracks the probe's `stars` column follows the mean of those four layers with a
correlation of 0.80 to 0.84, and the shell's numbers did not change (one more run each: 53, 40, 61 and 26 hits).

### Bass-ink's shell and core as one body (2026-11-30)

Following the swell only partly was not enough: the core often rose while the shell fell, and the other way round. Two
causes, both in the focused look only:

- A kick's shockwave is a front that travels out from the center at 7 world units a second. It crossed the core (about
  1.3 units) in about 0.2 s but reached the shell's rim (about 3.4) about 0.3 s later, and at 128 bpm a beat is 0.47 s,
  so the shell swelled as the core settled.
- The shell's outline still followed the layers (the kick, the bassline and the snare lifts, the hills) through the
  field's own release, while the core followed only the swell.

Now the shell's front runs faster by the core's size, and a little slower by how much more the core swells than the
shell at that moment (the core's `swellAmplitude` is 0.35 against the shell's, 0.12 then and 0.26 since bass-ink-energy, so at a full
swell the core's rim is relatively further out): `InkCloud.setResponse((1 + a s) / ((1 + 0.35 s) * radiusScale), 1)`
for swell `s` and the shell's amplitude `a`. Both
fronts then reach their rims at the same moment at any swell, at the core's old timing, and pass in the same time. A
wider front would tint the whole shell at once, so `setResponse` lowers the shell's kick tint by as much as it widens
the front, and a kick moves no more of the cloud's color than the thin ring did (the red-flash concern in
`bands.swellTint`). The outline drops the layers and is only a ripple: three lobes per side that travel around the rim
(`stepFocusedRipple`), as tall as the swell at up to 0.35 of the field's level, written without the field's attack and
release except for 0.5 s after a switch between the looks, and held still (still rising and falling) under reduced
motion. The core gets no ripple (`setResponse(1, 0)`), which tells the two apart. Breathing, the beat punch and the
swirl were already the same for both, and both swell on the same signal, the core by more. The music's detail stays in
the stars.

One `debug:viz` run per track, 30 s: the outline's mean follows the swell with a correlation of 1.00 on all four
tracks, by construction. So the shell now scores exactly as the core's swell does: 62 of 64, 17 of 63, 61 of 62 and
1 of 61 hits on imyourgirl, drums-128, syncopationbass2 and no-kick-124 (10, 30, 5 and 30 off the clicks). The swell
follows the bass notes, not the beat (see above), so on drums-128 and no-kick-124 the shell is off the beat where the
core is; the beat still shows on both through the shared beat punch once the tempo locks.

### The core's weight (2026-11-30)

With the two moving as one, the user asked for the core to feel heavier so the two read as different materials. In the
focused look the core follows the same swell and beat punch as a damped spring (`coreInertia.ts`, 2.2 Hz, damping 0.6):
it reaches a pulse later, carries about a tenth past it and settles more slowly; the shell keeps the raw signals. The
shell's kick front is timed to the core's rim at the core's own swell, so the fronts still meet. One `debug:viz` run
per track, 30 s: the core's `coreSwell` trails the shell's `swell` by 83 to 100 ms on all four tracks, and shifted by
that lag the two match with a correlation of 0.94 to 0.98. Unshifted the correlation is 0.17 to 0.78: on the quick
bass pulses of syncopationbass2 and imyourgirl the core is still near its peak while the shell is already settling.
The beat punch is lagged with the swell, so the core's beat pulse also comes about 0.1 to 0.2 s after the beat while the
shell's stays on it. A heavy body also does not take a brief push in full: on a short swell (0.03 s up, 0.3 s down) the
core peaks about 0.18 s after the shell and at about three quarters of its height. `CORE_INERTIA_HZ` sets how heavy it
is (higher is lighter, closer in step and fuller). Switching to the standard look, the core settles onto the raw
signals over the same 0.5 s as the outline instead of snapping to them.

### Focused bass-ink learns nothing about the beat (2026-11-30)

The user saw bass-ink go muddy in DJ sets and react to the wrong part of the music, then lock on again after a shape
change. A shape change resets nothing that listens; it comes with a detected song change (the set director's
transition), and that is when the tracker drops its tempo and the bass gate forgets where it learned the kick lands
(`rhythm/bassGate.ts`). The kick shockwaves and their flash (from the gate) and the beat punch (from the beat clock)
depend on that learning, and a DJ can stop a song and start another at any moment. So the focused look now learns
nothing about the beat:

- Kicks come from the hub's kick layer (`LayerKicks`, the cubes' ring trigger levels 0.25 and 0.15, at most 5 a
  second; the flash still goes through the governor). The layer is judged only against its last few seconds.
- No beat punch, and the breath runs at the free rate (one every 4 s).
- The swell, the core's weight, the ripple and the stars are unchanged.

The swell itself was tried first as the kick source, as the user suggested, and measured: it follows the bass level,
so on drums-128 a bass note that starts about 0.2 s before the beat raised it early, and a kick landing on a sounding
note raised nothing. One `debug:viz` run per cell, 30 s, scored on the probe's `kicks` with `debug:summary --reaction`
(hits of the tapped beats, kicks off the clicks):

| Track | Bass gate (standard look) | Swell | Kick layer (kept) |
|---|---|---|---|
| drums-128 | 51 of 62, 0 off | 17 of 63, 14 off | 32 of 63, 0 off |
| syncopationbass2 | 47 of 62, 4 off | 60 of 62, 0 off | 60 of 62, 2 off |
| no-kick-124 | no kicks | 1 of 61, 30 off | 3 of 61, 0 off |
| imyourgirl | not run | not run | 44 of 64, 8 off |

drums-128 has a kick on every other tapped beat: the kick layer peaks at 0.6 to 1.0 on those and stays under 0.1 on
the others, so its 32 hits are its kicks. The gate scores higher there because, once locked, it pulses on every beat of
the clock whether a kick sounds or not.

A hard cut, as a DJ might make: imyourgirl (135 bpm) to its end, then syncopationbass2 (128 bpm) at once (a scratch
mix; the tapped beats joined). Kicks hitting the tapped beats:

| Window | Bass gate | Swell | Kick layer |
|---|---|---|---|
| First song | 69 of 72, 0 off | 62 of 72, 0 off | 49 of 72, 7 off |
| First 4 s after the cut | 7 of 7, 2 off | 7 of 7, 1 off | 7 of 7, 2 off |
| 4 to 10 s after | 12 of 12 | 12 of 12 | 12 of 12 |
| Rest of the second song | 43 of 43 | 43 of 43 | 42 of 43 |

On this cut all three picked up the new song at once, so a clean cut alone did not reproduce the muddiness; the
case the user describes (the gate holding a wrong lock until the next song change) still needs a mix that shows it.
The kick layer's cost is imyourgirl, where some beats carry no kick-like hit (49 of 72 in the mix's first song, 44 of
64 alone).

Limits:

- The set director still reads the tracker (song changes, novelty, band onsets, chroma), so the shape changes and the
  build and drop timing still follow its song-change detection. It paces the set over seconds rather than reacting to
  each beat.
- After a switch to the focused look, or a new source, the kick layer judges hits against its own last few seconds
  (its mean takes about 4 s), so the first seconds can miss or add a kick.
- Switching back to the standard look neither jumps the breath (the clock is set to the focused look's free breath
  and its bounded correction leads it onto the beat) nor steps the punch (it ramps in over 0.5 s).
- Whether this cures what the user saw is not yet shown: the clean cut above did not reproduce it.

### Focused cubes on bass-ink's reactions (2026-12-18)
Focused cubes now run the reaction steps of focused bass-ink themselves (`shared/reactions/`, see "Shared reactions" in
`architecture.md`), instead of a mound that followed the bassline envelope. The mound is bass-ink's swell; hats, claps
and sweeps pulse the middle; a build narrows the mound and shortens the rings; a drop or song change blends the grid to
another pattern; the resting cubes breathe and glint. Nothing follows the tracked beat, the downbeat lift included. With
Focused off the cubes draw exactly what they drew before (`cubesUnfocused.frozen.json`, and `FrozenGrid` in
`cubeGrid.test.ts`). `cubes.kicks` counts the kick rings; `swell`, `pulse`, `phase`, `tension`, `pattern` and `shown` (the
mean activation of the cubes, which `grid` cannot see once a pattern shows) are new too.

`debug:viz --headless --seconds 40`, two runs before and two after (one on no-kick-124; the second ones
ran 34 s, on a machine busy with other work at 47 to 57 fps), scored with `debug:summary --reaction`:

| Track | `kicks` hits before | after | off before | after | `grid` hits before | after | off before | after |
|---|---|---|---|---|---|---|---|---|
| imyourgirl | 74, 75 | 74, 71 | 21, 24 | 23, 25 | 60, 63 | 67, 63 | 23, 20 | 1, 4 |
| drums-128 | 57, 57 | 59, 57 | 0, 0 | 0, 0 | 26, 32 | 58, 49 | 7, 7 | 2, 1 |
| syncopationbass2 | 57, 57 | 56, 55 | 7, 1 | 7, 3 | 33, 57 | 59, 60 | 5, 4 | 3, 2 |
| no-kick-124 | 30, 29 | 28 | 31, 30 | 29 | 55, 52 | 52 | 4, 14 | 28 |

- The kick rings are unchanged, as intended: they still come from the same layer.
- The columns as a whole now answer nearly every beat, because the swell hears a soft bass that the bassline envelope
  missed (its mean on drums-128 was 0.03).
- On no-kick-124 more of the columns' moves are off the tapped beats (28 against 4 and 14). Its bass plays off the beat,
  and the swell follows the bass, as bass-ink does.
- One imyourgirl run before the change is left out of the table and was repeated: the tracker sent no kick for the whole
  run (`bass.kicks` stayed 0), so no visualizer could have shown one.
- Drops: on syncopationbass the tension climbed to 0.7 and the drop at 22.6 s changed the pattern; on summer2000 the drop
  came at 23.6 s. Both are within a second of the offline scorecard's times.
- Cost of the grid's update, measured in node on the same machine: 0.35 to 0.54 ms at 56 by 32 cubes with a blend and
  every glint on, 0.77 to 1.18 ms at 110 by 32 (an ultrawide window).

## Trio color wave on the hub layers (2026-11-30)

Trio gained the same `Focused` switch (default on, `trioFocused.ts`): each sheet keeps its spectrum shape, but what its
nearest row reaches is scaled by its band's layer (bass: `bassline`, `kick` or `low`; mids: `mid`, `snare` or half the
`lead`; highs: `high` or `hats`), and `brightness` eases the bars' tip tint (standard look only: the enhanced look draws its own bars). The reaction column is
`trio-color-wave.shown`, the bass sheet's balanced level after the gate (equal to `out` with Focused off). One
`debug:viz --seconds 40 --headless` run per cell (single runs, so a few beats either way is noise), scored with `debug:summary --reaction trio-color-wave.shown`:

| Track | Focused hits | Full hits | Focused off | Full off | Median reaction (focused / full) |
|---|---|---|---|---|---|
| imyourgirl | 65 of 75 (87%) | 70 of 75 (93%) | 17 | 30 (43% fewer) | 31 / 28 ms |
| drums-128 | 31 of 63 (49%) | 17 of 63 (27%) | 3 | 46 (93% fewer) | 49 / 17 ms |
| syncopationbass2 | 60 of 62 (97%) | 6 of 62 (10%) | 3 | 36 (92% fewer) | 60 / 68 ms |

- With Focused off, most of the bass sheet's reactions on drums-128 and syncopationbass2 land off the tapped beats;
  focused cuts them to 3. Focused drums-128 hits 49% of the beats, under the 50% the AC7 criterion asks of the
  no-kick track (trio is not part of AC7).
- On imyourgirl focused misses 5 more beats than full: which beats, and why, is not yet looked into.

## The dancer's bass gate on the hub layers (2026-11-30)

The audio-hub-layers work recommended trying `layers.bassline` or `layers.kick` as the input of the dancer's bass gate.
`npm run probe:gate-inputs` now steps both as candidates (`layerBassline`, `layerKick`, each straight into the gate,
read from a `LayerReader` over the replay's own hub). Measured over 300 seeded random-bass patterns and the 16 kick
tracks of `.debug-in`:

| Input | False opens, 120 beats (bound 6) | False opens, 400 beats (bound 16) | Lock to first opening, sum over 16 tracks |
|---|---|---|---|
| `gateBass` (shipped) | 3 | 15 | 60.0 s |
| `layerBassline` | 2 | 18 | 263.5 s |
| `layerKick` | 3 | 12 | 88.7 s |

- `layerBassline` breaks the 400-beat bound and opens late or never on most kick tracks, probably because it is
  salience-gated: a bassline that repeats (exactly what the gate looks for) stops standing out from its own history.
- `layerKick` opens fewer patterns and is faster on the synthetic drum tracks (drums-150 0.6 s against 3.0 s), but much
  slower on real music (imyourgirl 9.0 s against 0.15 s, summer2000 21.6 s against 6.1 s, syncopationbass 7.2 s against
  1.7 s). Through the dancer's bump envelope it was slower still (115.1 s, measured with a temporary candidate that was not
  kept in the probe).
- So the dancer keeps `gateBass`. A combined gate (open on either) would sum the false opens past the bound, as
  `twoGates` already does (28 at 400 beats).

