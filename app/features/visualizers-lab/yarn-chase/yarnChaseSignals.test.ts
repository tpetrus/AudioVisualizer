import { describe, expect, it } from 'vitest';
import { labTestSignals } from '~/test/labThree';
import { SIGNAL_NEVER, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { createShapeChangeState } from '~/features/visualizers/shared/reactions/shapeChanges';
import { PAW_U, YarnChaseMapper, type YarnChaseValues } from './yarnChaseSignals';
import { yarnChasePath } from './yarnChasePath';

const PARAMS = { wave: 1, jitter: 1, tangle: 1 };

interface Run {
    seconds?: number;
    fps?: number;
    signals?: (time: number) => Partial<HubSignals>;
    params?: Record<string, number>;
    tension?: number;
    age?: (time: number) => number;
    mapper?: YarnChaseMapper;
    each?: (values: YarnChaseValues, time: number) => void;
}

function run({
    seconds = 2,
    fps = 60,
    signals = () => ({}),
    params = PARAMS,
    tension = 0,
    age = () => SIGNAL_NEVER,
    mapper = new YarnChaseMapper(),
    each,
}: Run = {}) {
    const resting = createShapeChangeState();
    const frames = Math.round(seconds * fps);
    for (let i = 1; i <= frames; i++) {
        const time = i / fps;
        const shape = { cue: { ...resting.cue, tension }, transitionAge: age(time) };
        const input = labTestSignals({ time, beatPosition: time * 2, ...signals(time) });
        const values = mapper.update(input, 1 / fps, params, shape);
        each?.(values, time);
    }
    return mapper.values;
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

const kicks =
    (every: number) =>
    (time: number): Partial<HubSignals> => ({ kickAge: time % every, kickStrength: Math.exp(-(time % every) * 6) });

describe('YarnChaseMapper', () => {
    it('throws bigger waves with more bass or sub, scaled by the wave slider', () => {
        const rest = run().path.wave;
        expect(run({ signals: () => ({ bass: 1 }) }).path.wave).toBeGreaterThan(rest + 0.2);
        expect(run({ signals: () => ({ sub: 1 }) }).path.wave).toBeGreaterThan(rest + 0.2);
        const off = run({ signals: () => ({ bass: 1 }), params: { ...PARAMS, wave: 0 } });
        expect(off.path.wave).toBeCloseTo(rest);
    });

    it('shakes the thread and the ears with hats, scaled by the jitter slider', () => {
        const busy = run({ seconds: 2.1, signals: () => ({ hats: 1 }) });
        expect(busy.path.jitter).toBeGreaterThan(0.03);
        const quiet = run({ seconds: 2.1 });
        expect(quiet.path.jitter).toBe(0);
        expect(busy.earLeft).not.toBeCloseTo(quiet.earLeft);
        expect(run({ signals: () => ({ hats: 1 }), params: { ...PARAMS, jitter: 0 } }).path.jitter).toBe(0);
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
        const hit = run({ seconds: 2.1, signals: (t) => (t > 2 ? { kickAge: t - 2, kickStrength: 1 } : {}) });
        expect(hit.pawY).toBeGreaterThan(still.pawY + 0.4);
        expect(hit.pawX).toBeLessThan(still.pawX - 0.3);
        expect(hit.path.dents[1]).toBeGreaterThan(0.3);
        const later = run({ seconds: 4, signals: (t) => (t > 2 ? { kickAge: t - 2, kickStrength: 1 } : {}) });
        expect(later.pawY).toBeCloseTo(run({ seconds: 4 }).pawY, 1);
        expect(later.path.dents[0]).toBeGreaterThan(1.5);
    });

    it('keeps one wave per kick and ignores a kick too weak or too old to show', () => {
        const busy = run({ seconds: 2, signals: kicks(0.4) });
        expect([busy.path.dents[1], busy.path.dents[3], busy.path.dents[5]].every((height) => height > 0)).toBe(true);
        expect(run({ signals: () => ({ kickAge: 1, kickStrength: 1 }) }).path.dents[1]).toBe(0);
        expect(run({ signals: () => ({ kickAge: 0.01, kickStrength: 0.01 }) }).path.dents[1]).toBe(0);
    });

    it('does not swing at an onset the kick gate rejected, even after a real kick', () => {
        const swing = (secondStrength: number) => {
            let highest = -Infinity;
            run({
                seconds: 2,
                signals: (time) =>
                    time < 1 ? { kickAge: time, kickStrength: 1 } : { kickAge: time - 1, kickStrength: secondStrength },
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
        const signals = (time: number) => ({ bass: 0.8, hats: 0.5, ...kicks(1)(time) });
        const slow = run({ seconds: 3.5, fps: 30, signals, tension: 0.6 });
        const fast = run({ seconds: 3.5, fps: 60, signals, tension: 0.6 });
        expect(slow.path.wave).toBeCloseTo(fast.path.wave, 3);
        expect(slow.path.tangle).toBeCloseTo(fast.path.tangle, 3);
        expect(slow.pupil).toBeCloseTo(fast.pupil, 2);
        expect(slow.pawX).toBeCloseTo(fast.pawX, 1);
        expect(slow.pawY).toBeCloseTo(fast.pawY, 1);
        expect(slow.lookY).toBeCloseTo(fast.lookY, 1);
    });

    it('keeps moving in silence and on 30 seconds of steady bass', () => {
        for (const signals of [() => ({}), () => ({ bass: 1, sub: 1 })]) {
            const mapper = new YarnChaseMapper();
            const before = thread(run({ seconds: 29, signals, mapper }));
            const after = thread(run({ seconds: 29.7, signals, mapper: new YarnChaseMapper() }));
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
        const wild = {
            sub: Infinity,
            bass: NaN,
            hats: -5,
            flash: 9,
            kickAge: NaN,
            kickStrength: Infinity,
            beatPosition: NaN,
            time: Infinity,
        };
        const mapper = new YarnChaseMapper();
        run({ signals: () => wild, tension: NaN, age: () => NaN, mapper });
        mapper.update(labTestSignals(wild), NaN, PARAMS, createShapeChangeState());
        mapper.update(labTestSignals(), 0, PARAMS, createShapeChangeState());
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
        run({ signals: kicks(1 / 6), each: (values) => (brightest = Math.max(brightest, values.glow)) });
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
