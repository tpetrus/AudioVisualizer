import { describe, expect, it } from 'vitest';
import { labTestSignals } from '~/test/labThree';
import { defaultValues } from '~/components/ControlPanel/controls';
import { SIGNAL_NEVER, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { createShapeChangeState } from '~/features/visualizers/shared/reactions/shapeChanges';
import { alleyChoirControls } from './alleyChoirControls';
import {
    ALLEY_CHOIR_SIZE,
    alleyChoirBeatPulse,
    createAlleyChoirValues,
    mapAlleyChoirSignals,
    type AlleyChoirValues,
} from './alleyChoirSignals';

const PARAMS = defaultValues(alleyChoirControls);
const DT = 1 / 60;
const KITTEN = 4;

function shapeAt(transitionAge: number) {
    return { cue: createShapeChangeState().cue, transitionAge };
}

// Runs `seconds` of frames; `at` gives the signals of each moment.
function run(
    seconds: number,
    at: (time: number) => Partial<HubSignals>,
    { dt = DT, out = createAlleyChoirValues(), params = PARAMS as Record<string, number>, age = SIGNAL_NEVER } = {},
): AlleyChoirValues {
    const frames = Math.round(seconds / dt);
    for (let i = 1; i <= frames; i++) {
        const time = i * dt;
        const signals = labTestSignals({ time, beatPosition: 2 * time, ...at(time) });
        mapAlleyChoirSignals(signals, dt, params, shapeAt(age), out);
    }
    return out;
}

function one(signals: Partial<HubSignals>, out = createAlleyChoirValues(), params: Record<string, number> = PARAMS) {
    return mapAlleyChoirSignals(labTestSignals(signals), DT, params, shapeAt(SIGNAL_NEVER), out);
}

function expectFinite(values: AlleyChoirValues) {
    expect(Number.isFinite(values.halo)).toBe(true);
    for (const cat of values.cats) {
        for (const value of Object.values(cat)) {
            if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
        }
    }
}

describe('alleyChoirBeatPulse', () => {
    it('is 0 on the beat, peaks just after it and never jumps', () => {
        expect(alleyChoirBeatPulse(3)).toBe(0);
        expect(alleyChoirBeatPulse(3.14)).toBeCloseTo(1);
        expect(alleyChoirBeatPulse(3.9999)).toBeLessThan(0.001);
        expect(alleyChoirBeatPulse(Number.NaN)).toBe(0);
    });
});

describe('mapAlleyChoirSignals', () => {
    it.each([
        ['sub', 0],
        ['bass', 1],
        ['snareStrength', 2],
        ['lead', 3],
        ['hats', 4],
    ] as const)('opens the mouth and swells the chest of the cat that sings %s, and only that one', (key, index) => {
        const quiet = run(0.5, () => ({}));
        const loud = run(0.5, () => ({ [key]: 0.8 }));
        for (let i = 0; i < ALLEY_CHOIR_SIZE; i++) {
            if (i === index) {
                expect(loud.cats[i].open).toBeGreaterThan(quiet.cats[i].open + 0.2);
                expect(loud.cats[i].chest).toBeGreaterThan(quiet.cats[i].chest + 0.2);
                expect(loud.cats[i].tilt).toBeGreaterThan(0.2);
                expect(loud.cats[i].happy).toBe(true);
            } else {
                expect(loud.cats[i].open).toBeCloseTo(quiet.cats[i].open);
                expect(loud.cats[i].happy).toBe(false);
            }
            expect(loud.cats[i].open).toBeLessThanOrEqual(1.3);
        }
    });

    it('hums with a small beat-timed mouth in silence', () => {
        const out = createAlleyChoirValues();
        const openings = [0, 0.25, 0.5, 0.75].map((beatPosition) => one({ beatPosition }, out).cats[0].open);
        expect(Math.max(...openings) - Math.min(...openings)).toBeGreaterThan(0.1);
        for (const open of openings) {
            expect(open).toBeGreaterThan(0.05);
            expect(open).toBeLessThan(0.3);
        }
    });

    it('lets the sub and bass cats sing again on every beat of a steady level', () => {
        const out = run(1, () => ({ sub: 0.7, bass: 0.7, lead: 0.7, beatPosition: 0 }));
        const onBeat = [out.cats[0].open, out.cats[1].open];
        one({ sub: 0.7, bass: 0.7, lead: 0.7, beatPosition: 8.14 }, out);
        expect(out.cats[0].open).toBeGreaterThan(onBeat[0] + 0.2);
        expect(out.cats[1].open).toBeGreaterThan(onBeat[1] + 0.2);
    });

    it('swings the tails once every four beats, scaled by the sway slider', () => {
        const at = (beatPosition: number, sway = 1) =>
            one({ beatPosition }, createAlleyChoirValues(), { ...PARAMS, sway }).cats[0].swing;
        expect(at(1)).toBeCloseTo(1);
        expect(at(3)).toBeCloseTo(-1);
        expect(at(5)).toBeCloseTo(at(1));
        expect(at(1, 2)).toBeCloseTo(2);
        expect(at(1, 0)).toBe(0);
    });

    it('scales the mouth and chest with their sliders', () => {
        const params = { mouth: 2, chest: 0, sway: 1 };
        const base = one({ lead: 1 });
        const tuned = one({ lead: 1 }, createAlleyChoirValues(), params);
        expect(tuned.cats[3].open).toBeCloseTo(2 * base.cats[3].open);
        expect(tuned.cats[3].chest).toBe(0);
    });

    it('hops after a kick, staggered, and lands again', () => {
        const out = one({ kickAge: 1 });
        one({ kickAge: 0, kickStrength: 1 }, out);
        let highest = 0;
        let stretched = 0;
        let squashed = 0;
        for (let i = 1; i < 30; i++) {
            one({ kickAge: i * DT, kickStrength: 1 }, out);
            highest = Math.max(highest, out.cats[0].hop);
            stretched = Math.max(stretched, out.cats[0].stretch);
            squashed = Math.min(squashed, out.cats[0].stretch);
            if (i === 1) expect(out.cats[2].hop).toBe(0);
        }
        expect(highest).toBeGreaterThan(0.15);
        expect(stretched).toBeGreaterThan(0.5);
        expect(squashed).toBeLessThan(-0.5);
        expect(out.cats[0].hop).toBe(0);
    });

    it('does not restart a hop in mid-air or brighten anything with fast kicks', () => {
        const out = createAlleyChoirValues();
        let previous = 0;
        for (let frame = 0; frame < 180; frame++) {
            one({ kickAge: (frame % 10) * DT, kickStrength: 1, snareStrength: 1, beatPosition: frame / 30 }, out);
            expect(Math.abs(out.cats[0].hop - previous)).toBeLessThan(0.08);
            previous = out.cats[0].hop;
            expect(out.halo).toBe(0);
        }
    });

    it('moves the halo only with flash', () => {
        expect(one({ flash: 0.6 }).halo).toBeCloseTo(0.6);
    });

    it('flicks the ears once per hat, staggered', () => {
        const out = one({});
        const flicks: number[] = [];
        let started = 0;
        for (let i = 0; i < 40; i++) {
            one({ hats: 0.9 }, out);
            flicks.push(out.cats[2].flick);
            if (out.cats[2].flick > 0 && (flicks.at(-2) ?? 0) === 0) started++;
        }
        expect(Math.max(...flicks)).toBeGreaterThan(0.9);
        expect(started).toBe(1);
        one({ hats: 0 }, out);
        one({ hats: 0.9 }, out);
        one({ hats: 0.9 }, out);
        expect(out.cats[2].flick).toBeGreaterThan(0);
        expect(out.cats[0].flick).toBe(0);
    });

    it('keeps the eyes shut while the level hovers between the two thresholds', () => {
        const out = run(0.5, () => ({ lead: 0.5 }));
        run(2, () => ({ lead: 0.16 }), { out });
        expect(out.cats[3].happy).toBe(true);
        run(2, () => ({ lead: 0 }), { out });
        expect(out.cats[3].happy).toBe(false);
    });

    it('blinks and looks around while quiet', () => {
        const out = createAlleyChoirValues();
        let lowest = 1;
        let left = 0;
        let right = 0;
        for (let frame = 0; frame < 1800; frame++) {
            one({ time: frame * DT }, out);
            lowest = Math.min(lowest, out.cats[0].lids);
            left = Math.min(left, out.cats[0].look);
            right = Math.max(right, out.cats[0].look);
        }
        expect(lowest).toBeLessThan(0.2);
        expect(left).toBeLessThan(-0.5);
        expect(right).toBeGreaterThan(0.5);
    });

    it('agrees at 30 and 60 frames per second', () => {
        const at = (time: number) => ({ lead: time < 0.5 ? 0.9 : 0.1, sub: 0.6 });
        const fast = run(1, at, { dt: 1 / 60 });
        const slow = run(1, at, { dt: 1 / 30 });
        for (let i = 0; i < ALLEY_CHOIR_SIZE; i++) {
            expect(slow.cats[i].open).toBeCloseTo(fast.cats[i].open, 1);
            expect(slow.cats[i].swing).toBeCloseTo(fast.cats[i].swing);
        }
    });

    it('stays finite and moving through 30 seconds of steady bass, silence included', () => {
        for (const level of [0.9, 0]) {
            const out = run(29, () => ({ sub: level, bass: level }));
            const before = out.cats[0].swing;
            const open = out.cats[0].open;
            run(0.3, () => ({ sub: level, bass: level, beatPosition: 58.6 }), { out });
            expectFinite(out);
            expect(out.cats[0].swing).not.toBeCloseTo(before);
            expect(out.cats[0].open).not.toBeCloseTo(open);
        }
    });

    it('does not jump when the lock changes or the bar phase jumps, and survives a huge beat position', () => {
        const out = run(1, () => ({ sub: 0.5, locked: false, beatPosition: 1e5 }));
        const open = out.cats[0].open;
        const swing = out.cats[0].swing;
        one({ sub: 0.5, locked: true, barPhase: 0.7, beatPhase: 0.6, time: 1, beatPosition: 1e5 }, out);
        expect(out.cats[0].open).toBeCloseTo(open);
        expect(out.cats[0].swing).toBeCloseTo(swing);
        expectFinite(out);
    });

    it('stays finite for broken input and a dt of 0', () => {
        const out = createAlleyChoirValues();
        const bad = labTestSignals({
            sub: Number.NaN,
            bass: Infinity,
            beatPosition: Number.NaN,
            time: Infinity,
            flash: Number.NaN,
            kickStrength: Number.NaN,
        });
        for (const dt of [0, Number.NaN, DT, 100]) {
            mapAlleyChoirSignals(bad, dt, PARAMS, shapeAt(Number.NaN), out);
            expectFinite(out);
        }
    });

    it('does not snap the kitten shut when another shape change starts during its howl', () => {
        // The second change starts 3 seconds after the first, the closest the set director allows.
        const out = createAlleyChoirValues();
        let before = 0;
        for (let frame = 0; frame < 6 * 60; frame++) {
            const time = frame * DT;
            const age = time < 3 ? time : time - 3;
            mapAlleyChoirSignals(labTestSignals({ time, beatPosition: 2 * time }), DT, PARAMS, shapeAt(age), out);
            expect(Math.abs(out.cats[KITTEN].howl - before)).toBeLessThan(0.08);
            before = out.cats[KITTEN].howl;
        }
        expect(before).toBe(1);
    });

    it('throws every head back in one howl that the kitten holds longest, then settles', () => {
        const howling = run(0.5, () => ({}), { age: 1 });
        for (const cat of howling.cats) {
            expect(cat.howl).toBe(1);
            expect(cat.tilt).toBeCloseTo(1);
            expect(cat.open).toBeCloseTo(1.3);
            expect(cat.happy).toBe(true);
        }
        const late = run(0.5, () => ({}), { age: 3 });
        expect(late.cats[0].howl).toBe(0);
        expect(late.cats[KITTEN].howl).toBe(1);
        const over = run(0.5, () => ({}), { age: 6 });
        expect(over.cats[KITTEN].howl).toBe(0);
        expect(over.cats[KITTEN].happy).toBe(false);
    });

    it('writes into the object it is given', () => {
        const out = createAlleyChoirValues();
        expect(one({ bass: 1 }, out)).toBe(out);
    });
});
