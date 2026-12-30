import { describe, expect, it } from 'vitest';
import { labTestSignals } from '~/test/labThree';
import { restingLabFrame } from '../core/labFrame';
import type { LabFrame } from '../core/labTypes';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { liquidCatControls } from './liquidCatControls';
import { LIQUID_CAT_POSES } from './liquidCatPoses';
import { LIQUID_CAT_FLASH_GAIN, LiquidCatMotion } from './liquidCatSignals';

type Change = { params?: Record<string, number>; transitionAge?: number; transitionCount?: number; next?: number };

function frameOf({ params, transitionAge, transitionCount = 0, next = 1 }: Change = {}): LabFrame {
    const rest = restingLabFrame(liquidCatControls);
    return {
        ...rest,
        params: { ...rest.params, ...params },
        shape: {
            cue: { ...rest.shape.cue, transitionCount, nextFormationIndex: next },
            transitionAge: transitionAge ?? rest.shape.transitionAge,
        },
    };
}

// Plays `seconds` at 120 BPM and returns a copy of the values of every frame.
function play(
    seconds: number,
    at: (t: number) => Partial<HubSignals>,
    {
        fps = 60,
        frame = () => frameOf(),
        beat0 = 0,
        motion = new LiquidCatMotion(frameOf().shape),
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
        const signals = labTestSignals({ time: t, beatPosition: beat0 + t * 2, ...at(t) });
        rows.push({ ...motion.step(signals, 1 / fps, frame(t)), pose: [...motion.pose.current] });
    }
    return rows;
}

const range = (values: number[]) => Math.max(...values) - Math.min(...values);
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const biggestStep = (values: number[]) =>
    values.slice(1).reduce((most, value, i) => Math.max(most, Math.abs(value - values[i])), 0);

describe('LiquidCatMotion', () => {
    it('sags and spreads with the bass and rises again without it', () => {
        const rows = play(6, (t) => ({ bass: t < 3 ? 1 : 0 }));
        const loud = rows.slice(120, 180);
        const quiet = rows.slice(330);
        expect(mean(loud.map((r) => r.squash))).toBeLessThan(mean(quiet.map((r) => r.squash)) - 0.1);
        expect(loud[0].spread).toBeGreaterThan(0.3);
        expect(loud[0].puddle).toBeGreaterThan(0.2);
        expect(quiet.at(-1)!.spread).toBeLessThan(0.01);
    });

    it('jiggles on the beat in proportion to the bass, the head trailing the body', () => {
        const jiggle = (bass: number) =>
            range(
                play(4, () => ({ bass }))
                    .slice(120)
                    .map((r) => r.lean),
            );
        expect(jiggle(1)).toBeGreaterThan(1.6 * jiggle(0.5));
        expect(jiggle(0.5)).toBeGreaterThan(2 * jiggle(0));
        const rows = play(3, () => ({ sub: 1 })).slice(120, 150);
        const peak = (values: number[]) => values.indexOf(Math.max(...values));
        expect(peak(rows.map((r) => r.headLean))).toBeGreaterThan(peak(rows.map((r) => r.lean)));
    });

    it('ripples on hats only, scaled by the slider', () => {
        expect(play(1, () => ({ bass: 1, kickStrength: 1 })).at(-1)!.ripple).toBe(0);
        const hats = () => ({ hats: 1 });
        const rows = play(1, hats);
        expect(rows.at(-1)!.ripple).toBeCloseTo(1, 1);
        expect(rows.at(-1)!.ripplePhase).not.toBe(rows.at(-2)!.ripplePhase);
        expect(play(1, hats, { frame: () => frameOf({ params: { ripple: 0 } }) }).at(-1)!.ripple).toBe(0);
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
        const { shape } = frameOf();
        const motion = new LiquidCatMotion({ ...shape, cue: { ...shape.cue, formationIndex: 3 } });
        expect([...motion.pose.current]).toEqual([...LIQUID_CAT_POSES[3]]);
    });

    it('keeps moving in silence and blinks', () => {
        const awake = () => {
            const { shape } = frameOf();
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
        const steady = play(8, () => ({ bass: 0.8 }));
        const unsteady = play(8, (t) => ({
            bass: 0.8,
            locked: t > 2 && t < 5,
            tempo: t > 2 && t < 5 ? 124 : 0,
            beatPhase: t > 2 ? 0.9 : 0.1,
            barPhase: t > 4 ? 0.1 : 0.7,
        }));
        expect(unsteady).toEqual(steady);
    });

    it.each([0, 1e5])('stays finite and smooth for 30 s of steady bass from beat %d', (beat0) => {
        const rows = play(30, () => ({ sub: 1, bass: 1, hats: 1 }), { beat0 });
        for (const row of rows) {
            expect(Object.entries(row).every(([key, value]) => key === 'pose' || Number.isFinite(value))).toBe(true);
        }
        expect(range(rows.slice(-120).map((r) => r.lean))).toBeGreaterThan(0.05);
        expect(biggestStep(rows.map((r) => r.lean))).toBeLessThan(0.05);
    });

    it('stays upright enough at the largest sag, melting on top of it', () => {
        const rows = play(3, () => ({ bass: 1 }), {
            frame: (t) => frameOf({ params: { sag: 2 }, transitionAge: t, transitionCount: 1 }),
        });
        expect(Math.min(...rows.map((r) => r.squash))).toBeGreaterThanOrEqual(0.25);
    });

    it('agrees at 30 and 60 frames a second', () => {
        const at = (t: number) => ({ bass: t < 1 ? 1 : 0.2, hats: t < 1.5 ? 0.8 : 0 });
        const fast = play(2, at).at(-2)!;
        const slow = play(2, at, { fps: 30 }).at(-1)!;
        expect(slow.squash).toBeCloseTo(fast.squash, 1);
        expect(slow.spread).toBeCloseTo(fast.spread, 1);
        expect(slow.ripple).toBeCloseTo(fast.ripple, 1);
    });

    it('changes the scene brightness only with the flash', () => {
        const rows = play(3, (t) => ({ bass: 1, kickStrength: (t * 6) % 1, snareStrength: 1, hats: 1, lead: 1 }));
        expect(rows.every((r) => r.exposure === 1)).toBe(true);
        expect(play(1, () => ({ flash: 1 }))[0].exposure).toBeCloseTo(1 + LIQUID_CAT_FLASH_GAIN);
    });
});
