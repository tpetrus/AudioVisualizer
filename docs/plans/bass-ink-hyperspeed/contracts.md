# Frozen contracts: bass ink hyperspeed aurora tunnel and core pulse

Frozen by the wf-build orchestrator before any worker started (plan `bass-ink-hyperspeed-aurora` r1, hash
dcc6ad5830b75a1f). Workers implement against these and never change them; a change needed here is an escalation.

## C1 auroraStyle control (settings value)
- `bassInkControls` gains, right after the `aurora` checkbox in section `Look`:
  `{ section: 'Look', key: 'auroraStyle', label: 'Aurora style', type: 'select', options: [{ value: 'horizontal', label: 'Horizontal' }, { value: 'conical', label: 'Conical' }], default: 'conical', shownWhen: 'aurora' }`.
- `bassInkControls.ts` exports `BASS_INK_AURORA_STYLE_DEFAULT = 'conical'` and
  `parseAuroraStyle(value: unknown): AuroraStyle`, which returns `'horizontal'` only for exactly `'horizontal'` and
  `'conical'` for everything else (unknown, missing, wrong type).
- `AuroraStyle` (`'horizontal' | 'conical'`) lives in `aurora/auroraTypes.ts` (already added by the orchestrator).
- Control values are session state only in this app (`useControlValues` keeps no storage), so "persists like other
  bass-ink controls" means it survives within the session exactly as the other controls do.

## C2 Aurora object surface (class interface)
- `AuroraCurtainApi` in `aurora/auroraTypes.ts` is the one surface for both styles (already updated by the
  orchestrator): `object3d`, `update(u)`, `setTints(palette)`, `setVariant(variant, level?)`, `setAspect(aspect)`,
  `setEnabled(on)`, `enabled`, `setFade(level)`, `dispose()`.
- `AuroraCurtain` already implements `setFade` (multiplies `uIntensity`, default 1, non-finite counts as 1, clamped to
  0..1). `AuroraTunnel` must implement the full interface the same way; `setAspect` may store the aspect and do nothing
  else.
- The tunnel's pose is not part of the interface: `aurora/auroraTunnelPose.ts` exports a pure
  `poseTunnel(cameraPosition: Readonly<Vector3>, inkCenter: Readonly<Vector3>, out: Object3D): void` (allocation-free,
  module-level scratch, degenerate-length guard keeps the last pose) that the scene calls after `placeCamera` and the
  orbit view have moved the camera in the same frame.

## C3 CorePulse (pure module)
- `bassInkCorePulse.ts` exports `createCorePulse(config = bassInkConfig.corePulse): CorePulse` and the type
  `CorePulse { step(dt, highOnset, highLevel, gateLevel, bassSwell, reducedMotion): number; readonly gateOpen: boolean;
  readonly value: number; reset(): void }`.
- Inputs: `highOnset` = `rhythm.state.bandOnsets[2]` (a counter-like or level-like onset value; a *rise* over
  `hitThreshold` while the gate is open fires a hit), `highLevel` = the absolute high-band level the scene already reads
  (`auroraBandLevels.highs`, 0 with no source), `gateLevel` = `energy.fast` (EnergyTracker), `bassSwell` = 0..1 swell to
  follow loosely, `reducedMotion` = prefers-reduced-motion.
- Output 0..1: `max(pulse, followWeight * bassSwell)` clamped to 1, times `reducedAmplitude` under reduced motion. A hit
  snaps the pulse to 1 over `attackSeconds` (0.06; `reducedAttackSeconds` 0.15) and decays with `decaySeconds` (0.18);
  a sustained high-level rise over `sweepFloor` lifts the pulse smoothly. While the gate is closed the whole output
  (pulse and bass follow) decays to 0 and no hit fires. The gate opens when `gateLevel > gateOn`, closes when it stays
  under `gateOff` (< gateOn) for `gateHoldSeconds`. `reset()` clears all state.
- Config lives in `bassInkConfig.corePulse` with every key above (`hitThreshold` 0.35, `attackSeconds` 0.06,
  `reducedAttackSeconds` 0.15, `decaySeconds` 0.18, `followWeight`, `sweepFloor`, sweep smoothing, `gateOn`, `gateOff`,
  `gateHoldSeconds`, `reducedAmplitude`), each with a why-comment.
- Scene composition: standard look `coreSwell = pulse.step(..., bassSwell = shellSwellOut.swell, ...) * phaseScaleShown`.
  Focused look: the inertia body follows `swellOut.swell` (0 while the gate is closed) and alone feeds the `shellWave`
  divisor; the shown core is `max(body, corePulse.step(..., bassSwell = 0, ...) * phaseScaleShown)`.

## C4 Shared aurora GLSL (orchestrator-owned split, implemented in S5)
`aurora/auroraShaders.ts` keeps exporting `glslFloat`, `AURORA_MAX_LAYERS`, `auroraVertexShader` and
`auroraFragmentShader`, and adds:
- `auroraFragmentPrelude: string` - everything before `void main()` in today's fragment shader (define, TAU, uniforms,
  the `vUv` varying, layer functions, `hash21`, `periodicNoise`, `hueRotate`, `depthTint`).
- `auroraLayerSum(cellExpr: string, yExpr: string): string` - GLSL statements that declare `sway`, `rise`,
  `foldAmount`, `rayDensity`, `fineDensity` and `vec3 sum`, then run today's layer loop with today's `cell`
  expression replaced by `cellExpr` (which may read `i`, `fi`, `period`, `ndc` or any caller local) and every read of
  `vUv.y` replaced by `yExpr`.
- `auroraFragmentFinish: string` - the tail from `vec3 c = max(hueRotate(sum, uHueShift), 0.0) * ...` through
  `#include <colorspace_fragment>`; it reads a caller-declared `float mask`.
- `auroraFragmentShader` is assembled from these and must equal, byte for byte, the pre-change source, which the test
  stores as a fixture (`aurora/__fixtures__/auroraFragment.pre.glsl`, written from the base revision's output).

## C5 Telemetry and readout (D16)
- The bass-ink DEV probe keeps every column index. Column 49, formerly `bounceMode`, becomes `coreGate` (1 while the
  core pulse's level gate is open, 0 closed). One new column `corePulse` (the CorePulse output before the phase scale)
  is appended after the last existing column. `coreSwell` (column 37) keeps its name and is the shown core swell.
- `SectionReadout.bounceMode` becomes `coreGate: 0 | 1`, and `SectionStats` shows it as `core gate: open|closed`.
- `phase:check --bounce` is retired with its scripts and docs, since the trust-weighted bounce it scored is gone.

## C6 Hyperspeed look of the tunnel (revision after user review, 2026-12-15)
The user reviewed the first tunnel: it read as "rings of auroras flowing out", not as moving through outer space at
hyperspeed. The cause is structural: the tunnel reused the curtain's layer loop with its vertical profile repeated along
the cone (`bands`), which makes every lit band a ring. This revision replaces only the tunnel's look; the Horizontal
curtain stays byte-identical (C4 fixture), and C2, C5 and the pose stay as they are.
- The control value stays `'conical'` (C1, so nothing persisted or tested by value breaks); its label becomes
  `Hyperspeed`.
- The tunnel fragment shader no longer calls `auroraLayerSum`. It uses `auroraFragmentPrelude` (uniforms, noise, tints)
  and `auroraFragmentFinish` (hue shift, intensity, gain, soft luminance cap) and its own streak field between them.
- Look: thin light streaks running lengthwise along the cone (so in perspective they radiate from the vanishing point at
  the ink), in lanes around it at a few depths (`uLayers`), each streak moving from the ink end toward and past the camera
  with a brighter head on the camera side and a fading tail toward the ink (motion blur), at per-lane speeds. A faint
  aurora haze in the palette's tints is stretched along the travel direction and streams with it. No structure may
  repeat only along the length (that is a ring); lengthwise features only.
- Music: speed is the existing drift phase (`uDrift`) times whole-number per-lane multipliers (so the drift wrap is
  seamless), much faster than the old bands; streak length and brightness rise with `uIntensity` (the energy); `uHeight`
  (mids) sets the haze reach and `uRipple` (highs) the shimmer and density; `uSway` gives a slow twist; tints, hue shift
  and the section cross-fade as the curtain's; reduced motion holds the stream still (the mapper already holds the drift).

## C7 Aurora-like streaks and orbiting spray (second user review, 2026-12-16)
The user liked the streaks and asked for three changes: wider, wave-like streaks that feel like the aurora; a more
enveloping, slightly opaque field; and specks thrown off the ink that "go into orbit with the shooting stars". C6 still
holds (lengthwise features only, nothing repeats only along v, whole numbers on every wrap), and Horizontal stays
byte-identical.
- Streaks: each streak's center sways sideways in a traveling wave that moves with the streak (whole cycles per repeat,
  so the drift wrap stays seamless), its core is wider, and a much wider, dim veil in the same tint surrounds it, so the
  field reads as translucent ribbons of light instead of lines. Because the wave and the veil can cross a lane
  boundary, each layer also evaluates both neighboring lanes. The haze is a little brighter.
- Envelopment: the cone is narrower at the camera end, so its walls (and the streaks) come into the frame much nearer
  the camera, with a shorter camera-end fade. The pose (C2 and poseTunnel) is unchanged.
- Spray orbit: `SprayPool.setOrbit(level, center, axisTowardCamera, shellRadius)` (level 0..1, world-space ink center,
  unit axis from the ink toward the camera, and the shell's world radius, which sets the orbit radius past the cloud). At level 0 the spray behaves exactly as before. Above 0, a speck that has left the
  shell is carried, after a short handoff, around that axis, outward to the tunnel's radius and toward the camera at an
  accelerating rate, and it lives longer (the same uniforms drive the standard and enhanced spray shaders through one
  shared GLSL chunk). It fades as it nears the camera. The scene sets the level from the conical aurora being on, times
  its switch fade. With reduced motion the level stays 0, since the orbit is added motion.

## C8 Warp on shape transitions (third user review, 2026-12-16)
The user asked for a transition animation of the streaks when the ink changes shape (a formation transition).
- Look: a hyperspace jump timed to the cloud's cross-fade. Over the transition the streaks stretch long, thin a little,
  brighten a little and race faster, peaking a little before the middle of the fade, then settle back as the new shape
  lands. Only the Hyperspeed tunnel does this; Horizontal stays byte-identical (C4), and the shared prelude is unchanged
  (the tunnel declares its own `uWarp`).
- `tunnelWarpEnvelope(progress)` (pure, `aurora/tunnelWarp.ts`): 0 at progress 0 and 1, smooth, at most 1.
  `TunnelWarp.step(transitioning, progress, dt, allowed)` sets `level` (the envelope while a fade runs and it is allowed,
  otherwise easing to 0 over `warpReleaseSeconds`, so a cut-off fade never snaps) and `phase` (extra drift, 0..1,
  advanced by `warpBoost * level * dt` and wrapped, so the whole-number lattice stays seamless).
- `AuroraTunnel.setWarp(level, phase)` (tunnel only, not part of C2): `uDrift = wrap(drift + phase)`, `uWarp = level`.
- Not a flash: the brightness rise is at most `warpGain` (0.35 after the user tuned it by eye, with `warpThin` 0.1 and
  `tailWidth` 0.8; it stays under half), it follows a 2 s envelope and the soft luminance cap still applies. Reduced motion and aurora off keep the level at 0. Telemetry (C5) is unchanged.

## C9 Intermittent turns at speed (fourth user review, 2026-12-16)
The user liked the gentle rotation of the streaks and asked for intermittent turns while the tunnel moves fast, for
immersion. Also in this review: the Trails control's default becomes 0.8 (was 0.4); the value range is unchanged.
- Look: every so often the flight banks into a gentle turn. The cone rolls around its own axis and its near (camera) end
  swings a few degrees across the view, so the streaks sweep in from the screen edges like steering; then the turn eases
  out. The roll a turn leaves stays, so the next turn starts from there. Turns happen only when the tunnel moves fast,
  and are stronger the faster it goes.
- `TunnelTurn` (pure, `aurora/tunnelTurn.ts`): `step(dt, drift, allowed)` takes the tunnel's shown drift phase (the
  mapper's plus the warp's) and measures its speed, wrap aware, against the full-energy drift. A fastness 0..1 (a
  smoothed smoothstep of that speed) gates the turns; the time between them only runs while fast. Each turn's length,
  direction and size come from a seeded hash, so a run is repeatable. It exposes `roll` (radians, wrapped) and `yaw`,
  `pitch` (radians, 0 at rest), all smooth, never a step.
- The scene applies them after `poseTunnel` with `turnTunnel(object, pitch, yaw, roll)`. Revised after the user saw it:
  the turn pivots about the cone's far (ink) end, so the point the streaks rush out of stays behind the ink and the near
  end swings across the camera; the turn sweeps in from the screen edges. The swing (length times the bend, about 0.6 of
  a unit) stays well inside the 1.8 radius at the camera end. `poseTunnel` itself is unchanged. Reduced motion and the aurora off hold the turns: the
  bend eases back to 0, and the roll keeps its last angle. The spray orbit keeps the straight camera-to-ink axis.
