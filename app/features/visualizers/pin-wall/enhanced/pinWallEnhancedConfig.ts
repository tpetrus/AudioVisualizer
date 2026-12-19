import { REDUCED_MOTION_DAMPING } from '../pinWallConfig';

// Every constant of the enhanced pin wall look, each with the reason for its value.

export const pinWallEnhancedConfig = {
    bloom: {
        // The most the Glow control can add to the bloom. High enough that lit tips halo, low enough that a wall of
        // bright pins does not wash the whole frame out.
        strengthMax: 0.55,
        // The share of that a calm part gets; the intensity brings the rest, and a big moment adds its own on top.
        calmShare: 0.35,
        momentGain: 0.08,
        // The most the strength moves per second, so the halo can swell but never flash.
        slewPerSecond: 1.2,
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
        // The share of all of it a calm part gets, and what a big moment adds at its brightest. Small: the moment already
        // raises and heats the pins, and the flash may land on the same frame.
        calmShare: 0.4,
        momentGain: 0.1,
        // Light a hot pin gives off by itself, at full heat. The enhanced metal is mostly reflective, so without it the
        // heat colors read as brown paint instead of glowing steel.
        heatGain: 0.4,
        // How far the glow takes on the pin's own color, so a pin red with heat glows red rather than warm white.
        tintByPin: 0.85,
        // Raising the height to this power keeps resting pins dark and concentrates the light on the tallest tips.
        heightPower: 3,
    },
    material: {
        // Brushed metal that reflects the room: more metallic and smoother than the basic look's pins.
        metalness: 0.7,
        roughness: 0.5,
    },
    apexLight: {
        // A warm light down in the funnel, shining up the wedges toward the rim: unlit in a calm part, up with the
        // intensity and brightest on a big moment. Candela, so it is large: the wedges are 10 to 30 units away.
        color: 0xff6a2a,
        strengthMax: 190,
        momentGain: 120,
        // The most the strength moves per second.
        slewPerSecond: 600,
        // How far in front of the apex it stands, as a share of the Depth and at least this many units.
        liftShare: 0.5,
        liftMin: 9,
        decay: 2,
    },
    ripples: {
        // The ring's speed in square radius per second (PinGrid.u, 0 at the apex and 1 at the rim): it reaches the rim
        // in about 0.8 s.
        speed: 1.25,
        // The ring's Gaussian standard deviation in u, about two pin rows at the full tier's density.
        width: 0.05,
        // How long a ring lives, a little over the time it needs to reach the rim.
        lifetime: 0.95,
        // How much a ring lifts a pin at its crest, as a share of full height.
        amplitude: 0.3,
        // How many rings can be alive at once; the oldest is reused. Four covers kicks up to about 170 BPM.
        poolSize: 4,
    },
    // Ripples and the glow pulse are scaled by this under prefers-reduced-motion (D12).
    reducedMotionFactor: REDUCED_MOTION_DAMPING,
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
