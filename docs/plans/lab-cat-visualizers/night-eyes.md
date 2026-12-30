# Night Eyes

A night garden full of cats: moonlit eared heads with glowing eyes, a few large ones near and many small ones far.
Open `/lab?p=night-eyes`. Code: `app/features/visualizers-lab/night-eyes/`.

## What to watch for

- Pupils open from thin slits to nearly round as the low end rises. The iris brightens and the lids open a little to
  make up for most of it, so the crowd should never pulse like one lamp. The brightest irises clip, so at full bass the
  drawn iris light is about a fifth lower than in a quiet part (it would be half without the compensation).
- A blink wave crosses the crowd from left to right once per beat. No more than a quarter of the pairs are ever closed.
- The large amber cat at the front left always blinks late, slowly, every other beat.
- At a drop or a song change every pair turns to the camera, holds for about two seconds and drifts away again. The late
  cat turns a second after everyone else. Try a track with a breakdown and drop.
- A few heads bob on a kick, and a few ears twitch with the hats. Silence still has wandering eyes and blinks.

## Signal map

| Signal | What moves |
| --- | --- |
| `max(sub, bass)` | Pupil width (and iris brightness to compensate) |
| `beatPosition` | The blink wave |
| Shape change (drop or song change) | Every gaze and head tilt to the camera, heads rise, blinks pause |
| `kickStrength` | A small head bob for about a third of the cats |
| `hats` | Ear twitches for some cats |
| `flash` | A slight lift of the sky |
| `time` | Gaze wander, idle ear twitches, camera drift |

## Sliders

| Slider | Range | Default | What it does |
| --- | --- | --- | --- |
| Cats | 12 to 48 (24 on a software renderer) | 28 | How many cats are out |
| Pupil reach | 0 to 1.5 | 1 | How far the bass opens the pupils; 0 keeps slits |
| Blink amount | 0 to 1.5 | 1 | 0 is no blinks, below 1 only squints, above 1 more cats join each wave |

## Chosen values

| Slider | Value | Track |
| --- | --- | --- |
|  |  |  |

## Verdict

