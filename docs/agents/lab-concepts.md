# Lab concepts

How to add or change a concept in the DEV-only visualizer lab (`/lab`, `app/features/visualizers-lab/`). Every concept
reacts to the same data as bass ink: the lab host runs bass ink's own reaction steps (`ReactionRig`,
`app/features/visualizers/shared/reactions/rig/`) and hands their result to the concept. A concept takes every
level and every kick from there. It may ease its own motion (a paw swinging back, a body settling), but it does not follow
bands or detect kicks itself.

## Add a concept
1. Copy `app/features/visualizers-lab/starter/` to `visualizers-lab/<your-id>/` and rename its files and exports.
2. Change the `id` (kebab-case, not the name of a landing visualizer) and the `label`.
3. Add the prototype to `LAB_PROTOTYPES` in `visualizers-lab/core/prototypes.ts`.
4. Add the label to `LAB_MARKERS` in `e2e/lab.spec.ts`, which checks that no lab code reaches the production build.

The page, the Focused and Flash intensity settings, the readout, the source reset and recording need nothing more.

Keep the starter's split: `<name>Signals.ts` turns the frame into plain numbers and never touches three.js, and
`<name>Prototype.ts` writes those numbers into the scene. The spec checks the numbers.

## What a concept gets
`update(signals, dtSeconds, frame)` runs once per frame. All three objects are reused: read them, never keep a copy in
state, and allocate nothing per frame. `frame` is optional in the type, so default it to `restingLabFrame(controls)`.

- `frame.reactions` (`ReactionSignals`, commented field by field in `rig/reactionSignals.ts`) is the only source of bass,
  kicks, mids, highs, detail, spectrum, section phase and the director's cue.
- `frame.settings` holds `focused` and `intensity`. Both are lab-wide and never rebuild the scene.
- `frame.glint` is the highs scaled by the intensity, for high-band light.
- `frame.reducedMotion` follows the visitor's preference live.
- `frame.params` are the concept's own slider values.
- `signals` (`HubSignals`) may be read for `time`, `beatPhase`, `barPhase`, `beatPosition`, `tempo`, `locked`,
  `snareStrength`, `snareAge`, `lead`, `leadHue`, `brightness`, `sectionCount`, `sectionAge` and `flash`. Do not read its
  `sub`, `bass`, `bassline`, `kickStrength`, `kickAge` or `hats`: they ignore the Focused setting and differ from bass
  ink's.

### What each mode supplies
| | Focused on (default) | Focused off |
|---|---|---|
| Kicks | the kick layer | the bass gate |
| Mid and high | the hub's layers | the tracker's onsets |
| `detail` | one level per texture layer | always 0 |
| `spectrum` | settles to 0 | one level per frequency column |
| Body swell | `swell` | `shellSwell` |

So fine motion driven by `detail` alone stops with Focused off, and motion driven by `spectrum` alone stops with it on.
The helpers in `core/labReactions.ts` handle this: `bodySwell`, `kickLevel`, `innerPulse`,
`fineMotion` and `liveliness`.

## What to drive with what
| Input | Helper | Good for |
|---|---|---|
| Bass swell | `bodySwell(frame)` | the main body: size, height, reach |
| Kick | `kickLevel(reactions, decay)` or `kickFired` | one discrete accent: a ring, a hop, a punch |
| Highs and detail | `fineMotion(reactions)` | small, quick motion |
| Highs as light | `frame.glint` | glints and sparkles |
| Core pulse | `innerPulse(reactions)` | a second, inner element |
| Section phase | `liveliness(reactions)`, or `reactions.phaseScale` (0.5, 0.75, 1, 0.5) | how big idle and beat motion is |
| Director's cue | `reactions.shape` | a change of scene on a drop or a song change |
| Snare, lead | `signals.snareStrength`, `signals.lead` | local accents of their own |

- `kickStrength` is held, not decayed. Use `kickLevel`, or fade it with `kickAge`.
- `kickCount` never falls. `kickStrength` and `kickAge` go back to rest when the source changes.
- `shape.transitionAge` is `SIGNAL_NEVER` until the first change. End a transition where the resting state is, so nothing
  jumps when it is over.

## Light and motion rules
- **Only `signals.flash` changes the light of the whole scene**: exposure, environment, background, fog, or any light or
  glow that covers a large part of the view. It is limited to 3 flashes per second and the host has already scaled it by
  the intensity, so do not scale it again. At intensity 0 it is 0.
- Kicks, the core pulse, the glow and the spectrum have no flash limit. They drive motion, size and small local light.
- Under reduced motion the detail is 0 and the core pulse is calmed for you. Hold whatever the spectrum drives, quick
  wobbles, and whole turns on a scene change.
- Anything a concept follows itself must decay to rest. When the source goes away every reaction returns to rest at once
  and the concept should settle within a few seconds, with calm idle motion left.

## Test it
Describe the concept once for `describeLabReactions` (`app/test/labReactions.ts`), as `starter/starterSignals.test.ts`
does. In both modes it checks that each of swell, kick, highs, section phase and cue alone moves an output by at least a
tenth of its range, that the forbidden hub fields change nothing, that only the flash moves the scene's light, that every
output settles after the music, and that spectrum-driven outputs hold under reduced motion.

It can only check what you tell it:
- Give each output its real range at the default sliders, and pick outputs that are seen, not a factor inside the maths.
- List every scene-wide light in `sceneLight`. A light left out is not checked.
- Name the high-band light in `glints` (it must rest at intensity 0) and the quick shakes in `wobbles` (reduced motion
  must hold them).
- Return every output that is seen from `read()`. One left out is not checked at all.
- Name an output in `keeps` only when it must not come back, such as the palette a scene change left on, and say why.

The prototype spec checks that the numbers reach the scene and that the scene frees everything (`app/test/labThree.ts`).

## Record it
`npm run debug:viz -- --dir <folder> --track <file> --viz <your-id> --headless` opens `/lab?p=<your-id>` and writes a CSV
with the hub's signals and the `lab.*` columns (`labTelemetry.ts`); add `--toggle Focused` for the full-spectrum mode. The
run fails on any page error and warns when the swell or the kicks never move. `npm run debug:repeat` compares recordings
of one track. See "Lab concepts" in `debug-harness.md`.

## Before you call it done
Watch it in `/lab` with a real track, with Focused on and off:
- A drop: the body follows the bass and the change of scene reads.
- A breakdown: it calms down but does not freeze.
- Hats only: something small still moves, also at Flash intensity 0.
- No source: calm idle.
- Beside bass ink on the same track: about as lively, and at the same moments.

A concept that graduates to its own page moves to `app/features/visualizers/<name>/` (see
`.agents/skills/add-visualizer/SKILL.md`), steps its own `ReactionRig` as `useBassInkScene.ts` does, and leaves
`LAB_PROTOTYPES`.
