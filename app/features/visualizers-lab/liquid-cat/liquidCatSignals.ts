import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { hash01 } from '~/features/visualizers/shared/reactions/hash01';
import { followLevel } from '~/features/visualizers/shared/reactions/energyEnvelope';
import { beatJiggle, clamp01, idleSway, smooth01 } from '../core/cat/catMotion';
import { bodySwell, fineMotion, innerPulse, kickLevel, liveliness } from '../core/labReactions';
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
    // 0..1, how far the highs brighten the catch-lights in its eyes: small local light.
    glint: number;
    // 0.75 in a warm-up to 1 at the set's peak: how far the body jiggles and sways.
    liveliness: number;
}

export const LIQUID_CAT_FLASH_GAIN = 0.12;

const TAU = Math.PI * 2;
// The bass settles the body quickly and lets it rise again slowly, as a heavy liquid would.
const SAG_ATTACK_SECONDS = 0.09;
const SAG_RELEASE_SECONDS = 0.35;
// A kick dips the body and pushes the puddle out. It lands over a moment, so the dip never snaps.
const THUMP_ATTACK_SECONDS = 0.03;
const THUMP_RELEASE_SECONDS = 0.08;
const THUMP_DECAY = 7;
const THUMP_HEIGHT = 0.14;
const THUMP_PUDDLE = 0.3;
// How much wider the core pulse breathes the puddle.
const PULSE_PUDDLE = 0.2;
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
        glint: 0,
        liveliness: 1,
    };
    readonly pose: PoseBlend;
    private seenTransitions: number;
    // The swell as the heavy body follows it, and the newest kick as it lands.
    private bass = 0;
    private thump = 0;

    constructor({ cue }: LabFrame['shape']) {
        this.pose = new PoseBlend(cue.formationIndex);
        this.seenTransitions = cue.transitionCount;
    }

    step(signals: Readonly<HubSignals>, dtSeconds: number, frame: Readonly<LabFrame>): LiquidCatValues {
        const { values, pose } = this;
        const { params, reactions, shape } = frame;
        this.bass = followLevel(
            this.bass,
            clamp01(bodySwell(frame)),
            SAG_ATTACK_SECONDS,
            SAG_RELEASE_SECONDS,
            dtSeconds,
        );
        this.thump = followLevel(
            this.thump,
            clamp01(kickLevel(reactions, THUMP_DECAY)),
            THUMP_ATTACK_SECONDS,
            THUMP_RELEASE_SECONDS,
            dtSeconds,
        );
        const lively = liveliness(reactions);
        values.liveliness = lively;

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
        const jiggle = beatJiggle(signals.beatPosition, sag * lively);
        const headJiggle = beatJiggle(signals.beatPosition - HEAD_DELAY_BEATS, sag * lively);
        const breath = 0.012 * Math.sin(time * 1.7);
        values.squash = Math.max(
            0.25,
            (1 - SAG_HEIGHT * sag - THUMP_HEIGHT * this.thump + JIGGLE_HEIGHT * jiggle + breath) *
                (1 - MELT_HEIGHT * values.melt),
        );
        values.spread = SAG_SPREAD * sag + MELT_SPREAD * values.melt;
        const idle = IDLE_LEAN * idleSway(time, 1) * lively;
        values.lean = JIGGLE_LEAN * jiggle + idle;
        values.headLean = JIGGLE_LEAN * headJiggle + 1.6 * idle;
        values.puddle =
            0.25 * sag + 0.5 * values.melt + THUMP_PUDDLE * this.thump + PULSE_PUDDLE * clamp01(innerPulse(reactions));

        // The rings travel fast over the whole body, so reduced motion does without them.
        values.ripple = frame.reducedMotion ? 0 : clamp01(fineMotion(reactions)) * params.ripple;
        values.ripplePhase = (time * 9) % TAU;
        // Startled while it melts, whatever the pose's mood; otherwise it blinks.
        const resting = pose.eyes * (1 - blinkAt(time));
        values.eyes = resting + (1.25 - resting) * smooth01(values.melt * 2);
        // The tail shows the mood most: it swings half as wide in a warm-up as at the peak.
        values.tailSwing =
            (0.1 * Math.sin((TAU * signals.beatPosition) / 4) + 0.08 * idleSway(time, 2)) *
            clamp01(reactions.phaseScale);
        values.gloss = params.gloss;
        values.exposure = 1 + LIQUID_CAT_FLASH_GAIN * clamp01(signals.flash);
        values.glint = clamp01(frame.glint);
        return values;
    }
}
