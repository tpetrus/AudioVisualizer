# Pin wall depth, energy and visual impact
> wf-plan plan `pin-wall-depth-energy` revision 1 | status **final** | lane full | risk R2 | base 017a35aaa94b | updated 2026-12-18T19:53:32.970Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Problem

The shipped pin wall looks good but feels flat and does not follow how intense the music is. Its zones follow hub bands scaled to their own recent peak and measured mostly as a swing around a 1.2 s average, so a sustained loud chorus and a quiet verse drive it almost equally. The bass ripple owns at most 30 percent of pin travel, the key light is constant, pins stay steel grey apart from a lead contour and tip flashes, and the camera never moves, so there is no parallax. Enhanced mode, which the owner mostly watches, inherits all of this.

**Users:** Visitors who open Pin Wall with an audio source, in standard or enhanced mode; The repo owner, who tunes it on real tracks and mostly watches enhanced mode

**Evidence:**
- pinWallZones.ts: DRIVE_LEVEL 0.3, DRIVE_SWING 2.6 around ZONE_SLOW_SECONDS 1.2; its comment says the hub scales each band by its running peak
- pinWallScene.ts: BASS_SHARE 0.3; key light set to the constant KEY_BASE
- pinWallColors.ts: steel base 0.3 + 0.6h, lead contour, tip flash only
- usePinWallScene.ts: camera fixed at (0, 0, 32), fov 50
- User request and answers in this session

## Goals

- Make the whole scene scale with musical intensity: calm parts look calm, drops and loud choruses look huge (pin travel, light, colour and camera together)
- Make depth read at all times through parallax, moving light and stronger relief
- Add visual flair: raking light and shadow, glow and colour, shockwaves and patterns, and shapes pressed out of the pins at big moments
- Keep the steel funnel character: colour spreads through the steel as intensity rises
- Put movement, intensity, colour and camera in both modes; keep the heavier bloom, shadow and light effects in enhanced mode

## Non-goals

- Manual orbit, zoom or any pointer-driven camera
- Keeping the old look behind a toggle
- Changing the audio hub, rhythm tracker, automatic gain or sectionEnergy tuning for other visualizers
- Upgrading three.js or adding runtime dependencies
- Changing other visualizers or the lab

## Success metrics

- On a replayed track with a clear breakdown and drop, mean pin extension in the peak section is at least twice that of the calm section
- Owner sign-off in npm run dev, enhanced mode, on at least three real tracks of different genres
- Full tier holds the display rate on the owner's machine, with no slow-frames notice in enhanced mode
- All CI gates green, with any budget change justified in the PR

## Constraints

- Branch from origin/main (pin wall shipped in PR 241, v0.66.0); the current checkout is on an unrelated bass-ink branch, so use a new worktree with its own npm ci and no links
- three.js r186 pinned; addons from three/addons only
- Logic outside React; no per-frame allocation; per-frame values read through refs; named exports; 95 percent coverage
- Scene-wide brightness jumps only through the shared flash cap of 3 per second; intensity-driven brightness must change slowly
- prefers-reduced-motion is honoured
- Total JS 456 kB and Entry JS 133 kB budgets; enhanced code stays in its lazy chunk
- Wall edges must never show, at any camera pose and supported aspect

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | the committed section feature fixtures (fredagain1 and fredagain2) and a synthetic calm-to-dense input, at default settings | they are replayed through the pin wall's drive and height path, soft knee included | intensity settles below 0.35 in calm sections and above 0.75 in peaks, mean pin extension at the peak is at least twice that of the calm section, and the synthetic input at +6 dB or -6 dB without clipping settles within 0.15 |
| AC2 | a steady loud section lasting 20 seconds | the wall renders it | intensity stays high throughout instead of decaying to the calm level, and pins still rise and fall on individual hits rather than staying pinned at full height |
| AC3 | music is playing in either mode | intensity goes from low to high | colour spreads from steel at low intensity to saturated heat colour on raised pins at high intensity, and the key light's direction and strength change smoothly with no step larger than the flash cap allows |
| AC4 | any supported aspect ratio, Depth value and intensity | the camera drifts and pushes in automatically | a unit test over the extremes of the camera's motion at 9:16, 16:9 and 21:9 and Depth 0 and 32 shows every frustum corner and edge-midpoint ray meets the plates, the zoom needed to hide the edges stays at or under 8 percent, pointer and wheel input never move the camera, and Camera motion 0 gives exactly today's pose |
| AC5 | a DJ-style set moving through warm-up, build-up, peak and cool-down | the section phase, energy and tempo change | the wall's overall pace (wave travel, light sweep, camera drift, shape morphing) follows the same shared drive as bass ink's hyperspeed: slow in warm-up and cool-down, climbing in the build-up, fastest at the peak; a drop launches a full-strength moment (apex-to-rim shockwave, shape, camera push) within one beat when it follows a clear bass cut, and when the track enters its peak otherwise; while the peak lasts, smaller moments recur at a spacing set by the shared pace; moments never overlap |
| AC6 | the set is at its peak, or close to it late in a build-up | shapes are showing | the pins press out geometric sculptures (starburst, spiral, diamond, rings) that morph at the shared pace and blend back into the music-driven field without a height jump (no pin target changes by more than the spring can follow in one frame), and shapes are absent in warm-up and cool-down |
| AC7 | enhanced graphics is on | intensity rises | the look's bloom strength, tip glow and apex light values rise with it, the shadow camera still covers the whole wall at the extremes of the key light's sweep, and toggling enhanced off restores the standard look and frees every enhanced resource |
| AC8 | prefers-reduced-motion is set | the wall runs in either mode | camera motion is off, shockwaves, shape moments and flashes are damped, and the wall still follows intensity through height and colour |
| AC9 | silence, source loss, a song change, a pause of over 3 seconds, or opening the page mid-song | it happens | the wall settles to calm on silence or source loss, the intensity re-ranges after a song change without a reload, and none of these launches a moment by itself; nor does a track that hovers between peak and cool-down launch moments faster than the minimum spacing |
| AC10 | the finished branch | format, lint, typecheck, coverage, build, size, lighthouse and e2e run | all pass, the updated visual baselines and landing card image are committed, and the per-frame update allocates nothing |
| AC11 | full-strength kicks at 180 BPM with Intensity at 1 in a peak | a unit test runs the colour path for 10 seconds | the frame-mean pin brightness makes no more than 3 swings of 10 percent or more in any one second, and bloom, key light and apex light strengths are slew-limited |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | What should change with intensity? | The whole scene: pin depth, light, colour and camera together | user | Round 1 |
| D2 | Replace or toggle? | Replace the current look | user | Round 1 |
| D3 | Camera | Automatic subtle drift and push-in with no orbit, with the edges always hidden | user | Round 2, after correcting the manual-orbit wording. How the edges are hidden is D13 |
| D4 | Which flair? | Light and shadow, glow and colour, shockwaves and patterns, and shapes in the pins | user | Round 1 |
| D5 | Which mode gets what? | Movement, intensity, colour and camera in both; heavy bloom, shadow and light effects only in enhanced | user | Round 2; the owner mostly watches enhanced |
| D6 | Colour | Steel that heats up with intensity | user | Round 2 |
| D7 | What is the baseline? | Pin wall as shipped on origin/main by PR 241, not the lab prototype | repo-fact | spinning-vortex-enhance worktree log: Merge origin/main (pin wall, #241) |
| D8 | What shapes? | Geometric sculptures that morph with the music; no artwork files | user | Round 3 |
| D9 | How often do big moments happen? | Tuned to the DJ set, driven the way bass ink drives its hyperspeed speed: energy, tempo and section phase, with no fixed bar schedule | user | Round 3, custom answer |
| D10 | How is D9 built? | Reuse createSectionEnergyTracker with stepAuroraDrive and auroraDriftRate from visualizers/shared/auroraDrift.ts. They set a continuous pace. A drop or peak entry launches a full moment, and while the peak lasts smaller moments recur after a fixed amount of pace has passed, so a faster, louder peak brings them more often | planner assumption (confirm) | Reading of the custom answer. Spinning Vortex already shares this drive (spinningVortexIntensity.ts, spinningVortexTravel.ts), and both exist on main |
| D11 | New settings | Two sliders in both modes: Intensity and Camera motion. Camera motion 0 gives a still camera | user | Round 3 |
| D12 | Is the framing confirmed? | Yes, as written | user | Full-lane checkpoint |
| D13 | How do the edges stay hidden while the camera moves? | The camera pivots around the center of the rim plane, and its distance is solved per pose so its view never leaves the existing wall extent. Drift angle is capped so this costs at most 8 percent zoom. No extra pins and no cap change. This replaces the slightly larger wall mentioned in the camera question | planner assumption (confirm) | Pivoting on the rim plane keeps the rim nearly still while the deep apex shifts most, which is the parallax we want. It refines D3, which assumed extra overscan |
| D14 | Intensity slider meaning and default | 0 to 1, default 1 like every other pin wall slider. It sets how much the wall follows intensity: at 0 the drive holds a fixed medium level, at 1 it uses the full calm-to-peak range | planner assumption (confirm) | Matches the owner's every-slider-at-maximum choice in pinWallControls.ts |
| D15 | Where does the intensity code live? | In the pin-wall folder, following spinningVortexIntensity.ts, importing only rhythm/sectionEnergy and visualizers/shared | planner assumption (confirm) | Visualizers do not import each other, and spinning vortex has an open branch, so extracting a shared module now would cause conflicts. A later refactor can merge the copies |
| D16 | How does it ship? | One PR, feat(pin-wall), from a new worktree branched off origin/main | planner assumption (confirm) | The look is tuned as a whole, and a half-changed look should not deploy |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | Copy Spinning Vortex's intensity pattern into pin-wall, then scale the existing zone, light, colour and camera code by that one 0..1 value, with a shared-drive moment machine adding a shockwave and precomputed-polar shapes to the existing profile and per-pin loop. | 5 | 3 | 4 | 3 | 4 | yes | 3.9 |
| O2 | robust | One pure, allocation-free pin-wall drive (intensity + shared pace + peak-edge moment state machine) feeds small pure modules for travel, light, colour, camera, shockwave and shapes, with the camera envelope proven by a fit test and only heavy effects in the lazy chunk. | 4 | 4 | 3 | 4 | 4 | yes | 3.8 |
| O3 | experience | Shape the viewer's arc of calm, tension, release and afterglow: a fast anticipation channel makes the drop land on the beat while the slow section drive sets pace, with the same pose and colour rules in both modes. | 4 | 3 | 2 | 5 | 4 | yes | 3.5 |
| **O4** (chosen) | hybrid | One pure drive (intensity, set phase, shared pace, drop cue, moment envelope) conducts pin travel, heat, light, camera, shockwaves and shapes in both modes; enhanced adds intensity-scaled bloom, raking shadows and an apex light. Sources: O2's pure modules and state machine, O3's fast drop path and afterglow, O1's reuse of the existing profile and per-pin loop. | 5 | 4 | 2 | 5 | 4 | yes | 4.05 |

## Decision

**O4**: One pure drive (intensity, set phase, shared pace, drop cue, moment envelope) conducts pin travel, heat, light, camera, shockwaves and shapes in both modes; enhanced adds intensity-scaled bloom, raking shadows and an apex light. Sources: O2's pure modules and state machine, O3's fast drop path and afterglow, O1's reuse of the existing profile and per-pin loop.

The flat feeling comes from many outputs ignoring one missing input, so a single tested drive that conducts all of them fixes the cause. O4 keeps O2's testability, gains O3's on-time drops and cooling afterglow, and avoids the pin-cap risk the other three carry by moving the camera closer as it drifts. O1 is cheaper, but its drop lands late and its colour follows raw height, which can strobe.

**Approach:**
- Drive: pin wall gets its own analyser node with spinning vortex's settings, reads absolute bass, mid and high levels, and steps the section energy tracker and the shared aurora drive. Output each frame: intensity, phase, pace and a moment envelope
- Drop on time: a pure detector with bass ink's set director thresholds, on a fast-to-slow ratio of the absolute bass level, feeds the tracker's existing drop input, which enters the peak at once. Otherwise the ordinary edge into the peak launches the moment
- Travel: gain = lerp(0.3, 1, smoothstep(0.35, 0.8, level)), so calm is shallow and peaks are deep; the bass share grows from 0.3 to 0.4 and a soft knee replaces the hard clamp so a loud chorus still shows hits
- Heat: each pin keeps a heat value that follows its height times intensity, rising over about 0.3 s and cooling over about 1 s, colouring steel through deep red and orange to white-hot. Single hits cannot strobe it
- Light: the key light's direction sweeps at the shared pace within a raking range and its strength follows the slow intensity; fast brightness stays on the capped flash
- Camera: a slow Lissajous drift plus a push on moments, pivoting on the rim plane at a distance solved per pose so the view stays inside the wall
- Moments: a drop or peak entry launches a full shockwave, camera push and shape; smaller ones recur through the peak at the shared pace; none in warm-up and cool-down
- Enhanced: bloom, tip glow tinted by heat, moving shadows and a warm light at the funnel's apex, all scaled by the same drive

## Design

Each frame the scene hook reads its own analyser node and the rhythm state, then steps pinWallDrive, which writes one preallocated drive frame: intensity, section phase, pace phase, moment envelope, shape weight and index. PinWall.update uses it to scale the zone and bass motion, add the shockwave and shape heights, advance per-pin heat and aim the key light. The hook sets the camera from the pure cameraPose function. The lazy enhanced look receives the same frame and scales its bloom, glow and apex light from it; its shadows follow the moving key light. Drive rates come from the shared aurora drive, so the pace matches bass ink's hyperspeed.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| pinWallDrive | Pure. Section energy tracker, shared aurora drive, drop detector, slew-limited intensity, pace accumulator, moment state machine, reset on source loss | app/features/visualizers/pin-wall/pinWallDrive.ts |
| pinWallLevels | Analyser settings and absolute bass, mid and high levels from the byte spectrum, using shared/bandLevels | app/features/visualizers/pin-wall/pinWallLevels.ts |
| pinWallShapes | Pure starburst, spiral, diamond and ring height fields from the grid's cached r, theta, u; evaluated only while the shape weight is above 0 | app/features/visualizers/pin-wall/pinWallShapes.ts |
| pinWallCamera | Pure pose from pace phase, push and Camera motion, with the distance that keeps the view inside the wall extent | app/features/visualizers/pin-wall/pinWallCamera.ts |
| pinWallField, pinWallZones, pinWallScene | Intensity gain, growing bass share, soft knee, shockwave and shape terms, heat array, key light sweep | app/features/visualizers/pin-wall/ |
| pinWallColors | Steel-to-hot ramp from per-pin heat, keeping the lead contour and tip flash | app/features/visualizers/pin-wall/pinWallColors.ts |
| pinWallEnhanced | Bloom and glow scaled by intensity, heat-tinted glow, apex light, shadows that follow the key light | app/features/visualizers/pin-wall/enhanced/ |
| PinWallPage, usePinWallScene, pinWallControls | Request the analyser and rhythm tracker, wire the drive, add the two sliders, extend the telemetry probe | app/features/visualizers/pin-wall/ |

### Contracts (freeze before dependent work)

- **C1 PinWallDriveFrame** (type and pure function): stepPinWallDrive(state, input, dt, out), allocation-free. Input: absolute levels or null, bass presence, bandOnsets, songChangeCount, bpm, tempoConfidence, the Intensity setting, reducedMotion. Output: intensity 0..1 (smoothstep(0.35, 0.8, level), slew-limited), phase, pace (accumulated auroraDriftRate, held while there is no sound), momentAge, momentStrength, shapeWeight, shapeIndex, shapeBlend, push. Intensity setting blends toward a fixed 0.6. Drop detector, starting from bass ink's director values: followers of the absolute bass level give a fast-to-slow ratio; a cut is a ratio at or under 0.7 for 1 s or 0.85 for 3 s; a drop is the ratio back at 1.05 or more, at least 0.4 above the cut's minimum, with bandOnsets[0] at 0.4 or more, within 40 s of the cut. Launch rules: no launch in the first 8 s of sound after mount, source change or a silence of 3 s; peak entry without a drop cue must come from build-up; launches are at least 8 s apart; peak repeats come after a set amount of pace, about 20 to 30 s at full pace, at 0.6 strength. All fields exist from S1; moment fields stay at rest until S5
- **C2 PinWall.update** (class method): update takes the drive frame in addition to today's inputs, and PinWallLike changes with it in S1. Height budget, in order: music = gain * ((1 - bassShare) * spring height + bassShare * bass ripple), with bassShare 0.3 rising to 0.4; then shape and shockwave are added in the headroom left under the knee, after the bass split, so a peak never shrinks them; then the soft knee, which never exceeds 1. Shape and shockwave are smooth envelopes applied after the springs, so they do not depend on Stiffness; shape weight ramps over at least 1 s. Per-pin heat lives in a preallocated array, remapped on relayout
- **C3 cameraPose** (pure function): cameraPose(pace, push, motion, aspect, extent, out) writes a position and a target. Target: center of the plates' rim plane. The drift angle is capped, about 4 degrees at 21:9, so hiding the edges needs at most 8 percent zoom; the distance is solved exactly per pose so every frustum corner and edge-midpoint ray meets the rim plane inside the extent. The moment push moves further in. motion 0 or reduced motion returns (0, 0, 32) looking straight ahead
- **C4 PinWallEnhancedApi.update** (class interface): update also takes the drive frame. Bloom strength, tip glow and the apex light scale with intensity and momentStrength, all slew-limited. The apex light is created with the look at intensity 0 and kept until dispose, so the light count changes only on toggle. The key light's sweep range is bounded so the fitted shadow camera always covers the wall
- **C5 Controls** (UI): intensity (section Response) and cameraMotion (section Look), both 0 to 1, step 0.05, default 1, in both control tables

### Data

No persistent data beyond the existing control values. The scene holds one extra Float32Array for heat and one byte-spectrum buffer, rebuilt only when the analyser changes.

### UX

In a calm part the wall is shallow, cool steel, with slow light and a barely drifting camera. A build-up deepens the pins, warms the raised tips and quickens the pace. The drop sends a shockwave from the apex, pushes the camera in and presses out a sculpture; the peak keeps shapes morphing at the set's pace. Afterwards the pins cool. Two new sliders, Intensity and Camera motion.

### Accessibility

Under prefers-reduced-motion the camera stays still, and shockwaves, shapes and flashes are scaled by the existing 0.35 damping. Heat and light change slowly; fast brightness changes stay on the shared flash cap of 3 per second. Camera motion 0 gives everyone a still view.

### Security and privacy

Client-side only. No new data, storage or network use.

### Observability

The DEV telemetry probe gains intensity, phase, pace, moment, shapeWeight and camera offset columns, so debug:viz recordings show calm against peak and when moments land.

### Rollout and rollback

One feat(pin-wall) PR from a new worktree off origin/main, with its own npm ci. Check the Cloudflare preview on the owner's machine before merging. Roll back by reverting the merge or with the Cloudflare rollback; nothing persists that would need migrating.

## Test strategy

- **Unit:** Drive: the committed section feature fixtures fredagain1 and fredagain2 plus synthetic calm, build, drop, bass-less and flapping inputs; gain invariance at +-6 dB; a 20 s sustained peak; drop within one beat of the bass return; no launch on a mid-song mount, a 3 s gap or a song change; minimum spacing; repeats follow pace. Travel: peak to calm mean extension at least 2 to 1 with the knee in the path; hits still visible in a steady loud section, at Stiffness 80 and 600. Camera: a real PerspectiveCamera over the pose envelope at 9:16, 16:9 and 21:9, Depth 0 and 32. Shapes: bounded and continuous across morphs. Brightness: the AC11 swing count. Update the specs that pin today's behaviour: pinWallSignals.test.ts and pinWallScene.test.ts for the key light (S3), pinWallLayout.test.ts and usePinWallScene.test.ts for the camera (S4).
- **Integration:** usePinWallScene: analyser appears, changes and disappears; pointer and wheel do not move the camera; Camera motion 0 and reduced motion keep it still; unmount frees everything under StrictMode. Enhanced: dispose removes the apex light and restores all shared state.
- **End-to-end:** The corner and visual specs set Camera motion to 0 so screenshots do not depend on time; edge coverage while moving is proven by the unit test. The pace holds still without sound. No console or shader errors when toggling enhanced.
- **Manual:** debug:viz --viz pin-wall recordings before and after on at least three local tracks, one of them a DJ-style set with a breakdown and drop; owner review in enhanced mode, then standard.
- **Non-functional:** Record Total JS, Entry JS and full-tier frame time in S1, then compare after S3, S5 and S6; no per-frame allocation in the new modules.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | The drop detector misses or misfires on tracks without a clear bass cut, such as rock or acoustic music, so the first moment lands a few seconds into the peak | medium | medium | Peak entry is the fallback, launches have a grace period and minimum spacing, and fixtures plus recordings of several genres set the thresholds |
| K2 | Heat, bloom and the apex light wash out the relief, as an earlier enhanced version did | medium | high | Raise one effect at a time, cap combined brightness, and compare frames at calm and peak before the card is taken |
| K3 | A moving camera shows the wall's edge at an extreme aspect | low | high | The distance is derived from the extent, and a unit test covers the full envelope |
| K4 | Heat colours or repeated flashes cause discomfort | low | high | Heat rises over about 0.3 s and cools over about 1 s, AC11 bounds brightness swings in a unit test, fast light stays on the flash cap, and reduced motion damps all of it |
| K5 | Extra per-pin work or shadow changes lower the frame rate | medium | medium | Shapes are evaluated only while visible; frame time is compared after S3, S5 and S6; the low tier keeps shadows off |
| K6 | The total JS budget is exceeded | medium | low | Run the size check at the end of each slice; raise the limit only with the reason in the PR |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | The drive: intensity, phase, pace and drops: Create the worktree; record today's telemetry on the test tracks, bundle sizes and frame time as baselines. Add pinWallLevels and the full C1 drive with the drop detector tested and moment fields at rest, change PinWallLike, request the analyser and rhythm tracker in the page, and report the drive through telemetry. No visible change yet. |  | AC1, AC9 | C1, C2 | R2 | M | app/features/visualizers/pin-wall/pinWallLevels.ts, app/features/visualizers/pin-wall/pinWallDrive.ts, app/features/visualizers/pin-wall/pinWallTypes.ts, app/features/visualizers/pin-wall/PinWallPage.tsx, app/features/visualizers/pin-wall/usePinWallScene.ts |
| S2 | Pin travel follows intensity: Scale zones and bass by the drive, grow the bass share at the peak, replace the hard clamp with a soft knee, and add the Intensity slider. Compare telemetry with the baseline. | S1 | AC1, AC2 | C2, C5 | R2 | M | app/features/visualizers/pin-wall/pinWallScene.ts, app/features/visualizers/pin-wall/pinWallField.ts, app/features/visualizers/pin-wall/pinWallZones.ts, app/features/visualizers/pin-wall/pinWallControls.ts |
| S3 | Heat and moving light: Add per-pin heat with cooling, the steel-to-hot colour ramp and the key light's sweep and strength, in both modes. Update the specs that assert a constant key light, and compare frame time. | S2 | AC3, AC11 | C2 | R2 | M | app/features/visualizers/pin-wall/pinWallColors.ts, app/features/visualizers/pin-wall/pinWallSignals.ts, app/features/visualizers/pin-wall/pinWallSignals.test.ts, app/features/visualizers/pin-wall/pinWallScene.ts, app/features/visualizers/pin-wall/pinWallScene.test.ts |
| S4 | Camera drift and push: Add cameraPose, wire it into the hook, add the Camera motion slider, prove edge coverage over the whole motion envelope, and update the fixed-camera specs. The corner and visual e2e specs set Camera motion to 0. | S1 | AC4, AC8 | C3, C5 | R2 | M | app/features/visualizers/pin-wall/pinWallCamera.ts, app/features/visualizers/pin-wall/usePinWallScene.ts, app/features/visualizers/pin-wall/usePinWallScene.test.ts, app/features/visualizers/pin-wall/pinWallLayout.test.ts, app/features/visualizers/pin-wall/pinWallControls.ts, e2e/pin-wall.spec.ts |
| S5 | Big moments: shockwave and shapes: Fill in C1's moment fields: launch on drops and peak entries, repeat at the shared pace through the peak, and draw the shockwave, shapes and camera push. Damp them under reduced motion and compare frame time. | S2, S4 | AC5, AC6, AC8, AC9 | C1, C2 | R2 | M | app/features/visualizers/pin-wall/pinWallShapes.ts, app/features/visualizers/pin-wall/pinWallDrive.ts, app/features/visualizers/pin-wall/pinWallScene.ts |
| S6 | Enhanced look follows the drive: Scale bloom and glow with intensity, tint the glow with heat, add the apex light, fit shadows to the moving key light, and confirm everything is freed on toggle-off. | S3, S5 | AC7, AC8, AC11 | C4 | R2 | M | app/features/visualizers/pin-wall/enhanced/pinWallEnhanced.ts, app/features/visualizers/pin-wall/enhanced/pinWallEnhancedConfig.ts, app/features/visualizers/pin-wall/pinWallTypes.ts |
| S7 | Tune, card, baselines and PR: Tune on real tracks with the owner, measure frame time, update the docs, retake the landing card, regenerate visual baselines and pass every gate. | S6 | AC10 |  | R1 | M | scripts/card-images/recipes.ts, public/visualization-images/pin-wall.png, docs/agents/architecture.md, e2e/pin-wall.spec.ts |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | Final heat palette and how strong the drop should feel, judged on real tracks | repo owner, during S7 | no |
| Q2 | Merge the three copies of the spectrum-level helpers into visualizers/shared once the spinning vortex branch lands | repo owner, separate refactor | no |

## Critic pre-mortem

Passes: 1. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | high | D10 (planner-assumption) turns the user's answer to 'how often should the biggest moments happen' ('tuned to the DJ set, and work like bass-ink already does for the speed of the hyperspeed effect') into one discrete launch per rising edge into the peak phase (AC5, C1). Bass ink's speed is a continuous rate that follows energy, tempo and phase (auroraDriftRate in visualizers/shared/auroraDrift.ts). The user asked for a rate that is tuned to the set. The plan gives a rate of one per peak entry. A peak can last minutes, so the wall would show one big moment and then nothing. O3 had a cooldown scaled by auroraDriftRate and the chosen O4 dropped it. The user confirmed D12 'as written', but the framing did not mention this reading. | Changed D10, AC5 and C1: drops and peak entries launch a full moment, and smaller moments recur through the peak at a spacing set by the shared pace, as bass ink's speed follows the set. Flagged to the user as an assumption to confirm. |
| F2 | high | The drop detector (O4 approach, K1, C1 'drop cue') is only a sentence and is not specified. Bass ink's cue is not a small detector. It is setDirector.ts: energy.ratio surge and dip holds (surgeSeconds, dipSeconds, softDip), build tension, dropRatio, dropRise and bandOnsets[0] >= dropKickLevel. The brief says the cue source was not traced. The pin wall has none of these inputs: no energy ratio, no director state. The tracker's drop input (sectionEnergy.ts:311) only promotes to peak at once if instant >= dropMinLevel (0.5). It does not detect drops. The kick is read through bassFrame.gateInput, and bassTracker drops kicks while presenceWeight(presence) < BASS_GATE_MIN_WEIGHT 0.25, so the first kick after a long cut can be lost until presence recovers. Presence is share-of-music over a 40 s decaying reference. A reduced rather than removed bass, or a track with no bass line (rock, acoustic), never registers a cut. The fallback edge is late: the level rises with tau 1.5 s, needs level >= 0.6 (peakEnter), and a 2 s dwell applies. The unit test 'drop within one beat of the bass return' is therefore only provable on synthetic input, with thresholds that do not exist yet. | Changed C1: the detector's inputs, thresholds, hold times, kick requirement and timeout are written down, starting from bass ink's director values. It reads the absolute bass level, so presence gating cannot hide the first kick. AC5 promises one-beat timing only after a clear bass cut; peak entry is the stated fallback. Tested on committed fixtures and a bass-less input. |
| F3 | high | The moment trigger breaks AC9 and AC5 on cases the tracker makes common. (a) Mounting mid-song: the tracker seeds phase 0 on the first loud frame (sectionEnergy.ts seed) and then climbs to peak within a few seconds, which is a rising edge seen after mount. 'No moment in the first seconds' in C1 is unquantified and cannot tell this from a real build-to-peak. (b) Any silence over 3 s (silenceSeconds) resets the tracker, so hasPeaked and the phase are lost. A pause or a gap between two tracks in a set then yields a fresh edge and a moment. (c) A loud steady track sits between peakExit 0.45 and peakEnter 0.6 with a 2 s dwell, so peak and cool-down can alternate and re-fire. 'Moments never overlap' only prevents overlap. There is no minimum spacing in C1 or the ACs, although K1 mentions one. | Changed C1 and AC9: 8 s grace after mount, source change or silence; peak entry must follow build-up or a drop cue; at least 8 s between launches. Mid-song mount, gap and flapping cases are in the unit tests. |
| F4 | high | AC1's headline target (peak extension >= 2x calm) rests on an undefined mapping from tracker level to travel gain. The tracker level mixes 0.5 normalized energy, 0.3 hub bass presence and 0.2 onset density (sectionEnergy.ts:274-280). Presence is a share of the music, so it sits near 1 whenever a bassline plays, including calm verses. A calm level is therefore about 0.3 to 0.4, not near 0, and a dense section reaches about 0.8 to 0.9. If the gain is the plan's 'about 0.3 calm to 1 peak' applied directly to the level, the ratio is about (0.3+0.7*0.85)/(0.3+0.7*0.35) = 1.6, below 2. The soft knee that caps at 1 compresses the top further. The zone drives are unchanged (DRIVE_LEVEL 0.3, DRIVE_SWING 2.6 on hub-normalized bands), and a quiet verse after a loud chorus still moves them. The range followers also drift to a mid level in a long steady section: after about 20 s of constant energy the normalized part tends toward 0.5, so AC2's 'stays high' is held mostly by presence and onsets. Gain invariance within 0.15 holds by the dB offset, but +6 dB can saturate the byte spectrum at maxDecibels -30 and compress the range, so test it with real clipping margins. | Changed C1 and AC1: intensity is smoothstep(0.35, 0.8, level) and gain runs from 0.3 to 1 on it, which puts calm near 0.3 and peak near 1. The ratio is asserted on the committed fixtures with the soft knee included. |
| F5 | medium | There is no height budget, so peak effects cancel each other (AC2 versus AC6 and C2). The shockwave and shape heights are added to the targets before the springs (C2). The scene then shows (1-BASS_SHARE)*heights + BASS_SHARE*bass profile (pinWallScene.ts:257). Raising BASS_SHARE from 0.3 toward 0.5 at the peak cuts the share the shape and shockwave get from 0.7 to 0.5, which is the moment they should be strongest. A full shape plus zone heights plus shockwave will hit the 1.0 knee and flatten the relief, so hits stop showing (AC2). The springs are also user-set: Stiffness 80 to 600 (pinWallConfig.ts), so at 80 a 0.4 s ring is smeared and 'no target step the spring cannot follow' (AC6) depends on the slider. The shockwave speed and the shape morph rate are not tied to the stiffness. | Changed C2: a written height budget. Shape and shockwave are added after the springs and the bass split, inside the remaining headroom, so neither bass share nor Stiffness weakens them. Tested at Stiffness 80 and 600. |
| F6 | medium | The camera claim holds, but the numbers are larger than 'subtle' and D13's wording is wrong. Checked: fitWall gives half-height 34.5*tan25 = 16.1, half-width 37.5+0.55 at 21:9 and 9.05+0.55 at 9:16, with only one pitch (0.55, about 1.5% at 21:9) of margin. Yawing the camera 3 degrees about the rim centre moves the far ray by sec^2 times the angle. At 21:9 the horizontal half-angle is 47.4 degrees, so the far edge needs about a 10% dolly-in. At 9:16 the vertical half-angle is 25 degrees, about 14%. Dolly 'in proportion to offset' (D13) is not true: the compensation follows 1/(1+tan*sec^2) per pose, so it needs the exact ray solve C3 describes. The zoom from compensation alone is about as large as the push-in the user asked for. The rim is not 'nearly still' either: only its centre is, and its edges swing with the offset. The rim and apex parallax is only about 5% of the half screen at the largest drift. D3 (user: extra overscan) is replaced by D13 (planner) without telling the user. | Changed D13, C3 and AC4: the distance is solved per pose, and the drift angle is capped so the edge-hiding zoom stays at or under 8 percent. The change from extra wall to zoom is flagged to the user. |
| F7 | high | Visual baselines and e2e become nondeterministic. The pace never reaches 0 (auroraDriftRate has AURORA_DRIFT_IDLE, its comment says never 0), so with no audio, as in Playwright's visual project, the camera still drifts, the key light still sweeps and shapes may morph. The plan regenerates baselines (AC10, S7) and says existing corner checks (8x8 windows at 24 px at 960x540 and 540x960, e2e/pin-wall.spec.ts) must stay green 'with the camera moving'. A moving camera makes those screenshots and corner windows time-dependent and flaky. The plan's cameraMotion 0 gives a still camera but the light sweep and shape morph have no off state. | Changed C1, S4 and the e2e strategy: pace holds still without sound, and corner and visual specs set Camera motion to 0. Moving coverage is proven by the unit test. |
| F8 | medium | Flash and photosensitivity safety have no measurable test. The constraint is 'scene-wide brightness jumps only through the shared flash cap of 3 per second', but AC3 checks only the key light step. Per-pin heat that 'rises quickly' (O4 approach) while K4 says heat 'changes slowly' is contradictory. A kick at 180 BPM on a full-height wall turns many pins white-hot 3 times a second with a 1 s cooling, plus the apex light, bloom and shockwave. The mean luminance swing of the whole frame is therefore not bounded by anything in the plan. K2 (washout) is rated medium likelihood and high impact, with only 'compare frames by eye' as mitigation. | Added AC11 with a measurable swing limit at 180 BPM, set heat's rise and cooling times, and slew-limited bloom, key and apex light. K4 is now consistent with the approach. |
| F9 | medium | Slices are not independently verifiable as written. S1 lists AC5, AC9 and C1 but the moment machine, shape weight and push fields are only built in S5, so S1 can only stub them and its acceptance refs overstate. C1 and C2 are 'frozen' in S1 and S2 but change in S5 (S5 edits pinWallDrive.ts and pinWallScene.ts again). S2 changes the PinWall.update signature (C2), and the PinWallLike type lives in pinWallTypes.ts, which only S6 lists, so typecheck or the hook tests fail at S2. S3 removes the constant key light and breaks pinWallSignals.test.ts (lines 15, 55) and pinWallScene.test.ts:185-186. S4 changes the camera pinned at pinWallLayout.test.ts:77-78 and usePinWallScene.test.ts:157-158. The slices do not list these tests. Bundle headroom is unknown and checked per slice with no baseline number. | Changed the slices: S1 carries the full C1 fields and the PinWallLike change, its AC refs are narrowed, the specs each slice must update are listed, and S1 records size and frame-time baselines. |
| F10 | low | Enhanced light work is under-specified for cost and for testing. Adding and removing the apex light (C4) changes the light count, which makes three.js recompile the pin material programs (a one-frame hitch, also on every enhanced toggle). The key light direction now moves while the shadow camera is built from a fixed LIGHT_DISTANCE of 60 and the wall's half-diagonal (about 45 at 21:9, pinWallScene.ts:47), so the frustum may clip shadows at the extremes of the sweep. AC7 'shadows visibly rake' and 'bloom scales' are not observable in a test. Per-pin shape evaluation across up to 8700 pins plus the heat array per frame is only measured at S7. | Changed C4 and AC7: the apex light lives as long as the look, the key sweep is bounded by shadow coverage and tested, AC7 is stated in readable values, and frame time is compared after S3, S5 and S6. |

## Hand-off

A wf-build draft DAG with 7 task(s) and 5 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `6cac32bda97bd933`).
