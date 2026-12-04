import type { Object3D } from 'three';

// Contracts C1 and C2 of docs/plans/bass-ink-aurora/contracts.md. Frozen by the orchestrator: a change is an
// escalation. The aurora is a slow, dim curtain of light behind the bass-ink cloud. It is shaped only by the hub's mid
// and high bands and by the bar phase, never by the bass, the gate or the onsets, so the ink keeps the bass to itself.

// What the scene reads each frame and hands to mapAurora (auroraMapping.ts). There is deliberately no bass, gate or
// onset field: steady bass must leave the aurora at rest, and a beat must never flash it.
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
}

// What mapAurora writes in place each frame and AuroraCurtain.update reads. Every field is finite and in its range.
export interface AuroraUniforms {
    // 0..1 overall brightness before the shader's luminance cap: a rest level with no music, rising with mid and high
    // energy through an asymmetric slew (fast-ish rise, slow fall).
    intensity: number;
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

// Contract C2: the curtain as the scene sees it (implemented by AuroraCurtain in auroraCurtain.ts).
export interface AuroraCurtainApi {
    // One fullscreen quad (frustumCulled false, renderOrder -1, depthTest and depthWrite off, additive, transparent)
    // that the scene adds as a child of the camera, so it is behind the orbiting cloud at every angle.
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
    readonly enabled: boolean;
    // Frees the geometry and the material.
    dispose(): void;
}
