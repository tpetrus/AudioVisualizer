import { describe, expect, it } from 'vitest';
import { describeLabReactions, LabScript } from '~/test/labReactions';
import { labTestSignals } from '~/test/labThree';
import { SIGNAL_NEVER, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import type { MutableReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import { YARN_CHASE_CONTROLS } from './yarnChaseControls';
import { PAW_U, YarnChaseMapper, type YarnChaseValues } from './yarnChaseSignals';
import { yarnChasePath } from './yarnChasePath';

const PARAMS = { wave: 1, jitter: 1, tangle: 1 };

type Reactions = Partial<MutableReactionSignals>;

interface Run {
    seconds?: number;
    fps?: number;
    signals?: (time: number) => Partial<HubSignals>;
    reactions?: (time: number) => Reactions;
    params?: Record<string, number>;
    tension?: number;
    age?: (time: number) => number;
    mapper?: YarnChaseMapper;
    each?: (values: YarnChaseValues, time: number) => void;
}

// A scripted host at the set's peak, where the chase is at full size.
function host(): LabScript {
    const script = new LabScript(true, YARN_CHASE_CONTROLS);
    script.reactions.phaseScale = 1;
    return script;
}

function run({
    seconds = 2,
    fps = 60,
    signals = () => ({}),
    reactions = () => ({}),
    params = PARAMS,
    tension = 0,
    age = () => SIGNAL_NEVER,
    mapper = new YarnChaseMapper(),
    each,
}: Run = {}) {
    const script = host();
    const { frame } = script;
    frame.params = params;
    script.reactions.shape.cue = { ...script.reactions.shape.cue, tension };
    const frames = Math.round(seconds * fps);
    for (let i = 1; i <= frames; i++) {
        const time = i / fps;
        Object.assign(script.reactions, reactions(time));
        script.reactions.shape.transitionAge = age(time);
        const input = labTestSignals({ time, beatPosition: time * 2, ...signals(time) });
        const values = mapper.update(input, 1 / fps, frame);
        each?.(values, time);
    }
    return mapper.values;
}

// A kick every `every` seconds, the first at `from`, each held at `strength` as the rig holds it.
function kicks(every: number, { from = 0, strength = 1 } = {}) {
    let count = 0;
    return (time: number): Reactions => {
        if (time < from) return {};
        const hit = 1 + Math.floor((time - from) / every + 1e-9);
        const kickFired = hit > count;
        count = hit;
        const kickAge = Math.max(0, time - from - (hit - 1) * every);
        return { kickFired, kickCount: hit, kickStrength: strength, kickAge };
    };
}

function numbers(values: YarnChaseValues): number[] {
    const { path, ...rest } = values;
    const { dents, ...shape } = path;
    return [...Object.values(rest), ...Object.values(shape), ...dents] as number[];
}

function thread(values: YarnChaseValues) {
    return { ...yarnChasePath(PAW_U, values.path, { x: 0, y: 0, z: 0 }) };
}

// The largest change of any value between two consecutive frames.
function largestStep(options: Run): number {
    let previous: number[] | undefined;
    let most = 0;
    run({
        ...options,
        each: (values) => {
            const now = [
                values.pawX,
                values.pawY,
                values.lookX,
                values.lookY,
                values.tilt,
                values.headY,
                thread(values).y,
            ];
            if (previous) most = Math.max(most, ...now.map((value, i) => Math.abs(value - previous![i])));
            previous = now;
        },
    });
    return most;
}

describeLabReactions('Yarn Chase', {
    controls: YARN_CHASE_CONTROLS,
    create() {
        const mapper = new YarnChaseMapper();
        return {
            step: (signals, dt, frame) => void mapper.update(signals, dt, frame),
            read: () => {
                const { path, ...values } = mapper.values;
                const { wave, jitter, tangle, wind, bounce, roll } = path;
                return { ...values, wave, jitter, tangle, wind, bounce, roll };
            },
        };
    },
    moves: {
        swell: { output: 'wave', range: 0.34, direction: 1 },
        kick: { output: 'pawY', range: 1.05, direction: 1 },
        high: { output: 'jitter', range: 0.062, direction: 1 },
        phase: { output: 'bounce', range: 0.2, direction: 1 },
        cue: { output: 'wind', range: 1, direction: 1 },
    },
    sceneLight: ['glow'],
    glints: ['glint'],
    wobbles: ['jitter', 'wiggle', 'headX', 'earLeft', 'earRight', 'whisker'],
});

describe('YarnChaseMapper', () => {
    it('throws bigger waves with more swell, scaled by the wave slider', () => {
        const rest = run().path.wave;
        expect(run({ reactions: () => ({ swell: 1 }) }).path.wave).toBeGreaterThan(rest + 0.2);
        const off = run({ reactions: () => ({ swell: 1 }), params: { ...PARAMS, wave: 0 } });
        expect(off.path.wave).toBeCloseTo(rest);
    });

    it('shakes the thread and the ears with the fine layers, scaled by the jitter slider', () => {
        const busy = run({ seconds: 2.1, reactions: () => ({ high: 1 }) });
        expect(busy.path.jitter).toBeGreaterThan(0.03);
        const quiet = run({ seconds: 2.1 });
        expect(quiet.path.jitter).toBe(0);
        expect(busy.earLeft).not.toBeCloseTo(quiet.earLeft);
        expect(run({ reactions: () => ({ high: 1 }), params: { ...PARAMS, jitter: 0 } }).path.jitter).toBe(0);
    });

    it('widens the pupils on the core pulse, hops lower in a warm-up and glints the eyes', () => {
        expect(run({ reactions: () => ({ corePulse: 1 }) }).pupil).toBeGreaterThan(run().pupil + 0.2);
        const warmUp = run({ seconds: 2.25, reactions: () => ({ phaseScale: 0.5 }) });
        expect(warmUp.path.bounce).toBeCloseTo(0.75 * run({ seconds: 2.25 }).path.bounce);
        const script = host();
        script.frame.glint = 0.6;
        expect(new YarnChaseMapper().update(labTestSignals(), 1 / 60, script.frame).glint).toBe(0.6);
    });

    it('tangles, widens the pupils and wiggles as the build tension rises', () => {
        const rest = run();
        expect(rest.path.tangle).toBe(0);
        const half = run({ tension: 0.5 });
        const full = run({ tension: 1 });
        expect(full.path.tangle).toBeGreaterThan(half.path.tangle);
        expect(full.path.tangle).toBeLessThanOrEqual(1.5);
        expect(full.pupil).toBeGreaterThan(rest.pupil + 0.4);
        let wiggle = 0;
        run({ tension: 1, each: (values) => (wiggle = Math.max(wiggle, Math.abs(values.wiggle))) });
        expect(wiggle).toBeGreaterThan(0.1);
        expect(full.headY).toBeLessThan(rest.headY - 0.1);
        expect(run({ tension: 1, params: { ...PARAMS, tangle: 0 } }).path.tangle).toBe(0);
    });

    it('falls back to the default for a missing or broken slider and clamps a wild one', () => {
        const usual = run({ tension: 0.5 }).path.tangle;
        expect(run({ tension: 0.5, params: {} }).path.tangle).toBeCloseTo(usual);
        expect(run({ tension: 0.5, params: { tangle: NaN } }).path.tangle).toBeCloseTo(usual);
        expect(run({ tension: 0.5, params: { tangle: 99 } }).path.tangle).toBeLessThanOrEqual(1.5);
    });

    it('swings the paw up on a kick, sends a wave along the thread and lets both settle', () => {
        const still = run({ seconds: 2.1 });
        const hit = run({ seconds: 2.1, reactions: kicks(10, { from: 2 }) });
        expect(hit.pawY).toBeGreaterThan(still.pawY + 0.4);
        expect(hit.pawX).toBeLessThan(still.pawX - 0.3);
        expect(hit.path.dents[1]).toBeGreaterThan(0.3);
        const later = run({ seconds: 4, reactions: kicks(10, { from: 2 }) });
        expect(later.pawY).toBeCloseTo(run({ seconds: 4 }).pawY, 1);
        expect(later.path.dents[0]).toBeGreaterThan(1.5);
    });

    it('keeps one wave per kick and does nothing for one with no strength or no start', () => {
        const busy = run({ seconds: 2, reactions: kicks(0.4) });
        expect([busy.path.dents[1], busy.path.dents[3], busy.path.dents[5]].every((height) => height > 0)).toBe(true);
        expect(run({ reactions: () => ({ kickAge: 1, kickStrength: 1 }) }).path.dents[1]).toBe(0);
        expect(run({ reactions: () => ({ kickAge: 0.01, kickStrength: 1 }) }).path.dents[1]).toBe(0);
        expect(run({ reactions: kicks(10, { strength: 0 }) }).path.dents[1]).toBe(0);
    });

    it('grows the wave with a kick that is still rising, and lets it die when the source goes', () => {
        const rising = run({
            seconds: 0.1,
            reactions: (time) => ({ kickFired: time < 0.02, kickAge: time, kickStrength: time < 0.05 ? 0.2 : 1 }),
        });
        expect(rising.path.dents[1]).toBeCloseTo(0.6);
        const gone = run({
            seconds: 4,
            reactions: (time) =>
                time < 1
                    ? { kickFired: time < 0.02, kickAge: time, kickStrength: 1 }
                    : { kickFired: false, kickAge: SIGNAL_NEVER, kickStrength: 0 },
        });
        expect(gone.pawY).toBeCloseTo(run({ seconds: 4 }).pawY, 1);
    });

    it('does not swing at a kick of no strength, even after a real one', () => {
        const swing = (strength: number) => {
            const first = kicks(10);
            const second = kicks(10, { from: 1, strength });
            let highest = -Infinity;
            run({
                seconds: 2,
                reactions: (time) => (time < 1 ? first(time) : second(time)),
                each: (values, time) => {
                    if (time > 1) highest = Math.max(highest, values.pawAngle);
                },
            });
            return highest;
        };
        expect(swing(1)).toBeGreaterThan(swing(0) + 0.3);
    });

    it('taps on every beat and keeps the eyes on the thread without any kick', () => {
        let low = Infinity;
        let high = -Infinity;
        run({
            seconds: 6,
            each: (values) => {
                low = Math.min(low, values.pawY);
                high = Math.max(high, values.pawY);
            },
        });
        expect(high - low).toBeGreaterThan(0.12);
        const values = run({ seconds: 3 });
        // The thread lies below the eyes.
        expect(values.lookY).toBeLessThan(-0.4);
        expect(Math.abs(values.lookX)).toBeLessThanOrEqual(1);
    });

    it('agrees between 30 and 60 fps', () => {
        const reactions = () => {
            const kick = kicks(1);
            return (time: number) => ({ swell: 0.8, high: 0.5, ...kick(time) });
        };
        const slow = run({ seconds: 3.5, fps: 30, reactions: reactions(), tension: 0.6 });
        const fast = run({ seconds: 3.5, fps: 60, reactions: reactions(), tension: 0.6 });
        expect(slow.path.wave).toBeCloseTo(fast.path.wave, 3);
        expect(slow.path.tangle).toBeCloseTo(fast.path.tangle, 3);
        expect(slow.pupil).toBeCloseTo(fast.pupil, 2);
        expect(slow.pawX).toBeCloseTo(fast.pawX, 1);
        expect(slow.pawY).toBeCloseTo(fast.pawY, 1);
        expect(slow.lookY).toBeCloseTo(fast.lookY, 1);
    });

    it('keeps moving in silence and on 30 seconds of steady bass', () => {
        for (const reactions of [() => ({}), () => ({ swell: 1 })]) {
            const mapper = new YarnChaseMapper();
            const before = thread(run({ seconds: 29, reactions, mapper }));
            const after = thread(run({ seconds: 29.7, reactions, mapper: new YarnChaseMapper() }));
            expect(numbers(mapper.values).every(Number.isFinite)).toBe(true);
            expect(Math.abs(after.y - before.y)).toBeGreaterThan(0.01);
        }
    });

    it('does not jump when the lock comes or goes or the bar phase jumps', () => {
        const calm = largestStep({ seconds: 4 });
        const changing = largestStep({
            seconds: 4,
            signals: (t) => ({ locked: t > 1 && t < 3, tempo: t > 1 && t < 3 ? 120 : 0, barPhase: t > 2 ? 0.9 : 0.1 }),
        });
        expect(changing).toBeCloseTo(calm, 5);
        expect(calm).toBeLessThan(0.2);
    });

    it('stays continuous from one beat to the next at a huge beat position', () => {
        const signals = (t: number) => ({ beatPosition: 1e5 + t * 2, time: 1e4 + t });
        expect(largestStep({ seconds: 4, signals, tension: 1 })).toBeLessThan(0.45);
        expect(numbers(run({ signals })).every(Number.isFinite)).toBe(true);
    });

    it('stays finite for extreme and broken input', () => {
        const wild = { flash: 9, beatPosition: NaN, time: Infinity };
        const broken = { swell: NaN, high: Infinity, corePulse: NaN, phaseScale: -5, kickAge: NaN, kickFired: true };
        const mapper = new YarnChaseMapper();
        run({
            signals: () => wild,
            reactions: () => ({ ...broken, kickStrength: Infinity }),
            tension: NaN,
            age: () => NaN,
            mapper,
        });
        mapper.update(labTestSignals(wild), NaN, host().frame);
        mapper.update(labTestSignals(), 0, host().frame);
        expect(numbers(mapper.values).every(Number.isFinite)).toBe(true);
    });

    it('winds up at a shape change, stares at the ball and unravels again', () => {
        const age = (t: number) => (t > 1 ? t - 1 : SIGNAL_NEVER);
        let most = 0;
        let pupil = 0;
        let open = 1;
        const end = run({
            seconds: 8,
            age,
            each: (values) => {
                most = Math.max(most, values.path.wind);
                if (values.path.wind === 1) {
                    pupil = Math.max(pupil, values.pupil);
                    open = Math.min(open, values.open);
                }
            },
        });
        expect(most).toBe(1);
        expect(pupil).toBe(1);
        expect(open).toBe(1);
        expect(end.path.wind).toBe(0);
        expect(largestStep({ seconds: 8, age })).toBeLessThan(0.45);
    });

    it('blinks now and then', () => {
        let least = 1;
        run({ seconds: 6, each: (values) => (least = Math.min(least, values.open)) });
        expect(least).toBeLessThan(0.3);
    });

    it('changes scene-wide brightness with flash only, however fast the kicks', () => {
        let brightest = 0;
        run({ reactions: kicks(1 / 6), each: (values) => (brightest = Math.max(brightest, values.glow)) });
        expect(brightest).toBe(0);
        expect(run({ signals: () => ({ flash: 0.7 }) }).glow).toBe(0.7);
    });

    it('writes into one object', () => {
        const mapper = new YarnChaseMapper();
        expect(run({ mapper })).toBe(mapper.values);
    });

    it('does not burst the ball when another shape change starts while it unravels', () => {
        const winds: number[] = [];
        // The second change starts 3 seconds after the first, the closest the set director allows.
        run({
            seconds: 9,
            age: (time) => (time < 1 ? SIGNAL_NEVER : time < 4 ? time - 1 : time - 4),
            each: (values) => winds.push(values.path.wind),
        });
        const steps = winds.slice(1).map((wind, i) => Math.abs(wind - winds[i]));
        expect(Math.max(...steps)).toBeLessThan(0.05);
        expect(Math.max(...winds.slice(5 * 60))).toBe(1);
        expect(winds.at(-1)).toBe(0);
    });
});
