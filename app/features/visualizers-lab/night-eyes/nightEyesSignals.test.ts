import { describe, expect, it } from 'vitest';
import { SIGNAL_NEVER, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { labTestSignals } from '~/test/labThree';
import { restingLabFrame } from '../core/labFrame';
import { nightEyesControls } from './nightEyesControls';
import { nightEyesCrowdLight } from './nightEyesEyes';
import { layoutNightEyes } from './nightEyesLayout';
import { NightEyesMapper } from './nightEyesSignals';

const CATS = layoutNightEyes(16 / 9, 48);
const DEFAULTS = restingLabFrame(nightEyesControls).params;
const NEVER = restingLabFrame(nightEyesControls).shape;

// Drives a mapper on a clock: `signals` is asked for the values at each time.
function rig(params: Record<string, number> = {}, fps = 60) {
    const mapper = new NightEyesMapper(48);
    mapper.setCrowd(CATS);
    const settings = { ...DEFAULTS, ...params };
    let time = 0;
    const step = (values: Partial<HubSignals> = {}, age = SIGNAL_NEVER) => {
        time += 1 / fps;
        return mapper.map(
            labTestSignals({ time, beatPosition: time * 2, ...values }),
            1 / fps,
            settings,
            age === SIGNAL_NEVER ? NEVER : { cue: NEVER.cue, transitionAge: age },
        );
    };
    const run = (seconds: number, values: Partial<HubSignals> = {}) => {
        let result = step(values);
        for (let i = 1; i < Math.round(seconds * fps); i++) result = step(values);
        return result;
    };
    return { mapper, step, run, settings };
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
    it('widen with sub or bass, as far as the reach slider allows', () => {
        const quiet = rig().run(1, { bass: 0.1 }).eye[1];
        expect(rig().run(1, { bass: 0.9 }).eye[1]).toBeGreaterThan(quiet + 0.5);
        expect(rig().run(1, { sub: 0.9 }).eye[1]).toBeGreaterThan(quiet + 0.5);
        expect(rig({ reach: 0 }).run(1, { bass: 1 }).eye[1]).toBeCloseTo(0.04, 5);
        const far = rig({ reach: 1.5 }).run(1, { bass: 1 }).eye;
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
            const bass = 0.5 - 0.5 * Math.cos(i / 20);
            const light = nightEyesCrowdLight(place, step({ bass }).eye, 48, 14);
            low = Math.min(low, light);
            high = Math.max(high, light);
        }
        expect(high / low).toBeLessThan(1.02);
    });

    it('agree at 30 and 60 fps', () => {
        const slow = rig({}, 30).run(0.2, { bass: 0.8 });
        const fast = rig({}, 60).run(0.2, { bass: 0.8 });
        expect(slow.eye[1]).toBeCloseTo(fast.eye[1], 5);
    });
});

describe('NightEyesMapper blinks', () => {
    // 200 BPM, with the busiest blink setting.
    it('never close more than a quarter of the pairs, whatever the count', () => {
        for (let cats = 12; cats <= 48; cats++) {
            const { mapper, settings } = rig({ cats, blink: 1.5 });
            let most = 0;
            for (let i = 0; i < 1500; i++) {
                const values = mapper.map(labTestSignals({ beatPosition: i * 0.011 }), 1 / 60, settings, NEVER);
                most = Math.max(most, closedCount(values.eye, values.count));
            }
            expect(most).toBeGreaterThan(0);
            expect(most).toBeLessThanOrEqual(Math.floor(cats / 4));
        }
    });

    it('move continuously, also across beats and far into a session', () => {
        for (const start of [0, 1e5]) {
            const { mapper, settings } = rig({ cats: 48 });
            const before = new Float32Array(48);
            for (let i = 0; i <= 600; i++) {
                const values = mapper.map(labTestSignals({ beatPosition: start + i * 0.01 }), 1 / 60, settings, NEVER);
                for (let slot = 0; slot < 48; slot++) {
                    const open = values.eye[slot * 4];
                    if (i > 0) expect(Math.abs(open - before[slot])).toBeLessThan(0.12);
                    before[slot] = open;
                }
            }
        }
    });

    it('cross the crowd from left to right once a beat', () => {
        const { mapper, settings } = rig({ cats: 48, blink: 1.5 });
        const xAt = (beat: number) => {
            const values = mapper.map(labTestSignals({ beatPosition: beat }), 1 / 60, settings, NEVER);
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
        const { mapper, settings } = rig();
        let shut = 0;
        for (let i = 0; i < 200; i++) {
            mapper.map(labTestSignals({ beatPosition: i * 0.01 }), 1 / 60, settings, NEVER);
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
    it('bobs a few heads on a kick and twitches ears with the hats', () => {
        const still = rig().run(1).pose.slice();
        const kicked = rig().run(1, { kickStrength: 1 }).pose;
        const bobbed = still.filter((rise, i) => i % 4 === 3 && kicked[i] < rise - 0.05).length;
        expect(bobbed).toBeGreaterThan(2);
        expect(bobbed).toBeLessThan(18);

        const ears = (hats: number) => {
            const { mapper, step } = rig();
            let sum = 0;
            for (let i = 0; i < 600; i++) {
                step({ hats });
                for (let slot = 0; slot < mapper.values.count; slot++) sum += Math.abs(mapper.values.eye[slot * 4 + 3]);
            }
            return sum;
        };
        expect(ears(1)).toBeGreaterThan(2 * ears(0));
    });

    it('changes scene-wide light only through flash, even with fast kicks', () => {
        const { step } = rig();
        for (let i = 0; i < 120; i++)
            expect(step({ kickStrength: i % 10 === 0 ? 1 : 0, snareStrength: 1 }).flash).toBe(0);
        expect(step({ flash: 0.6 }).flash).toBeCloseTo(0.6);
    });

    it('keeps moving through silence and 30 s of steady bass', () => {
        for (const values of [{}, { bass: 1, sub: 1 }]) {
            const { run } = rig();
            const before = run(29, values).pose.slice();
            const after = run(1, values).pose;
            expect(after).not.toEqual(before);
            expect(after.every(Number.isFinite)).toBe(true);
        }
    });

    it('does not jump when the lock comes or goes or barPhase jumps', () => {
        const { step } = rig();
        for (let i = 0; i < 60; i++) step({ bass: 0.5 });
        const before = step({ bass: 0.5, locked: false, barPhase: 0.1 });
        const eye = before.eye.slice();
        const pose = before.pose.slice();
        const after = step({ bass: 0.5, locked: true, tempo: 128, barPhase: 0.9, beatPhase: 0.7 });
        for (let i = 0; i < 28 * 4; i++) {
            expect(Math.abs(after.pose[i] - pose[i])).toBeLessThan(0.05);
            if (i % 4 === 1) expect(Math.abs(after.eye[i] - eye[i])).toBeLessThan(0.01);
        }
    });

    it('stays finite for input that is not', () => {
        const mapper = new NightEyesMapper(24);
        mapper.setCrowd(layoutNightEyes(1, 24));
        const bad = labTestSignals({ time: NaN, beatPosition: Infinity, bass: NaN, sub: Infinity, kickStrength: NaN });
        for (const dt of [NaN, 0, -1]) {
            const values = mapper.map(
                bad,
                dt,
                { cats: Infinity, reach: NaN, blink: NaN },
                {
                    cue: NEVER.cue,
                    transitionAge: NaN,
                },
            );
            expect(values.eye.every(Number.isFinite)).toBe(true);
            expect(values.pose.every(Number.isFinite)).toBe(true);
        }
    });
});
