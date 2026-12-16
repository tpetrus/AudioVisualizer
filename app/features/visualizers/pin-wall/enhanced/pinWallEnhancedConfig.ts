import { REDUCED_MOTION_DAMPING } from '../pinWallConfig';

// Every constant of the enhanced pin wall look, each with the reason for its value.

export const pinWallEnhancedConfig = {
    bloom: {
        // The most the Glow control can add to the bloom. High enough that lit tips halo, low enough that a wall of
        // bright pins does not wash the whole frame out.
        strengthMax: 0.5,
        // A wide, soft halo reads as light spilling off the metal rather than a hard outline.
        radius: 0.4,
        // Above the lit metal's resting brightness, so only the glowing tips and the seam light bloom.
        threshold: 0.85,
    },
    glow: {
        // Emissive color of a lit tip: a warm white that stays readable against the cool backing plates.
        color: 0xffc98a,
        // How bright a fully raised pin's tip is at Glow 1, in linear light, on top of its lit color. Most of the wall is raised
        // at once, so a gain near 1 floods the bloom; this keeps only the brightest tips over the threshold.
        tipGain: 0.45,
        // Extra tip brightness on the shared flash, so a flash lights the raised pins rather than the whole scene.
        flashGain: 0.3,
        // Extra tip brightness that breathes with the beat, strongest on the beat and gone by its middle.
        beatGain: 0.15,
        // Raising the height to this power keeps resting pins dark and concentrates the light on the tallest tips.
        heightPower: 3,
    },
    material: {
        // Brushed metal that reflects the room: more metallic and smoother than the basic look's pins.
        metalness: 0.7,
        roughness: 0.3,
    },
    ripples: {
        // The ring's speed in half-heights per second (the units of PinGrid.r): it crosses the wall in about a second.
        speed: 1.5,
        // The ring's Gaussian standard deviation, about two pin columns at the full tier's density.
        width: 0.1,
        // How long a ring lives, a little over the time it needs to cross the corners (r reaches about 1.9).
        lifetime: 1.4,
        // How much a ring lifts a pin at its crest, as a share of full height.
        amplitude: 0.3,
        // How many rings can be alive at once; the oldest is reused. Four covers kicks up to about 170 BPM.
        poolSize: 4,
    },
    // Ripples and the glow pulse are scaled by this under prefers-reduced-motion (D12).
    reducedMotionFactor: REDUCED_MOTION_DAMPING,
    seam: {
        // A cool white that separates the four wedges without competing with the warm tips.
        color: 0x9fd4ff,
        // The strip's brightness in linear light at rest and the extra a beat adds. Above 1 so the strips bloom.
        intensity: 1.3,
        pulse: 0.8,
        // The strip's width in world units: a thin line at the camera's distance.
        width: 0.14,
        // How far the strips sit in front of the wedge planes, so the pins' bases never cover them.
        lift: 0.35,
    },
    environment: {
        // How much the room reflection adds to the metal. Low: RoomEnvironment is a bright white room, and at more than this
        // the pins mirror it and lose the warm key and cold rim that shape the relief.
        intensity: 0.12,
        // Blur of the PMREM pass over the room, in radians.
        blurSigma: 0.04,
    },
    shadow: {
        // Large enough for a soft edge across about 100 columns without a cost the full tier cannot pay.
        mapSize: 2048,
        // The shadow camera's margin around the wall, in world units, for pins that stand out of the plane.
        margin: 2,
        // The key light sits 60 from the wall's center (pinWallScene.ts), so the wall spans about 15 to 105 along it.
        near: 1,
        far: 130,
        // A small bias avoids acne on the tilted wedges.
        bias: -0.0004,
        normalBias: 0.02,
    },
} as const;
