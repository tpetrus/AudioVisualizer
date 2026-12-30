import { reactionConfig } from '~/features/visualizers/shared/reactions/reactionConfig';
import { rigConfig } from '~/features/visualizers/shared/reactions/rig/rigConfig';

// Every tunable of the Bass Ink visualizer in one place, so tuning never means hunting through modules. All times are
// scene-clock seconds. The values are starting points chosen from the design; tuning happens against real tracks. The
// reactions other visualizers share keep their values in shared/reactions/reactionConfig.ts and shared/reactions/rig/rigConfig.ts
// and are the same objects here.

export const bassInkConfig = {
    energy: reactionConfig.energy,
    // The breathing clock is part of the shared rig.
    motion: rigConfig.motion,
    chroma: {
        // How the dominant pitch is followed.
        ...reactionConfig.pitch,
        // Palette look: saturated bright core, darker edge shifted along the hue circle.
        coreSaturation: 0.85,
        coreLightness: 0.6,
        edgeSaturation: 0.7,
        edgeLightness: 0.3,
        edgeHueShiftDegrees: 40,
    },
    director: reactionConfig.director,
    brightness: {
        // Peak of a kick flash at full strength; small so a kick train never washes the screen out.
        kickFlash: 0.35,
        // A drop is the one big flash.
        dropBurst: 1,
        // Tension levels that each give the core one brighter step on the way up a build.
        coreStepTension: [0.25, 0.5, 0.75, 1] as readonly number[],
        // At most this many kick flashes per second, so a fast kick train always leaves one of the governor's three
        // slots free for a drop burst or a core step.
        kickFlashMaxPerSecond: 2,
        // Size of one core step; small, since up to four of them happen over a whole build.
        coreStepGain: 0.3,
        // How fast the level falls back to 0 after a flash.
        decayTauSeconds: 0.35,
    },
    formations: {
        // Inner radius of the sphere shell (the outer one is 1). A thin shell reads as a solid surface at rest instead of
        // a fuzzy ball.
        sphereInnerRadius: 0.85,
        // Lissajous knot: the center line is x = sin(fx t + px), y = sin(fy t + py), z = sin(fz t + pz) with small coprime
        // whole frequencies (3, 2, 5), so it closes on itself and has depth along all three axes. The phases are the
        // ones (searched on a grid) that keep the curve's farthest point from the center closest in, and the radius
        // times that farthest point plus the tube radius stays under 1. The tube is thick so the knot reads as a soft
        // volume rather than a wire.
        knotFreqX: 3,
        knotFreqY: 2,
        knotFreqZ: 5,
        knotPhaseX: 1.2,
        knotPhaseY: 6,
        knotPhaseZ: 0.9,
        // How strongly the curve's distance from the center is evened out: each point is divided by its raw distance
        // from the center raised to this power (formations.ts). 0 is the raw curve, which reaches the cube's corners
        // (about 1.49 of its radius) and leaves a knot too small in the view, and 1 puts every point of the center line
        // on a sphere of radius 1; the tube's thickness is added on top of that.
        knotRoundness: 1,
        knotRadius: 0.82,
        knotTubeRadius: 0.16,
        // Armillary rings: three rings in the three orthogonal planes (the count is fixed by the axes, which is what
        // keeps the shape from being dominated by one axis). Ring radius plus tube radius stays under 1, and the tube
        // is thin so the rings read as crisp hoops at rest.
        armillaryRadius: 0.85,
        armillaryTubeRadius: 0.07,
        // Nested shells: the radii of three concentric skins (inner to outer), far enough apart that they read as
        // separate layers and not as one thick sphere (the sphere's own shell is 0.85 to 1). The outer one, with its thickness, stays under 1.
        shellRadii: [0.42, 0.69, 0.95] as readonly number[],
        // Each skin's radial thickness as a share of its radius, so the skins are soft and not mathematically thin.
        shellThickness: 0.08,
        // Each skin is squashed along y and tipped about x by its own amount, so the three do not read as one ball.
        shellSquash: [1, 0.82, 0.92] as readonly number[],
        shellTilt: [0.5, -0.35, 0.2] as readonly number[],
    },
    sectionPhase: reactionConfig.sectionPhase,
    // The smoothed presence that gates the standard look's shell, also the rig's.
    presenceShaper: rigConfig.presenceShaper,
    bounce: reactionConfig.bounce,
    corePulse: reactionConfig.corePulse,
};

export type ChromaConfig = typeof bassInkConfig.chroma;
export type BrightnessConfig = typeof bassInkConfig.brightness;
export type FormationsConfig = typeof bassInkConfig.formations;
