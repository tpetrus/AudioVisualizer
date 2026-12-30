# Liquid Cat

Cats are a liquid. A glossy ginger cat sags into its own puddle on the bass, wobbles on the beat, and melts completely when
the music drops, wide-eyed, before it pours itself into another pose. Open it with `npm run dev` at `/lab?p=liquid-cat`.

## What to watch for

- **The melt.** At a drop, or shortly after a song change (the same rule as bass ink), the cat collapses into a puddle with
  only its startled face floating in it, then rises as a loaf, a sit, a stretch or a curl. It takes 2 seconds. A track with a
  breakdown and a drop shows it; a steady loop may never do so.
- **The sag.** With bass the body lowers and its base spreads; without it the cat stands up again.
- **The jiggle.** Each beat sends a wobble through the body, bigger with more bass. Head and tail follow a moment later.
- **The skin.** Hats run fine rings over the wet coat, never over the face or tail.
- Without music it breathes, sways, flicks its tail and blinks.

## Signal map

| Signal | What moves |
|---|---|
| `sub`, `bass` (the larger, smoothed) | sag, spread and puddle size |
| `beatPosition` | the jiggle on each beat, scaled by the bass; the tail tip, one swing every four beats |
| `hats` | ripples on the body |
| Shape change (drop or song change) | the melt and the next pose; eyes go wide |
| `time` | breath, idle sway, blinks |
| `flash` | backdrop brightness, up to 12 percent; nothing else changes it |

Kick, snare, lead and the build tension drive nothing here.

## Sliders

| Slider | Range | Default | Effect |
|---|---|---|---|
| Sag | 0 to 2 | 1 | sag, spread, puddle and jiggle together |
| Ripple | 0 to 2 | 1 | height of the hat ripples |
| Gloss | 0 to 2 | 1 | window reflections and rim light |

## Chosen values

| Slider | Value | Track |
|---|---|---|
| Sag | | |
| Ripple | | |
| Gloss | | |

## Verdict

_Promote, keep or delete, and why:_
