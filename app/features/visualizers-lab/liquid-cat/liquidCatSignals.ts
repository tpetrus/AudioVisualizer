import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { hash01 } from '~/features/visualizers/shared/reactions/hash01';
import { followLevel } from '~/features/visualizers/shared/reactions/energyEnvelope';
import { beatJiggle, clamp01, idleSway, smooth01 } from '../core/cat/catMotion';
import type { LabFrame } from '../core/labTypes';
import { PoseBlend } from './liquidCatPoses';

// Everything the shader and the camera need for one frame, beside the pose.
export interface LiquidCatValues {
    // Height of the body against its resting height, and how much wider the ground end is than the shoulders.
    squash: number;
    spread: number;
    // Sideways lean per unit of height, from the beat's jiggle and the slow idle sway.
    lean: number;
    // The same for the head and tail, a moment later: they trail the body like something heavy and soft.
    headLean: number;
    // 0..1, how molten the cat is in the middle of a pose change.
    melt: number;
    // Half-width of the puddle it stands in.
    puddle: number;
    // Height of the hat ripples and their travel in radians.
    ripple: number;
    ripplePhase: number;
    // How far the eyes are open: 0 closed, 1 open, above 1 startled.
    eyes: number;
    // Side-to-side offset of the tail tip, in world units.
    tailSwing: number;
    gloss: number;
    // Backdrop brightness; the only scene-wide brightness, and only flash moves it (AC7).
    exposure: number;
}

export const LIQUID_CAT_FLASH_GAIN = 0.12;

const TAU = Math.PI * 2;
// The bass settles the body quickly and lets it rise again slowly, as a heavy liquid would.
const SAG_ATTACK_SECONDS = 0.09;
const SAG_RELEASE_SECONDS = 0.35;
const RIPPLE_ATTACK_SECONDS = 0.02;
const RIPPLE_RELEASE_SECONDS = 0.22;
const SAG_HEIGHT = 0.2;
const SAG_SPREAD = 0.34;
const JIGGLE_LEAN = 0.13;
const JIGGLE_HEIGHT = 0.07;
const IDLE_LEAN = 0.025;
// Beats the head trails the body by.
const HEAD_DELAY_BEATS = 0.09;
const MELT_HEIGHT = 0.62;
const MELT_SPREAD = 0.75;
// A blink about every four seconds, at a different moment each time.
const BLINK_EVERY_SECONDS = 4;
const BLINK_SECONDS = 0.2;

function blinkAt(time: number): number {
    const slot = Math.floor(time / BLINK_EVERY_SECONDS);
    const start = hash01(slot, 7, 1) * (BLINK_EVERY_SECONDS - BLINK_SECONDS);
    const t = (time - slot * BLINK_EVERY_SECONDS - start) / BLINK_SECONDS;
    return t > 0 && t < 1 ? Math.sin(Math.PI * t) : 0;
}

// Turns the signals into the cat's motion. It keeps the smoothed levels and the pose change between frames; `values` and
// `pose` are written in place.
export class LiquidCatMotion {
    readonly values: LiquidCatValues = {
        squash: 1,
        spread: 0,
        lean: 0,
        headLean: 0,
        melt: 0,
        puddle: 0,
        ripple: 0,
        ripplePhase: 0,
        eyes: 1,
        tailSwing: 0,
        gloss: 1,
        exposure: 1,
    };
    readonly pose: PoseBlend;
    private seenTransitions: number;
    private bass = 0;
    private hats = 0;

    constructor({ cue }: LabFrame['shape']) {
        this.pose = new PoseBlend(cue.formationIndex);
        this.seenTransitions = cue.transitionCount;
    }

    step(signals: Readonly<HubSignals>, dtSeconds: number, { params, shape }: Readonly<LabFrame>): LiquidCatValues {
        const { values, pose } = this;
        this.bass = followLevel(
            this.bass,
            clamp01(Math.max(signals.sub, signals.bass)),
            SAG_ATTACK_SECONDS,
            SAG_RELEASE_SECONDS,
            dtSeconds,
        );
        this.hats = followLevel(
            this.hats,
            clamp01(signals.hats),
            RIPPLE_ATTACK_SECONDS,
            RIPPLE_RELEASE_SECONDS,
            dtSeconds,
        );

        const { cue, transitionAge } = shape;
        if (cue.transitionCount !== this.seenTransitions) {
            this.seenTransitions = cue.transitionCount;
            pose.headFor(cue.nextFormationIndex);
        }
        const morph = clamp01(transitionAge / cue.transitionSeconds);
        // The pose changes while the cat is a puddle, so no in-between shape is ever seen standing.
        pose.show(smooth01((morph - 0.2) / 0.6));
        values.melt = Math.pow(Math.sin(Math.PI * morph), 1.5);

        const sag = this.bass * params.sag;
        const time = signals.time;
        const jiggle = beatJiggle(signals.beatPosition, sag);
        const headJiggle = beatJiggle(signals.beatPosition - HEAD_DELAY_BEATS, sag);
        const breath = 0.012 * Math.sin(time * 1.7);
        values.squash = Math.max(
            0.25,
            (1 - SAG_HEIGHT * sag + JIGGLE_HEIGHT * jiggle + breath) * (1 - MELT_HEIGHT * values.melt),
        );
        values.spread = SAG_SPREAD * sag + MELT_SPREAD * values.melt;
        const idle = IDLE_LEAN * idleSway(time, 1);
        values.lean = JIGGLE_LEAN * jiggle + idle;
        values.headLean = JIGGLE_LEAN * headJiggle + 1.6 * idle;
        values.puddle = 0.25 * sag + 0.5 * values.melt;

        values.ripple = this.hats * params.ripple;
        values.ripplePhase = (time * 9) % TAU;
        // Startled while it melts, whatever the pose's mood; otherwise it blinks.
        const resting = pose.eyes * (1 - blinkAt(time));
        values.eyes = resting + (1.25 - resting) * smooth01(values.melt * 2);
        values.tailSwing = 0.1 * Math.sin((TAU * signals.beatPosition) / 4) + 0.08 * idleSway(time, 2);
        values.gloss = params.gloss;
        values.exposure = 1 + LIQUID_CAT_FLASH_GAIN * clamp01(signals.flash);
        return values;
    }
}
