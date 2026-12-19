# Pin wall energy: contracts

Frozen before the work started, from the plan in this folder (C1 to C5). The code side is `PinWallDriveFrame` in
`app/features/visualizers/pin-wall/pinWallTypes.ts`. `docs/plans/pin-wall/contracts.md` still holds for the wall's
geometry; only its "the camera never moves" is replaced by C3 here.

- **C1 drive:** `stepPinWallDrive(state, input, dt, out)` in `pinWallDrive.ts`. Pure and allocation-free. It is the only
  source of intensity, pace and moments; nothing else on the wall may derive its own.
- **C2 height budget:** `PinWall.update` adds, in order, the music at the intensity's gain, the shape and the shockwave in
  the headroom left, then the soft knee, which stays below 1.
- **C3 camera:** `cameraPose(pace, push, motion, aspect, extent, out)` in `pinWallCamera.ts`. Motion 0 is exactly
  `(0, 0, 32)`; hiding the edges costs at most 8 percent of zoom.
- **C4 enhanced look:** `update` takes the drive frame. Its bloom and apex light are slew-limited, and the apex light lives
  as long as the look.
- **C5 controls:** Intensity (Response) and Camera motion (Look), 0 to 1, default 1.

## Amended while building

- **The drop also needs the bass back near its level from before the cut** (`returnShare`). The slow average sinks through
  a long breakdown, so the planned ratio rule called stray low notes in fredagain2's second breakdown drops (at 65.8 s and
  77.1 s), and the spacing rule then swallowed the real one at 84.4 s.
- **The drop's fast follower is 0.15 s, not bass ink's 0.4 s**, and a kick counts for 0.35 s, so a drop lands within a beat.
- **A build-up raises the intensity** to at most 0.55 over 14 s. With the bass cut, the section level alone read every build
  as calm, so the wall could not climb toward the drop.
- **A shape quiets the music under it** by up to 45 percent (`SHAPE_DUCK`), or a loud peak hides its outline.
- **The frame also carries `momentSwell`**, the light envelope of a moment, so the wall and the enhanced look share one.
- **With no analyser the wall rests at calm.** There is no hub fallback.
