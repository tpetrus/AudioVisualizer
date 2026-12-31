import { describe, expect, it } from 'vitest';
import { describeLabReactions, LabScript } from '~/test/labReactions';
import { labTestSignals } from '~/test/labThree';
import type { LabFrame } from '../core/labTypes';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { createShapeChangeState } from '~/features/visualizers/shared/reactions/shapeChanges';
import { DETAIL, type MutableReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import { liquidCatControls } from './liquidCatControls';
import { LIQUID_CAT_POSES } from './liquidCatPoses';
import { LIQUID_CAT_FLASH_GAIN, LiquidCatMotion } from './liquidCatSignals';

type Change = { params?: Record<string, number>; transitionAge?: number; transitionCount?: number; next?: number };

type Reactions = Partial<MutableReactionSignals>;
// What one moment plays: the hub fields the cat may read, and the reactions.
type Moment = Partial<HubSignals> & { reactions?: Reactions };

// A frame at the set's peak, where the cat moves at full size.
function frameOf(
    { params, transitionAge, transitionCount = 0, next = 1 }: Change = {},
    reactions: Reactions = {},
): LabFrame {
    const script = new LabScript(true, liquidCatControls);
    Object.assign(script.reactions, { phaseScale: 1 }, reactions);
    const { shape } = script.reactions;
    shape.cue = { ...shape.cue, transitionCount, nextFormationIndex: next };
    shape.transitionAge = transitionAge ?? shape.transitionAge;
    return { ...script.frame, params: { ...script.frame.params, ...params } };
}

// Plays `seconds` at 120 BPM and returns a copy of the values of every frame.
function play(
    seconds: number,
    at: (t: number) => Moment,
    {
        fps = 60,
        frame = () => frameOf(),
        beat0 = 0,
        motion = new LiquidCatMotion(createShapeChangeState()),
    }: {
        fps?: number;
        frame?: (t: number) => LabFrame;
        beat0?: number;
        motion?: LiquidCatMotion;
    } = {},
) {
    const rows = [];
    for (let i = 0; i < seconds * fps; i++) {
        const t = i / fps;
        const moment = at(t);
        const signals = labTestSignals({ time: t, beatPosition: beat0 + t * 2, ...moment });
        const shown = frame(t);
        Object.assign(shown.reactions, moment.reactions);
        rows.push({ ...motion.step(signals, 1 / fps, shown), pose: [...motion.pose.current] });
    }
    return rows;
}

const swell = (level: number): Moment => ({ reactions: { swell: level } });

function hats(level: number): Moment {
    const detail = new Float32Array(4);
    detail[DETAIL.hats] = level;
    return { reactions: { detail } };
}

const range = (values: number[]) => Math.max(...values) - Math.min(...values);
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const biggestStep = (values: number[]) =>
    values.slice(1).reduce((most, value, i) => Math.max(most, Math.abs(value - values[i])), 0);

describe('LiquidCatMotion', () => {
    it('sags and spreads with the swell and rises again without it', () => {
        const rows = play(6, (t) => swell(t < 3 ? 1 : 0));
        const loud = rows.slice(120, 180);
        const quiet = rows.slice(330);
        expect(mean(loud.map((r) => r.squash))).toBeLessThan(mean(quiet.map((r) => r.squash)) - 0.1);
        expect(loud[0].spread).toBeGreaterThan(0.3);
        expect(loud[0].puddle).toBeGreaterThan(0.2);
        expect(quiet.at(-1)!.spread).toBeLessThan(0.01);
    });

    it('jiggles on the beat in proportion to the swell, the head trailing the body', () => {
        const jiggle = (level: number) =>
            range(
                play(4, () => swell(level))
                    .slice(120)
                    .map((r) => r.lean),
            );
        expect(jiggle(1)).toBeGreaterThan(1.6 * jiggle(0.5));
        expect(jiggle(0.5)).toBeGreaterThan(2 * jiggle(0));
        const rows = play(3, () => swell(1)).slice(120, 150);
        const peak = (values: number[]) => values.indexOf(Math.max(...values));
        expect(peak(rows.map((r) => r.headLean))).toBeGreaterThan(peak(rows.map((r) => r.lean)));
    });

    it('ripples on the fine layers only, scaled by the slider', () => {
        expect(play(1, () => ({ reactions: { swell: 1, kickStrength: 1, kickAge: 0 } })).at(-1)!.ripple).toBe(0);
        const rows = play(1, () => hats(1));
        expect(rows.at(-1)!.ripple).toBe(1);
        expect(rows.at(-1)!.ripplePhase).not.toBe(rows.at(-2)!.ripplePhase);
        expect(play(1, () => ({ reactions: { high: 0.5 } })).at(-1)!.ripple).toBe(0.5);
        expect(play(1, () => hats(1), { frame: () => frameOf({ params: { ripple: 0 } }) }).at(-1)!.ripple).toBe(0);
    });

    it('dips and spreads its puddle on a kick without snapping, then recovers', () => {
        const kick = (t: number) => ({
            reactions: { kickStrength: t < 1 ? 0 : 1, kickAge: t < 1 ? 1e3 : t - 1 },
        });
        const rows = play(3, kick);
        const calm = play(3, () => ({}));
        const dip = rows.map((r, i) => calm[i].squash - r.squash);
        expect(Math.max(...dip)).toBeGreaterThan(0.07);
        expect(biggestStep(dip)).toBeLessThan(0.07);
        expect(dip.at(-1)).toBeCloseTo(0);
        expect(Math.max(...rows.map((r) => r.puddle))).toBeGreaterThan(0.15);
    });

    it('breathes its puddle on the core pulse, moves less in a warm-up and glints its eyes', () => {
        expect(play(1, () => ({ reactions: { corePulse: 1 } })).at(-1)!.puddle).toBeGreaterThan(0.15);
        const warmUp = play(1, () => ({ reactions: { phaseScale: 0.5 } })).at(-1)!;
        const peak = play(1, () => ({})).at(-1)!;
        expect(warmUp.tailSwing).toBeCloseTo(0.5 * peak.tailSwing);
        expect(warmUp.liveliness).toBe(0.75);
        const glinting = () => ({ ...frameOf(), glint: 0.6 });
        expect(play(1, () => ({}), { frame: glinting }).at(-1)!.glint).toBe(0.6);
    });

    it('melts through a shape change and settles in the next pose', () => {
        const rows = play(6, () => ({}), {
            frame: (t) => (t < 1 ? frameOf() : frameOf({ transitionAge: t - 1, transitionCount: 1, next: 2 })),
        });
        expect(rows[30].melt).toBeCloseTo(0);
        expect(rows[120].melt).toBeCloseTo(1);
        expect(rows[120].squash).toBeLessThan(0.5);
        expect(rows[120].eyes).toBeGreaterThan(1);
        expect(rows.at(-1)!.melt).toBeCloseTo(0);
        expect(rows.at(-1)!.pose).toEqual([...LIQUID_CAT_POSES[2]]);
        // Nothing jumps on the way.
        for (const key of ['melt', 'squash', 'spread', 'eyes'] as const) {
            expect(biggestStep(rows.map((r) => r[key]))).toBeLessThan(0.15);
        }
        rows[0].pose.forEach((_, i) => expect(biggestStep(rows.map((r) => r.pose[i]))).toBeLessThan(0.06));
    });

    it('starts in the formation the director shows', () => {
        const shape = createShapeChangeState();
        const motion = new LiquidCatMotion({ ...shape, cue: { ...shape.cue, formationIndex: 3 } });
        expect([...motion.pose.current]).toEqual([...LIQUID_CAT_POSES[3]]);
    });

    it('keeps moving in silence and blinks', () => {
        const awake = () => {
            const shape = createShapeChangeState();
            return new LiquidCatMotion({ ...shape, cue: { ...shape.cue, formationIndex: 1 } });
        };
        const rows = play(30, () => ({}), { motion: awake() });
        expect(range(rows.map((r) => r.lean))).toBeGreaterThan(0.01);
        expect(range(rows.map((r) => r.squash))).toBeGreaterThan(0.01);
        expect(range(rows.map((r) => r.tailSwing))).toBeGreaterThan(0.1);
        const eyes = rows.map((r) => r.eyes);
        expect(Math.min(...eyes)).toBeLessThan(0.2);
        expect(mean(eyes)).toBeGreaterThan(0.9);
    });

    it('does not jump when the lock comes, goes, or moves the bar', () => {
        const steady = play(8, () => swell(0.8));
        const unsteady = play(8, (t) => ({
            ...swell(0.8),
            locked: t > 2 && t < 5,
            tempo: t > 2 && t < 5 ? 124 : 0,
            beatPhase: t > 2 ? 0.9 : 0.1,
            barPhase: t > 4 ? 0.1 : 0.7,
        }));
        expect(unsteady).toEqual(steady);
    });

    it.each([0, 1e5])('stays finite and smooth for 30 s of steady bass from beat %d', (beat0) => {
        const rows = play(30, () => ({ reactions: { swell: 1, high: 1 } }), { beat0 });
        for (const row of rows) {
            expect(Object.entries(row).every(([key, value]) => key === 'pose' || Number.isFinite(value))).toBe(true);
        }
        expect(range(rows.slice(-120).map((r) => r.lean))).toBeGreaterThan(0.05);
        expect(biggestStep(rows.map((r) => r.lean))).toBeLessThan(0.05);
    });

    it('stays upright enough at the largest sag, melting on top of it', () => {
        const rows = play(3, () => ({ reactions: { swell: 1, kickStrength: 1, kickAge: 0 } }), {
            frame: (t) => frameOf({ params: { sag: 2 }, transitionAge: t, transitionCount: 1 }),
        });
        expect(Math.min(...rows.map((r) => r.squash))).toBeGreaterThanOrEqual(0.25);
    });

    it('agrees at 30 and 60 frames a second', () => {
        const at = (t: number) => ({ reactions: { swell: t < 1 ? 1 : 0.2, high: t < 1.5 ? 0.8 : 0 } });
        const fast = play(2, at).at(-2)!;
        const slow = play(2, at, { fps: 30 }).at(-1)!;
        expect(slow.squash).toBeCloseTo(fast.squash, 1);
        expect(slow.spread).toBeCloseTo(fast.spread, 1);
        expect(slow.ripple).toBeCloseTo(fast.ripple, 1);
    });

    it('changes the scene brightness only with the flash', () => {
        const rows = play(3, (t) => ({
            snareStrength: 1,
            lead: 1,
            reactions: { swell: 1, kickStrength: (t * 6) % 1, kickAge: t % 0.2, corePulse: 1, high: 1 },
        }));
        expect(rows.every((r) => r.exposure === 1)).toBe(true);
        expect(play(1, () => ({ flash: 1 }))[0].exposure).toBeCloseTo(1 + LIQUID_CAT_FLASH_GAIN);
    });
});

describeLabReactions('Liquid Cat', {
    controls: liquidCatControls,
    create() {
        const motion = new LiquidCatMotion(createShapeChangeState());
        return {
            step: (signals, dt, frame) => void motion.step(signals, dt, frame),
            read: () => ({ ...motion.values }),
        };
    },
    moves: {
        swell: { output: 'squash', range: 0.75, direction: -1 },
        kick: { output: 'puddle', range: 1, direction: 1 },
        high: { output: 'ripple', range: 1, direction: 1 },
        phase: { output: 'tailSwing', range: 0.36, direction: 1 },
        cue: { output: 'melt', range: 1, direction: 1 },
    },
    sceneLight: ['exposure'],
    glints: ['glint'],
    wobbles: ['ripple'],
    // Each pose has its own look in the eyes, and the pose a transition left stays.
    keeps: ['eyes'],
});
