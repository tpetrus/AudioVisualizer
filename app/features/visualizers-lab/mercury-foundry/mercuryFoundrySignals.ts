import { SIGNAL_NEVER, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';

// Everything the shaders, the mesh and the camera need for one frame.
export interface MercuryValues {
    // Offset of the whole surface along its normal (the blob's swell), from sub and bass.
    swell: number;
    // Height of the needle spikes and how narrow they are, from bass and sub.
    spike: number;
    spikeSharpness: number;
    // Rotation of the spike field about the vertical and the horizontal axes, in radians, from the bar and beat.
    spinY: number;
    spinX: number;
    // Kick ripple: the ring's angle from the pole in radians, and its height.
    rippleFront: number;
    rippleAmp: number;
    // Extra uniform scale on the mesh for a kick.
    punch: number;
    // Snare seam brightness, hat glint level and the lead band's strength and hue (0..1).
    seam: number;
    sparkle: number;
    lead: number;
    leadHue: number;
    // Scene environment intensity; the only scene-wide brightness, and only flash moves it (AC9).
    envIntensity: number;
    // Camera azimuth in radians.
    orbit: number;
}

export const MERCURY_ENV_BASE = 1;
export const MERCURY_ENV_FLASH_GAIN = 0.6;

const TAU = Math.PI * 2;
// How fast the ripple ring travels away from the pole (radians per second) and how quickly it dies.
const RIPPLE_SPEED = 3.6;
const RIPPLE_DECAY = 4;
const RIPPLE_HEIGHT = 0.28;
const PUNCH_SCALE = 0.07;
const PUNCH_DECAY = 9;
// The camera goes once round in about two minutes.
const ORBIT_START = 0.8;
const ORBIT_RATE = TAU / 120;

export function createMercuryValues(): MercuryValues {
    return {
        swell: 0,
        spike: 0,
        spikeSharpness: 0,
        spinY: 0,
        spinX: 0,
        rippleFront: 0,
        rippleAmp: 0,
        punch: 0,
        seam: 0,
        sparkle: 0,
        lead: 0,
        leadHue: 0,
        envIntensity: MERCURY_ENV_BASE,
        orbit: ORBIT_START,
    };
}

// Writes the foundry's values for one frame into `out`. Dominant motion is the ungated sub, bass and phases; kick,
// snare, hats and lead only drive their own local accents.
export function mapMercurySignals(signals: Readonly<HubSignals>, out: MercuryValues): MercuryValues {
    const { sub, bass } = signals;
    out.swell = 0.2 * sub + 0.12 * bass;
    out.spike = 0.9 * bass + 0.3 * sub;
    // Bass sharpens the needles as well as lengthening them.
    out.spikeSharpness = 24 + 80 * bass;
    out.spinY = TAU * signals.barPhase;
    out.spinX = 0.5 * Math.sin(TAU * signals.beatPhase);

    // A kick that never happened has an age of SIGNAL_NEVER, which the decays turn into 0.
    const kickAge = Math.min(SIGNAL_NEVER, Math.max(0, signals.kickAge));
    out.rippleFront = kickAge * RIPPLE_SPEED;
    out.rippleAmp = RIPPLE_HEIGHT * signals.kickStrength * Math.exp(-kickAge * RIPPLE_DECAY);
    out.punch = PUNCH_SCALE * signals.kickStrength * Math.exp(-kickAge * PUNCH_DECAY);

    out.seam = signals.snareStrength;
    out.sparkle = signals.hats;
    out.lead = signals.lead;
    out.leadHue = signals.leadHue;

    out.envIntensity = MERCURY_ENV_BASE + MERCURY_ENV_FLASH_GAIN * signals.flash;
    out.orbit = ORBIT_START + ORBIT_RATE * signals.time;
    return out;
}
