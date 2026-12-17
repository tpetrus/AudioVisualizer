import type { Object3D } from 'three';

// The input contract was reopened on purpose for the song's energy and tempo (plan bass-ink-energy, D11): the aurora
// keeps going with the music's overall energy, faster and brighter when the song is faster and more intense, and holds a
// slow, dim drift in quiet passages and gaps. It still has no bass, gate or onset field, and the drums reach it only as
// the percussive balance averaged over seconds, so no beat flashes it. It shows most in calm passages' tints and
// recedes in height when the drums come in; brightness follows the energy, not the calm.

// What the scene reads each frame and hands to mapAurora (auroraMapping.ts). There is deliberately no bass, gate or
// onset field: steady bass must not move the aurora, and a beat must never flash it.
export interface AuroraInput {
    // 0..1: the mean of the hub's lowMid and mid bands (snapshot.bands, 300 Hz to 4 kHz), 0 with no source.
    midBand: number;
    // 0..1: the hub's highs band (4 kHz to 16 kHz), 0 with no source.
    highBand: number;
    // 0..1 spectral tilt: highBand / (midBand + highBand), 0.5 when both are about 0. Drives a hue drift of a few degrees.
    brightness: number;
    // The hub's snapshot.beat.barPhase (0..1) while it is defined, undefined while the tracker has no bar position.
    barPhase: number | undefined;
    // The hub's snapshot.section.changeCount. An increase starts the section cross-fade (tintMix).
    sectionChangeCount: number;
    // Radians, Math.atan2(camera.position.x, camera.position.z): where the camera stands around the cloud. It jumps
    // by 2*pi when it wraps; the mapper unwraps it.
    cameraAzimuth: number;
    // Clamped frame seconds (the scene's dt), >= 0.
    dt: number;
    // prefers-reduced-motion: while true, sway, ripple motion and the free-running drift hold still; intensity and
    // tints still follow the music.
    reducedMotion: boolean;
    // 0..1: the hub layers' percussive balance (HubLayers.percussive: 1 all percussive, 0 all harmonic, 0 at rest),
    // 0 with no source. The mapper averages it over seconds into its measure of how much drum movement the music has.
    // Revision D12b: the kick and snare onset counters fire on pad and melody attacks too, so a beatless track read as
    // busier than a drum loop; the percussive balance separates them.
    percussive: number;
    // 0..1: the song's overall energy from the absolute mid and high levels (stepAuroraDrive in visualizers/shared/auroraDrift.ts), 0 in
    // silence and gaps. Raises the intensity and the drift speed.
    energy: number;
    // 0..1: the tempo mapped over the configured BPM range, held while the tracker is not confident, 0.5 until known.
    // Speeds the drift up and slows it down by a modest factor.
    tempoRate: number;
    // 0..1: the section phase's target level, glided over a few seconds (stepAuroraDrive). Holds its last value while
    // no phase is given.
    phaseTarget: number;
    // 0..AURORA_PHASE_WEIGHT: how far the phase target outweighs the band-driven level. Glides to 0 while no phase is
    // given, so without one the aurora behaves as it did before phases existed.
    phaseWeight: number;
}

// What mapAurora writes in place each frame and AuroraCurtain.update reads. Every field is finite and in its range.
export interface AuroraUniforms {
    // 0..1 overall brightness before the shader's luminance cap. Set by the song's energy (dim but not off at 0, bright
    // when loud), whatever the drums do; the section dip is the only other term, so it never steps.
    intensity: number;
    // 0..1 how calm the music is: 1 with no drum movement, 0 at a busy groove. Also what raises vividness and reach.
    calm: number;
    // 0..1 how saturated the tints are: the curtain desaturates the palette less as this rises. Follows calm.
    vividness: number;
    // 0..1 how far up the screen the curtain reaches, from the smoothed mid band.
    height: number;
    // 0..1 how finely and how fast the curtain's folds ripple, from the smoothed high band.
    ripple: number;
    // 0..1 phase (cycles, wraps at 1) of the slow sideways sway: follows barPhase when it is defined (slew-limited, so a
    // relock never jumps), and free-running time otherwise. Consumers use it through sin/cos(2*pi*sway), so the wrap is
    // seamless.
    sway: number;
    // Turns, within about +-0.03: a small hue drift from the heavily smoothed brightness input.
    hueShift: number;
    // 0..1 section cross-fade: 1 while steady; set to 0 on the frame a section change is seen and eased back to 1 over
    // about 2 s. The curtain blends from the tints it showed at that moment to the current ones by tintMix, and the
    // mapper dips intensity toward rest over the same fade.
    tintMix: number;
    // 0..1 turns of the unwrapped camera azimuth, modulo 1 (azimuth / 2*pi). The curtain shifts each layer sideways by
    // parallax times a whole number of its pattern periods (far layers fewer, near layers more), so a full turn of the
    // camera is seamless and nearer layers sweep past faster than far ones.
    parallax: number;
    // 0..1 phase (cycles, wraps at 1) of the curtain's flow along itself, integrated in mapAurora at a rate that rises
    // with the energy and the tempo and never reaches 0 (held still only under reducedMotion). The shader moves the
    // pattern by whole periods per cycle, so the wrap is seamless.
    drift: number;
}

// The three looks of the curtain. 'software' is the cheapest (one layer, no ray octave) for the CPU rasterizer;
// 'standard' is the standard look; 'rich' is the enhanced look (more layers and a ray-streak octave), stepped down by
// the enhanced look's level.
export type AuroraVariant = 'software' | 'standard' | 'rich';

// The shader's luminance caps per look, from auroraCap (auroraMapping.ts), passed to the curtain's constructor so the
// curtain does not depend on the mapper. 'software' and 'standard' use `standard`; 'rich' uses `enhanced`.
export interface AuroraCaps {
    standard: number;
    enhanced: number;
}

// The aurora's two shapes (plan bass-ink-hyperspeed-aurora, C1): the screen-space curtain behind the ink, or the
// world-space cone that wraps the line from the camera to the ink and streams past the camera.
export type AuroraStyle = 'horizontal' | 'conical';

// Contract C2: the aurora as the scene sees it, whichever style is on (implemented by AuroraCurtain in auroraCurtain.ts
// and AuroraTunnel in auroraTunnel.ts). The scene holds exactly one at a time.
export interface AuroraCurtainApi {
    // The curtain: one fullscreen quad (frustumCulled false, renderOrder -1, depthTest and depthWrite off, additive,
    // transparent) that the scene adds as a child of the camera, so it is behind the orbiting cloud at every angle. The
    // tunnel: an open cone in world space that the scene adds to the scene and poses each frame.
    readonly object3d: Object3D;
    // Writes the uniforms into the material. Allocates nothing.
    update(u: Readonly<AuroraUniforms>): void;
    // The scene's shown palette (linear RGB, paletteShown), every frame. Copied into preallocated colors and
    // desaturated inside the curtain. Allocates nothing.
    setTints(palette: { readonly core: ArrayLike<number>; readonly edge: ArrayLike<number> }): void;
    // Idempotent and cheap when unchanged (the scene calls it every frame). `level` is the enhanced look's step-down
    // index (0 full quality, higher is cheaper) and only matters for 'rich'. Changes uniforms only, never the program.
    setVariant(variant: AuroraVariant, level?: number): void;
    // The viewport's width / height, on mount and on resize.
    setAspect(aspect: number): void;
    // Shows or hides the curtain at once (object3d.visible).
    setEnabled(on: boolean): void;
    // 0..1 multiplier on the intensity uniform, for the fade-in after a style switch. 1 (the default) leaves the
    // intensity as update() was given it; a value that is not finite counts as 1. Allocates nothing.
    setFade(level: number): void;
    readonly enabled: boolean;
    // Frees the geometry and the material.
    dispose(): void;
}
