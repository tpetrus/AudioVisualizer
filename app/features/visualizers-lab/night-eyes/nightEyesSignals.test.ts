import { describe, expect, it } from 'vitest';
import { SIGNAL_NEVER, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import type { MutableReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import { describeLabReactions, LabScript } from '~/test/labReactions';
import { labTestSignals } from '~/test/labThree';
import type { LabFrame } from '../core/labTypes';
import { nightEyesControls } from './nightEyesControls';
import { nightEyesCrowdLight } from './nightEyesEyes';
import { layoutNightEyes } from './nightEyesLayout';
import { NightEyesMapper } from './nightEyesSignals';

const CATS = layoutNightEyes(16 / 9, 48);
// The most the crowd's mean ear twitch can show at the default count, with the fine layers full.
const EARS_RANGE = 0.28;

// The reactions a case sets by hand.
type Scripted = Partial<MutableReactionSignals>;

// A frame at the set's peak, where the cats are as lively as they get, with the sliders and reactions asked for.
function frameWith(params: Record<string, number> = {}, reactions: Scripted = {}) {
    const script = new LabScript(true, nightEyesControls);
    Object.assign(script.reactions, { phaseScale: 1 }, reactions);
    script.frame.shape = script.reactions.shape;
    script.frame.params = { ...script.frame.params, ...params };
    script.frame.glint = script.reactions.high;
    return script.frame;
}

// Drives a mapper on a clock: `step` is asked for the hub values and the reactions at each time.
function rig(params: Record<string, number> = {}, fps = 60) {
    const mapper = new NightEyesMapper(48);
    mapper.setCrowd(CATS);
    const frame = frameWith(params);
    const rest = { ...frame.reactions };
    let time = 0;
    const step = (reactions: Scripted = {}, age = SIGNAL_NEVER, values: Partial<HubSignals> = {}) => {
        time += 1 / fps;
        const shape = { cue: rest.shape.cue, transitionAge: age };
        Object.assign(frame.reactions, rest, { shape }, reactions);
        return mapper.map(labTestSignals({ time, beatPosition: time * 2, ...values }), 1 / fps, frame);
    };
    const run = (seconds: number, reactions: Scripted = {}) => {
        let result = step(reactions);
        for (let i = 1; i < Math.round(seconds * fps); i++) result = step(reactions);
        return result;
    };
    // The slider values, which a case may change between steps.
    const settings = frame.params as Record<string, number>;
    return { mapper, step, run, settings, frame };
}

// One channel of the cat's slot.
function read(mapper: NightEyesMapper, cat: number, array: 'eye' | 'pose', channel: number): number {
    const slot = mapper.values.order.indexOf(cat);
    return mapper.values[array][slot * 4 + channel];
}

function closedCount(eye: Float32Array, count: number): number {
    let closed = 0;
    for (let slot = 0; slot < count; slot++) if (eye[slot * 4] < 0.5) closed++;
    return closed;
}

describeLabReactions('Night Eyes', {
    controls: nightEyesControls,
    create() {
        const mapper = new NightEyesMapper(48);
        mapper.setCrowd(CATS);
        return {
            step: (signals, dt, frame) => void mapper.map(signals, dt, frame),
            read: () => {
                const { count, eye, pose, pupil, bob, pace, stare, glint, core, flash } = mapper.values;
                let [ears, open, iris, gaze, tilt, rise] = [0, 0, 0, 0, 0, 0];
                for (let at = 0; at < count * 4; at += 4) {
                    ears += Math.abs(eye[at + 3]) / count;
                    open += eye[at] / count;
                    iris += eye[at + 2] / count;
                    gaze += pose[at] / count;
                    tilt += pose[at + 2] / count;
                    rise += pose[at + 3] / count;
                }
                return { pupil, bob, ears, open, iris, gaze, tilt, rise, pace, stare, glint, core, flash };
            },
        };
    },
    moves: {
        swell: { output: 'pupil', range: 1, direction: 1 },
        kick: { output: 'bob', range: 0.11, direction: 1 },
        high: { output: 'ears', range: EARS_RANGE, direction: 1 },
        phase: { output: 'pace', range: 0.5, direction: 1 },
        cue: { output: 'stare', range: 1, direction: 1 },
    },
    sceneLight: ['flash'],
    glints: ['glint'],
    wobbles: ['ears'],
    // The gaze wanders on a clock of its own, which runs faster in a fuller section and so ends up elsewhere.
    keeps: ['gaze', 'tilt', 'rise'],
});

describe('NightEyesMapper crowd', () => {
    it('shows the slider count, farthest first, within its limits', () => {
        const { mapper, step, settings } = rig();
        expect(step().count).toBe(28);
        const version = mapper.values.version;
        expect(step().version).toBe(version);
        for (const [asked, shown] of [
            [1, 12],
            [200, 48],
            [30.4, 30],
            [NaN, 48],
        ]) {
            settings.cats = asked;
            const values = step();
            expect(values.count).toBe(shown);
            const slots = [...values.order.subarray(0, shown)];
            expect([...slots].sort((a, b) => a - b)).toEqual([...Array(shown).keys()]);
            const depths = slots.map((cat) => CATS[cat].depth);
            expect(depths).toEqual([...depths].sort((a, b) => a - b));
        }
    });
});

describe('NightEyesMapper pupils', () => {
    it('widen with the bass swell, as far as the reach slider allows', () => {
        const quiet = rig().run(1, { swell: 0.1 }).eye[1];
        expect(rig().run(1, { swell: 0.9 }).eye[1]).toBeGreaterThan(quiet + 0.5);
        expect(rig({ reach: 0 }).run(1, { swell: 1 }).eye[1]).toBeCloseTo(0.04, 5);
        const far = rig({ reach: 1.5 }).run(1, { swell: 1 }).eye;
        for (let slot = 0; slot < 28; slot++) expect(far[slot * 4 + 1]).toBeLessThanOrEqual(1);
    });

    // The numbers sent to the shader, before the canvas clips the brightest irises (see the concept's note).
    it('keep the computed light of the crowd steady while the bass swings', () => {
        const place = new Float32Array(48 * 4);
        const { step, mapper } = rig({ cats: 48, blink: 0 });
        step();
        for (let slot = 0; slot < 48; slot++) {
            const cat = CATS[mapper.values.order[slot]];
            place.set([cat.x, cat.y, 0, cat.size], slot * 4);
        }
        let low = Infinity;
        let high = 0;
        for (let i = 0; i < 600; i++) {
            const swell = 0.5 - 0.5 * Math.cos(i / 20);
            const light = nightEyesCrowdLight(place, step({ swell }).eye, 48, 14);
            low = Math.min(low, light);
            high = Math.max(high, light);
        }
        expect(high / low).toBeLessThan(1.02);
    });

    it('agree at 30 and 60 fps', () => {
        const slow = rig({}, 30).run(0.2, { swell: 0.8, kickStrength: 1, kickAge: 0, high: 1 });
        const fast = rig({}, 60).run(0.2, { swell: 0.8, kickStrength: 1, kickAge: 0, high: 1 });
        expect(slow.eye[1]).toBeCloseTo(fast.eye[1], 5);
        expect(slow.bob).toBeCloseTo(fast.bob, 5);
    });
});

describe('NightEyesMapper blinks', () => {
    // 200 BPM, with the busiest blink setting.
    it('never close more than a quarter of the pairs, whatever the count', () => {
        for (let cats = 12; cats <= 48; cats++) {
            const { mapper, frame } = rig({ cats, blink: 1.5 });
            let most = 0;
            for (let i = 0; i < 1500; i++) {
                const values = mapper.map(labTestSignals({ beatPosition: i * 0.011 }), 1 / 60, frame);
                most = Math.max(most, closedCount(values.eye, values.count));
            }
            expect(most).toBeGreaterThan(0);
            expect(most).toBeLessThanOrEqual(Math.floor(cats / 4));
        }
    });

    it('move continuously, also across beats and far into a session', () => {
        for (const start of [0, 1e5]) {
            const { mapper, frame } = rig({ cats: 48 });
            const before = new Float32Array(48);
            for (let i = 0; i <= 600; i++) {
                const values = mapper.map(labTestSignals({ beatPosition: start + i * 0.01 }), 1 / 60, frame);
                for (let slot = 0; slot < 48; slot++) {
                    const open = values.eye[slot * 4];
                    if (i > 0) expect(Math.abs(open - before[slot])).toBeLessThan(0.12);
                    before[slot] = open;
                }
            }
        }
    });

    it('cross the crowd from left to right once a beat', () => {
        const { mapper, frame } = rig({ cats: 48, blink: 1.5 });
        const xAt = (beat: number) => {
            const values = mapper.map(labTestSignals({ beatPosition: beat }), 1 / 60, frame);
            const closed = [...values.order].filter((cat, slot) => cat !== 0 && values.eye[slot * 4] < 0.5);
            return closed.reduce((sum, cat) => sum + CATS[cat].x, 0) / closed.length;
        };
        expect(xAt(4.2)).toBeLessThan(xAt(4.5));
        expect(xAt(4.5)).toBeLessThan(xAt(4.8));
    });

    it('stop at amount 0 and only squint at a small amount', () => {
        for (const blink of [0, 0.4]) {
            const { mapper, step } = rig({ blink });
            let lowest = 1;
            for (let i = 0; i < 400; i++) {
                step();
                for (let slot = 0; slot < mapper.values.count; slot++) {
                    lowest = Math.min(lowest, mapper.values.eye[slot * 4]);
                }
            }
            expect(lowest).toBeCloseTo(1 - blink, 1);
        }
    });

    it('leave the late cat slow and behind the wave', () => {
        const { mapper, frame } = rig();
        let shut = 0;
        for (let i = 0; i < 200; i++) {
            mapper.map(labTestSignals({ beatPosition: i * 0.01 }), 1 / 60, frame);
            if (read(mapper, 0, 'eye', 0) < 0.5) shut++;
        }
        // Closed for about half a beat in every two, far longer than the 0.14 of the others.
        expect(shut).toBeGreaterThan(40);
        expect(shut).toBeLessThan(60);
    });
});

describe('NightEyesMapper shape change', () => {
    const gazes = (mapper: NightEyesMapper) => {
        let sum = 0;
        for (let slot = 0; slot < mapper.values.count; slot++) sum += Math.abs(mapper.values.pose[slot * 4]);
        return sum / mapper.values.count;
    };

    it('turns every pair to the camera, holds, and lets them drift away again', () => {
        const { mapper, step } = rig();
        const run = (from: number, to: number) => {
            for (let age = from; age < to; age += 1 / 60) step({}, age);
        };
        step();
        const wandering = gazes(mapper);
        expect(wandering).toBeGreaterThan(0.3);

        run(0, 0.9);
        // Most have turned; the late cat has not started.
        expect(Math.abs(read(mapper, 0, 'pose', 0))).toBeGreaterThan(0.1);
        expect(Math.abs(read(mapper, 1, 'pose', 0))).toBeLessThan(0.05);
        run(0.9, 2.3);
        expect(gazes(mapper)).toBeLessThan(0.02);
        expect(read(mapper, 0, 'pose', 3)).toBeGreaterThan(0.1);
        for (let slot = 0; slot < mapper.values.count; slot++)
            expect(mapper.values.eye[slot * 4]).toBeGreaterThan(0.95);
        run(2.3, 6);
        expect(gazes(mapper)).toBeGreaterThan(0.3);
    });

    it('does not snap when a new change restarts the age', () => {
        const { mapper, step } = rig();
        // The second change starts 3 seconds after the first, the closest the set director allows. Rise follows the turn.
        let before = 0;
        let biggest = 0;
        let lowest = 1;
        for (let i = 0; i < 300; i++) {
            step({}, i < 180 ? i / 60 : (i - 180) / 60);
            const rise = read(mapper, 1, 'pose', 3);
            if (i > 0) biggest = Math.max(biggest, Math.abs(rise - before));
            if (i > 170 && i < 220) lowest = Math.min(lowest, rise);
            before = rise;
        }
        expect(biggest).toBeLessThan(0.014);
        expect(lowest).toBeGreaterThan(0.02);
    });
});

describe('NightEyesMapper accents and robustness', () => {
    it('bobs a few heads on a kick and twitches ears with the fine layers', () => {
        const still = rig().run(1).pose.slice();
        const kicked = rig().run(1, { kickStrength: 1, kickAge: 0 }).pose;
        const bobbed = still.filter((rise, i) => i % 4 === 3 && kicked[i] < rise - 0.05).length;
        expect(bobbed).toBeGreaterThan(2);
        expect(bobbed).toBeLessThan(18);

        const ears = (high: number, intensity = 1) => {
            const { mapper, step, frame } = rig();
            frame.settings = { focused: true, intensity };
            frame.glint = high * intensity;
            let sum = 0;
            for (let i = 0; i < 600; i++) {
                step({ high });
                for (let slot = 0; slot < mapper.values.count; slot++) sum += Math.abs(mapper.values.eye[slot * 4 + 3]);
            }
            return sum;
        };
        expect(ears(1)).toBeGreaterThan(2 * ears(0));
        // The ears are motion, so turning the flash off keeps them.
        expect(ears(1, 0)).toBe(ears(1));
    });

    it('lets a kick die away, and eases the heads back when the reactions go to rest', () => {
        const { step, run } = rig();
        const hit = run(0.1, { kickStrength: 1, kickAge: 0 }).bob;
        expect(run(0.5, { kickStrength: 1, kickAge: 1 }).bob).toBeLessThan(hit / 4);
        const full = run(0.2, { kickStrength: 1, kickAge: 0 }).bob;
        const eased = step().bob;
        expect(eased).toBeGreaterThan(full / 2);
        expect(run(1).bob).toBeLessThan(0.001);
    });

    it('looks about more slowly in a warm-up than at the peak', () => {
        const gaze = (phaseScale: number) => {
            const { run } = rig();
            const before = run(1, { phaseScale }).pose.slice();
            const after = run(0.5, { phaseScale }).pose;
            return before.reduce((sum, value, i) => sum + Math.abs(after[i] - value), 0);
        };
        expect(gaze(0.5)).toBeLessThan(gaze(1));
    });

    it('passes the glint and the core pulse on', () => {
        const { step, frame } = rig();
        frame.glint = 0.4;
        const values = step({ corePulse: 0.8, phaseScale: 0.5 });
        expect(values.glint).toBeCloseTo(0.4);
        expect(values.core).toBeCloseTo(0.4);
    });

    it('changes scene-wide light only through flash, even with fast kicks', () => {
        const { step } = rig();
        for (let i = 0; i < 120; i++)
            expect(step({ kickStrength: i % 10 === 0 ? 1 : 0, kickAge: 0, corePulse: 1 }).flash).toBe(0);
        expect(step({}, SIGNAL_NEVER, { flash: 0.6 }).flash).toBeCloseTo(0.6);
    });

    it('keeps moving through silence and 30 s of steady bass', () => {
        for (const reactions of [{}, { swell: 1 }]) {
            const { run } = rig();
            const before = run(29, reactions).pose.slice();
            const after = run(1, reactions).pose;
            expect(after).not.toEqual(before);
            expect(after.every(Number.isFinite)).toBe(true);
        }
    });

    it('does not jump when the lock comes or goes or barPhase jumps', () => {
        const { step } = rig();
        for (let i = 0; i < 60; i++) step({ swell: 0.5 });
        const before = step({ swell: 0.5 }, SIGNAL_NEVER, { locked: false, barPhase: 0.1 });
        const eye = before.eye.slice();
        const pose = before.pose.slice();
        const locked = { locked: true, tempo: 128, barPhase: 0.9, beatPhase: 0.7 };
        const after = step({ swell: 0.5 }, SIGNAL_NEVER, locked);
        for (let i = 0; i < 28 * 4; i++) {
            expect(Math.abs(after.pose[i] - pose[i])).toBeLessThan(0.05);
            if (i % 4 === 1) expect(Math.abs(after.eye[i] - eye[i])).toBeLessThan(0.01);
        }
    });

    it('stays finite for input that is not', () => {
        const mapper = new NightEyesMapper(24);
        mapper.setCrowd(layoutNightEyes(1, 24));
        const bad = labTestSignals({ time: NaN, beatPosition: Infinity, flash: NaN });
        const frame: LabFrame = {
            ...frameWith(
                { cats: Infinity, reach: NaN, blink: NaN },
                {
                    swell: NaN,
                    kickStrength: NaN,
                    kickAge: NaN,
                    high: NaN,
                    corePulse: Infinity,
                    phaseScale: NaN,
                    shape: { cue: new LabScript(true).reactions.shape.cue, transitionAge: NaN },
                },
            ),
            glint: NaN,
        };
        for (const dt of [NaN, 0, -1]) {
            const values = mapper.map(bad, dt, frame);
            expect(values.eye.every(Number.isFinite)).toBe(true);
            expect(values.pose.every(Number.isFinite)).toBe(true);
            for (const value of [values.pupil, values.bob, values.pace, values.glint, values.core, values.flash]) {
                expect(Number.isFinite(value)).toBe(true);
            }
        }
    });
});
