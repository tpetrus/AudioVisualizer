import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { bodySwell, fineMotion, innerPulse, liveliness } from '../core/labReactions';
import type { LabFrame } from '../core/labTypes';
import { MAX_FORCE_ACCEL } from './tidepoolLoomLimits';
import { flushRateFor, paletteMixFor } from './tidepoolLoomPalette';
import { lissajous, type PathPoint } from './tidepoolLoomPath';

// Where every music channel of the Tidepool Loom is wired. The result goes into a preallocated values object that the
// simulation reads, so nothing is allocated per frame.

// Dominant motion, from the bass swell and the beat and bar phases.
const GYRE_ACCEL = 1.2;
// The gyre's bass pigment orbits the pool center once per this many beats, at this distance from it at a set's peak.
const EMITTER_BEATS_PER_TURN = 8;
const EMITTER_ORBIT = 0.2;
const BASS_DYE_RATE = 12;
const SLOSH_ACCEL = 0.6;
// The beat component of the slosh is weaker than the bar component, so the bar reads as the big swing.
const SLOSH_BEAT_SHARE = 0.3;

// Kick: a shock ring expands from the center for this long, at this speed, with this peak push.
export const RING_LIFE_SECONDS = 0.6;
const RING_SPEED = 0.8;
const RING_ACCEL = 1.8;

// Snare: a crack is a line this long at a hashed angle and offset, with this much push along it.
const CRACK_HALF_LENGTH = 0.25;
const CRACK_OFFSET = 0.2;
const CRACK_PUSH = 0.25;
const CRACK_DYE = 0.9;
const MIN_SNARE_FOR_CRACK = 0.05;

// Lead: the filament's speed along the Lissajous curve (curve parameter per second), its dye rate and its push.
const LEAD_PATH_SPEED = 0.6;
const LEAD_DYE_RATE = 40;
const LEAD_PUSH = 0.15;

// The drop in the middle of the pool magnifies the film under it by up to this share on the core pulse. Below 1, so the
// picture never folds over itself.
const LENS_STRENGTH = 0.35;
// How far the fine ripples on the highs shift the film, in pool widths.
const RIPPLE_SHIFT = 0.004;

// The only scene-wide brightness change: the display multiplier is 1 + FLASH_GAIN * flash.
const FLASH_GAIN = 0.5;

export interface Rgb {
    r: number;
    g: number;
    b: number;
}

export interface TidepoolLoomValues {
    dt: number;
    time: number;
    // Forces on the water, in simulation units per second squared, all within MAX_FORCE_ACCEL.
    gyreAccel: number;
    sloshX: number;
    sloshY: number;
    ringRadius: number;
    ringAccel: number;
    // The bass pigment: how far from the center it orbits, where it is dropped and how much this frame (a gray dye
    // amount).
    emitterOrbit: number;
    emitterX: number;
    emitterY: number;
    emitterDye: number;
    // The snare crack of this frame, when crackFire is true: the line A to B, the push and dye along it.
    crackFire: boolean;
    crackAx: number;
    crackAy: number;
    crackBx: number;
    crackBy: number;
    crackPushX: number;
    crackPushY: number;
    crackDye: number;
    // The lead filament of this frame: the stretch of the curve A to B, the pigment color amount and the push.
    leadAx: number;
    leadAy: number;
    leadBx: number;
    leadBy: number;
    leadDyeR: number;
    leadDyeG: number;
    leadDyeB: number;
    leadPushX: number;
    leadPushY: number;
    // Display: the middle drop's magnification, the fine ripples' shift, high-band glints 0..1, the palette crossfade
    // 0..1, the brightness multiplier and the extra dye decay.
    lens: number;
    ripple: number;
    glints: number;
    paletteMix: number;
    brightness: number;
    flushRate: number;
    // State carried between frames: the last snare age (an age that drops means a new snare; NaN before the first
    // frame) and a snare counter.
    previousSnareAge: number;
    crackCount: number;
}

export function createTidepoolLoomValues(): TidepoolLoomValues {
    return {
        dt: 0,
        time: 0,
        gyreAccel: 0,
        sloshX: 0,
        sloshY: 0,
        ringRadius: 0,
        ringAccel: 0,
        emitterOrbit: EMITTER_ORBIT,
        emitterX: 0.5,
        emitterY: 0.5,
        emitterDye: 0,
        crackFire: false,
        crackAx: 0.5,
        crackAy: 0.5,
        crackBx: 0.5,
        crackBy: 0.5,
        crackPushX: 0,
        crackPushY: 0,
        crackDye: 0,
        leadAx: 0.5,
        leadAy: 0.5,
        leadBx: 0.5,
        leadBy: 0.5,
        leadDyeR: 0,
        leadDyeG: 0,
        leadDyeB: 0,
        leadPushX: 0,
        leadPushY: 0,
        lens: 0,
        ripple: 0,
        glints: 0,
        paletteMix: 0,
        brightness: 1,
        flushRate: 0,
        // No age is below NaN, so the first frame only learns it: a snare heard before mounting cracks nothing.
        previousSnareAge: Number.NaN,
        crackCount: 0,
    };
}

// A deterministic 0..1 hash of a counter, so each snare gets its own angle without any random source.
export function hash01(n: number): number {
    const value = Math.sin(n * 12.9898 + 4.1414) * 43758.5453;
    return value - Math.floor(value);
}

// One channel of the color wheel at `h` sixths of a turn. A function of the module, so no frame builds a closure.
function hueChannel(h: number, offset: number): number {
    return Math.min(1, Math.max(0, Math.abs(((h + offset) % 6) - 3) - 1));
}

// Hue 0..1 to a saturated, bright color (the standard HSV wheel at full saturation and value).
export function hueToRgb(hue: number, out: Rgb): Rgb {
    const h = (hue - Math.floor(hue)) * 6;
    out.r = hueChannel(h, 0);
    out.g = hueChannel(h, 4);
    out.b = hueChannel(h, 2);
    return out;
}

const pathA: PathPoint = { x: 0, y: 0 };
const pathB: PathPoint = { x: 0, y: 0 };
const hueColor: Rgb = { r: 0, g: 0, b: 0 };

export function mapTidepoolLoomSignals(
    signals: Readonly<HubSignals>,
    dtSeconds: number,
    frame: Readonly<LabFrame>,
    out: TidepoolLoomValues,
): TidepoolLoomValues {
    out.dt = dtSeconds;
    out.time = signals.time;
    const { reactions } = frame;
    const body = bodySwell(frame);
    // A warm-up is calmer than the peak: the water is pushed less hard and the pigment stays nearer the middle.
    const lively = liveliness(reactions);

    // The bass swell drives the big gyre; the pigment it carries is dropped on a point that orbits with the beats.
    out.gyreAccel = Math.min(MAX_FORCE_ACCEL, GYRE_ACCEL * body * lively);
    const angle = (2 * Math.PI * signals.beatPosition) / EMITTER_BEATS_PER_TURN;
    out.emitterOrbit = EMITTER_ORBIT * reactions.phaseScale;
    out.emitterX = 0.5 + out.emitterOrbit * Math.cos(angle);
    out.emitterY = 0.5 + out.emitterOrbit * Math.sin(angle);
    out.emitterDye = BASS_DYE_RATE * dtSeconds * body;

    // The tempo slosh swings once per bar along x and once per beat, weaker, along y; the swell sets its size.
    const slosh = Math.min(MAX_FORCE_ACCEL, SLOSH_ACCEL * body * lively);
    out.sloshX = slosh * Math.sin(2 * Math.PI * signals.barPhase);
    out.sloshY = slosh * SLOSH_BEAT_SHARE * Math.cos(2 * Math.PI * signals.beatPhase);

    // The kick's ring expands with its age and fades out over its life. Before the first kick the age is SIGNAL_NEVER
    // and the strength 0, so there is no ring.
    const ringLeft = 1 - reactions.kickAge / RING_LIFE_SECONDS;
    out.ringRadius = RING_SPEED * Math.min(reactions.kickAge, RING_LIFE_SECONDS);
    out.ringAccel = ringLeft > 0 ? Math.min(MAX_FORCE_ACCEL, RING_ACCEL * reactions.kickStrength * ringLeft) : 0;

    mapCrack(signals, out);
    mapLead(signals, dtSeconds, out);

    out.lens = LENS_STRENGTH * innerPulse(reactions);
    // The ripple crosses the whole picture quickly, so reduced motion does without it.
    out.ripple = frame.reducedMotion ? 0 : RIPPLE_SHIFT * fineMotion(reactions);
    out.glints = frame.glint;
    // A drop or a song change is the scene change: the palette flips and the pool flushes.
    const { cue, transitionAge } = reactions.shape;
    out.paletteMix = paletteMixFor(cue.transitionCount, transitionAge);
    out.flushRate = flushRateFor(transitionAge);
    out.brightness = 1 + FLASH_GAIN * signals.flash;
    return out;
}

// A new snare shows up as its age dropping below the last frame's age.
function mapCrack(signals: Readonly<HubSignals>, out: TidepoolLoomValues): void {
    out.crackFire = signals.snareAge < out.previousSnareAge && signals.snareStrength > MIN_SNARE_FOR_CRACK;
    out.previousSnareAge = signals.snareAge;
    if (!out.crackFire) {
        out.crackDye = 0;
        out.crackPushX = 0;
        out.crackPushY = 0;
        return;
    }
    out.crackCount += 1;
    const theta = Math.PI * hash01(out.crackCount);
    const dx = Math.cos(theta);
    const dy = Math.sin(theta);
    const offset = (hash01(out.crackCount + 0.5) - 0.5) * 2 * CRACK_OFFSET;
    // The line passes through a point offset from the center along its own normal.
    const cx = 0.5 - dy * offset;
    const cy = 0.5 + dx * offset;
    out.crackAx = cx - dx * CRACK_HALF_LENGTH;
    out.crackAy = cy - dy * CRACK_HALF_LENGTH;
    out.crackBx = cx + dx * CRACK_HALF_LENGTH;
    out.crackBy = cy + dy * CRACK_HALF_LENGTH;
    out.crackPushX = dx * CRACK_PUSH * signals.snareStrength;
    out.crackPushY = dy * CRACK_PUSH * signals.snareStrength;
    out.crackDye = CRACK_DYE * signals.snareStrength;
}

// The filament is the stretch of the Lissajous curve this frame covers, colored by leadHue.
function mapLead(signals: Readonly<HubSignals>, dtSeconds: number, out: TidepoolLoomValues): void {
    lissajous(signals.time * LEAD_PATH_SPEED, pathB);
    lissajous((signals.time - dtSeconds) * LEAD_PATH_SPEED, pathA);
    out.leadAx = pathA.x;
    out.leadAy = pathA.y;
    out.leadBx = pathB.x;
    out.leadBy = pathB.y;
    hueToRgb(signals.leadHue, hueColor);
    const amount = LEAD_DYE_RATE * dtSeconds * signals.lead;
    out.leadDyeR = hueColor.r * amount;
    out.leadDyeG = hueColor.g * amount;
    out.leadDyeB = hueColor.b * amount;
    const dx = pathB.x - pathA.x;
    const dy = pathB.y - pathA.y;
    const length = Math.hypot(dx, dy);
    const push = length > 1e-6 ? (LEAD_PUSH * signals.lead) / length : 0;
    out.leadPushX = dx * push;
    out.leadPushY = dy * push;
}
