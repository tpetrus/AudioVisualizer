import { SIGNAL_NEVER, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { smooth01 } from '../core/cat/catMotion';
import { bodySwell, fineMotion, innerPulse, kickLevel } from '../core/labReactions';
import type { LabFrame } from '../core/labTypes';

// Everything the shaders, the mesh and the camera need for one frame.
export interface MercuryValues {
    // Offset of the whole surface along its normal (the blob's swell), from the bass swell.
    swell: number;
    // Height of the needle spikes and how narrow they are, from the bass swell.
    spike: number;
    spikeSharpness: number;
    // Rotation of the spike field about the vertical and the horizontal axes, in radians, from the bar and beat. A shape
    // change turns it once more about the vertical, and a fuller section tilts it further.
    spinY: number;
    spinX: number;
    // A swelling around the equator on the core pulse, and a fine shiver of the whole surface on the highs.
    belt: number;
    shiver: number;
    // Kick ripple: the ring's angle from the pole in radians, and its height.
    rippleFront: number;
    rippleAmp: number;
    // Extra uniform scale on the mesh for a kick.
    punch: number;
    // Snare seam brightness, high-band glint level and the lead band's strength and hue (0..1).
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
const BELT_HEIGHT = 0.16;
const SHIVER_HEIGHT = 0.022;
// The spike field's tilt: 0.5 in a warm-up, 0.7 at the peak.
const TILT_BASE = 0.3;
const TILT_BY_PHASE = 0.4;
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
        belt: 0,
        shiver: 0,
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

// Writes the foundry's values for one frame into `out`. The body follows the bass swell and the phases; the kicks, the
// core pulse, the highs, the snare and the lead only drive their own local accents.
export function mapMercurySignals(
    signals: Readonly<HubSignals>,
    frame: Readonly<LabFrame>,
    out: MercuryValues,
): MercuryValues {
    const { reactions } = frame;
    const body = bodySwell(frame);
    out.swell = 0.32 * body;
    out.spike = 1.2 * body;
    // Bass sharpens the needles as well as lengthening them.
    out.spikeSharpness = 24 + 80 * body;
    // A shape change adds one whole turn, so it ends where the bar's own turn is and nothing jumps. Reduced motion does
    // without it, and without the shiver.
    const turn = smooth01(reactions.shape.transitionAge / reactions.shape.cue.transitionSeconds);
    out.spinY = TAU * (signals.barPhase + (turn < 1 && !frame.reducedMotion ? turn : 0));
    out.spinX = (TILT_BASE + TILT_BY_PHASE * reactions.phaseScale) * Math.sin(TAU * signals.beatPhase);
    out.belt = BELT_HEIGHT * innerPulse(reactions);
    out.shiver = frame.reducedMotion ? 0 : SHIVER_HEIGHT * fineMotion(reactions);

    // Before the first kick the age is SIGNAL_NEVER and the strength 0, so there is no ring.
    out.rippleFront = Math.min(SIGNAL_NEVER, reactions.kickAge) * RIPPLE_SPEED;
    out.rippleAmp = RIPPLE_HEIGHT * kickLevel(reactions, RIPPLE_DECAY);
    out.punch = PUNCH_SCALE * kickLevel(reactions, PUNCH_DECAY);

    out.seam = signals.snareStrength;
    out.sparkle = frame.glint;
    out.lead = signals.lead;
    out.leadHue = signals.leadHue;

    out.envIntensity = MERCURY_ENV_BASE + MERCURY_ENV_FLASH_GAIN * signals.flash;
    out.orbit = ORBIT_START + ORBIT_RATE * signals.time;
    return out;
}
