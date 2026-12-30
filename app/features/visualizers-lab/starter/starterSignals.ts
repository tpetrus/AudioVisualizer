import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { bodySwell, fineMotion, innerPulse, kickLevel } from '../core/labReactions';
import type { LabFrame } from '../core/labTypes';

// The numbers the scene needs for one frame. Keeping them out of three.js is what lets the spec check every reaction.
export interface StarterValues {
    // Scale of the main body, from the bass swell.
    body: number;
    // Scale of the inner core, seen through the body, from the core pulse.
    core: number;
    // Scale of the ring, which jumps out on a kick.
    ring: number;
    // Turn of the ring in radians: slow with time, faster in a fuller section, and once round on a shape change.
    turn: number;
    // How fast the ring turns, in radians per second.
    speed: number;
    // Extra turn of a running shape change, in radians.
    flip: number;
    // Height of each bead's wobble on the highs.
    beads: number;
    // 0..1 glow of the beads: small local light, so it follows the glint level.
    glint: number;
    // Brightness of the background, the only light that fills the view, so only the flash moves it.
    background: number;
}

const TAU = Math.PI * 2;
const SPEED_BASE = 0.1;
const SPEED_BY_PHASE = 0.5;
const KICK_DECAY = 6;
const BACKGROUND_BASE = 0.25;
const BACKGROUND_FLASH = 0.6;

export function createStarterValues(): StarterValues {
    return { body: 1, core: 0.4, ring: 1, turn: 0, speed: 0, flip: 0, beads: 0, glint: 0, background: BACKGROUND_BASE };
}

// Writes one frame's values into `out`. Every reaction comes from `frame`; `signals` only gives the flash here (see
// LabFrame for what else it may give).
export function mapStarterSignals(
    signals: Readonly<HubSignals>,
    dtSeconds: number,
    frame: Readonly<LabFrame>,
    out: StarterValues,
): StarterValues {
    const { reactions, params } = frame;
    out.body = 1 + 0.5 * params.swell * bodySwell(frame);
    out.core = 0.4 + 0.35 * innerPulse(reactions);
    out.ring = 1 + 0.35 * kickLevel(reactions, KICK_DECAY);

    // Summed from the speed, so a change of the speed never makes the ring jump.
    out.speed = SPEED_BASE + SPEED_BY_PHASE * reactions.phaseScale;
    out.turn = (out.turn + out.speed * dtSeconds) % TAU;
    // A whole turn ends where it began, so nothing jumps when the shape change is over. Reduced motion does without it,
    // and without the beads' quick wobble.
    const { cue, transitionAge } = reactions.shape;
    const change = Math.min(1, transitionAge / cue.transitionSeconds);
    out.flip = change < 1 && !frame.reducedMotion ? TAU * change * change * (3 - 2 * change) : 0;

    out.beads = frame.reducedMotion ? 0 : 0.25 * fineMotion(reactions);
    out.glint = frame.glint;
    out.background = BACKGROUND_BASE + BACKGROUND_FLASH * signals.flash;
    return out;
}
