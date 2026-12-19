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

## Amended after the owner's first look (2026-12-19)

The owner liked the patterns and the heat, but the pins barely moved with the bass and the background looked empty and
always blue. On fredagain2's drop the bass push swung its whole range each beat while the mean pin height moved by 0.11.

- **The bass owns the travel:** half of it in a calm part and 70 percent at a peak (`BASS_SHARE`, `BASS_SHARE_PEAK`), and
  it throws the whole wall out within 0.07 s instead of running over it as a slow ring (`pinWallBassConfig.speed`).
- **The bass throws the shapes out:** while it plays they sink to `SHAPE_REST` between hits. Without it they stand still.
- **The reach is 15 pitches**, not 10.
- **Brightness does not follow the throw:** `PinWall.lift`, the wall's common height over its recent average, is taken off
  before anything is lit by height, and the beat pulse fades out between 165 and 180 BPM. Both keep the mean pin
  brightness within three swings a second (specs at 128, 180 and 200 BPM).
- **The plates are dark graphite with machined sockets and panel grooves, over a molten core** (`pinWallBacking.ts`) that
  heats and spreads with the intensity and swells with the bass, at most three times a second. This replaces the
  silver plates of `docs/plans/pin-wall/contracts.md`.
- **The fill light goes from neutral steel to deep red with the intensity.** It was a fixed blue.

## Amended after the owner's second look (2026-12-19)

The owner saw snares well and bass hardly, then suspected the bass was there but syncopated. Measured against the kicks
tapped for fredagain2, it was: the pins were furthest out 150 ms after a kick (165 to 200 ms live) and snapped back at
330 ms, while the wall was darkest at 100 ms and brightest at 250 ms, half a beat late. Taking the common height off the
shading (`lift`) dimmed the wall on the hit and lit it on the return, and heat trailed behind that.

- **C6 hits:** `pinWallHits.ts` is the only source of bass and snare hits. Pins, light, core and the enhanced look all read
  it, so they land on one frame. It replaces the bass ripple (`pinWallBass.ts`), `lift`, the tip flash and the beat pulse.
- **A bass hit is a rise of the low end or a hub kick; a snare is a hub snare that stands out.** The old pulse
  missed most labeled kicks of the house corpus mix.
- **The bass bursts from the apex, the snare snaps the rim in teeth and runs inward.** Both are thrown out within about
  0.07 s and eased back once, with no second movement between beats. A bass hit also stamps the current sculpture out
  (`SHAPE_STAMP`) in every part of a set, not only at a peak.
- **The hits share one flash cap, three a second (a kick and a clap within 0.07 s are one flash); a snare leaves the last slot to the bass.** A hit the cap refuses still
  moves the pins, unlit. Height shading and heat follow `shade`, the height without the hits, so an unlit hit cannot
  brighten the wall at any tempo.
- **Every other motion a hit starts ends inside its beat:** the zones' ripples and the enhanced rings run faster.
