# Yarn Chase (lab concept 3)

A long red thread dances across a teal room, and a big black cat in front of a round evening window cannot leave it
alone. Open `/lab?p=yarn-chase` in `npm run dev`.

## What to watch for

- The paw hovers under the thread, follows it and taps it on every beat, with or without kicks.
- On a kick the paw swipes up and left, and a dent runs outward along the thread from where it hit.
- In a build the thread knots into loops, the pupils go round, and the cat crouches and wiggles before pouncing.
- At a drop or a song change the thread winds into a ball that hops on the beat while the cat stares, then unravels.

## Signal map

| Signal | What moves |
| --- | --- |
| `sub`, `bass` | Height of the big slow waves in the thread; pupils widen a little |
| `beatPosition` | Wave travel, paw tap, ball hop and roll, head bob, the wiggle's shake |
| `hats` | Fine jitter in the thread, ear twitches, whiskers |
| `kickStrength`, `kickAge` | Paw swipe and the dent in the thread |
| `shape.cue.tension` | Tangle, round pupils, crouch and shoulder wiggle |
| `shape.transitionAge` | The thread winds into the ball (0.8 s), holds (1.2 s) and unravels (2.5 s) |
| `flash` | A gentle lift of the backdrop; nothing else changes brightness |
| `time` | Blinks, slow head tilt and ear drift |

## Sliders

| Slider | Range | Default | What it does |
| --- | --- | --- | --- |
| Wave | 0 to 2, step 0.05 | 1 | How far bass throws the thread |
| Jitter | 0 to 2, step 0.05 | 1 | How much hats shake it |
| Tangle | 0 to 2, step 0.05 | 1 | How knotted a build makes it |

## Chosen values

| Slider | Value | Track it was chosen on |
| --- | --- | --- |
|  |  |  |

## Verdict

