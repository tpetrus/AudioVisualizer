# Tap-along tool

Dev-only command-line tool for making ground-truth beat files by tapping along to a local track. The debug tracks are
real songs with no beat annotations; tapped beats are the cheap ground truth. Nothing in `app/` changes: the tool
drives the dev server in a headed Chromium (like `npm run debug:viz`) and records Space key presses with the playback
position from `window.__vizTelemetry.playback()`.

## Calibrate once

A human taps a roughly constant time early or late and with some scatter. Measure both on a synthetic click track whose
beats are exactly known:

1. `npm run ground-truth -- <dir>` writes click tracks with `<name>.beats.json` beside them.
2. `npm run tap:beats -- --dir <dir> --track <click-track.wav> --calibrate`
3. Tap Space on every click until the track ends (Enter or Escape ends it early). At least 8 taps are needed.

This writes `<dir>/tap-calibration.json` (`{ offsetMs, noiseFloorMs, taps, track }`) and prints both numbers.
Recalibrate if your setup changes (another keyboard, another machine, another audio device).

## Tap a track

`npm run tap:beats -- --dir <dir> --track <song.mp3> [--viz <name>] [--force]`

Tap Space on each beat. Key auto-repeat is ignored, and taps closer than 120 ms to the previous kept tap are dropped as
double hits. At the end the tool subtracts the offset from every tap and writes `<dir>/<song>.beats.json` (a
`BeatSidecar` with `source: 'tapped'`). The tempo comes from `<song>.bpm` when present, otherwise from the median gap
between taps. An existing sidecar is never overwritten without `--force`. Without a calibration file the tool refuses
to run and tells you to calibrate first.

## Bass labels

`npm run tap:beats -- --dir <dir> --track <song.wav> --mode kick|bass|span --genre <genre> [--bpm N] [--from S] [--to S] [--snap] [--force]`

These modes write the tapped bass labels (contract C2, `source: 'tapped'`, `split: 'real'`) to `<dir>/<song>.bass.json`
instead of the beat sidecar. They need the same `tap-calibration.json` as the beats mode, and the calibrated offset is
removed from every key press. `--genre` is one of `house-techno`, `drum-and-bass`, `dubstep-bass`, `hiphop-trap`; it is
required unless the existing `.bass.json` already has one. The tempo is `--bpm`, else `<song>.bpm`, else the tempo of
`<song>.beats.json`, else the one already in the `.bass.json`.

| Mode   | Keys                                                                                                  | Writes                                              |
| ------ | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `kick` | Space on every kick                                                                                   | `kicks`                                             |
| `bass` | Space on every bass-note onset                                                                        | `notes` (onset and pitch)                           |
| `span` | K toggles a kick-absent span, B a bass-absent span; 1 groove, 2 breakdown, 3 build, 4 drop start a section | `kickAbsentSpans`, `bassAbsentSpans`, `sectionSpans` |

Enter or Escape ends a run early. A span still open at the end of the excerpt ends there; a section ends where the next
one starts or at the end of the excerpt. Spans are sorted, merged where they overlap and clipped to the excerpt.

**When a pass fails.** If the merged labels fail validation or the write fails, the key presses are saved to
`.debug-out/tap-along/<track>.<mode>.<ISO timestamp, : replaced by ->.json` and the path is printed, so the tapping is
not lost. The file holds the track name, mode, genre, tempo, excerpt, `snap`, the calibrated offset and noise floor, and
the raw key times in track seconds (the offset is removed when the pass is built). Redo the merge with
`npm run tap:beats -- --dir <dir> --replay <file> [--force]`: it needs no browser, playback or calibration file, and
runs the same code as the live run, so it writes the same `.bass.json` for the same events. Fix the cause first (for
example a missing genre in the file, or a broken existing `.bass.json`, or pass `--force`).

**Excerpts.** `--from` and `--to` (track seconds, default the whole track) set the excerpt. Playback always starts at 0
(there is no seek), so wait for the excerpt; labels outside it are dropped, never invented, and times stay in track
seconds.

**Merging.** Each run merges into an existing `<song>.bass.json`: it replaces only the field family of its mode, and only
inside the excerpt range, so kick, bass and span passes can be done separately and an excerpt can be re-tapped. A file
that is not a tapped label is refused; `--force` ignores the existing file and starts afresh. The text is produced by
the byte-stable writer and validated before it touches the disk. There is no envelope and no recipe hash.

**Snapping (`kick --snap`).** Offline, from the WAV, the tool finds the onsets of the energy below 150 Hz and moves each
calibrated tap to the nearest one within 3 times your tap-noise floor (at least 20 ms, at most 60 ms). A tap with no
onset in reach stays where it is, and the run prints how many snapped. Needs a WAV track.

**Bass notes.** Bass-note taps are optional (an empty `notes` is valid). C2 forbids a pitch of 0, so the pitch of each
note is estimated offline (autocorrelation of the low-passed audio in the 150 ms after the attack, 30 to 250 Hz), and a
note whose pitch is not clear is skipped; the run prints how many were. Needs a WAV track.

**How many to tap.** The real-split scorecard needs at least one 60 to 90 s excerpt per genre (decision D27), for example
`fredagain1.wav` and `fredagain2.wav` for `house-techno`. Tap kicks first, then spans, then (optionally) notes.

**Committed byte for byte.** Unlike the audio, a tapped `.bass.json` is committed: it cannot be recreated, so
`.gitattributes` keeps its bytes and `npm run scorecard:check` compares its hash with the baseline. Re-tapping an
excerpt therefore changes the baseline; do it deliberately.

## What the two numbers mean

- **Offset** (`tapOffsetMs`): the median of tap time minus true beat time, in ms. Negative means you tap early. It is
  constant, so it is removed from every tap.
- **Tap-noise floor** (`tapNoiseFloorMs`): the standard deviation of the errors after removing the offset. It cannot be
  removed. Any figure measured against tapped beats (beat error, onset alignment) is only meaningful beyond this
  floor, so quote it beside every such figure: a median error of 25 ms against a 20 ms floor says little.

## Privacy

Audio files stay local and are not committed. Tapped `.beats.json` and `.bass.json` sidecars are committed byte for
byte (see "Bass labels").

The interactive flow (a person tapping in a headed browser) is not covered by automated tests; the pure parts (argument
parsing, tap clean-up, calibration maths, sidecar assembly) are.
