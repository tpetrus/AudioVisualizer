import { describe, expect, it } from 'vitest';
import {
    BEAM_PHASE_PER_TRAVEL,
    GLINT_TICKS,
    GLINT_TICKS_PER_SECOND,
    RIB_SPACING,
    TIME_PHASE_PER_SECOND,
    TWO_PI,
} from './spinningVortexConfig';
import { advancePhases, createPhaseState, type PhaseUniforms } from './spinningVortexPhase';

function fresh(): PhaseUniforms {
    return { ribTravel: -1, beamPhase: -1, timePhase: -1, glintTick: -1 };
}

function mod(x: number, period: number): number {
    return x - period * Math.floor(x / period);
}

// Distance between two phases on a circle of the given period.
function circularDifference(a: number, b: number, period: number): number {
    const d = Math.abs(a - b);
    return Math.min(d, period - d);
}

describe('advancePhases', () => {
    it('takes the first beat position as its baseline and writes zeros', () => {
        const state = createPhaseState();
        const out = fresh();
        advancePhases(state, 0, 12345.6, 1, out);
        expect(out).toEqual({ ribTravel: 0, beamPhase: 0, timePhase: 0, glintTick: 0 });
    });

    it('matches the lab formulas taken mod their periods at speed 1', () => {
        const state = createPhaseState();
        const out = fresh();
        advancePhases(state, 0, 2, 1, out);
        advancePhases(state, 1.3, 3.75, 1, out);
        const travel = 1.75 * RIB_SPACING;
        expect(out.ribTravel).toBeCloseTo(mod(travel, RIB_SPACING), 12);
        expect(out.beamPhase).toBeCloseTo(mod(travel * 0.05, TWO_PI), 12);
        expect(out.timePhase).toBeCloseTo(mod(1.3 * 0.3, TWO_PI), 12);
        expect(out.glintTick).toBe(Math.floor(1.3 * 8));
        expect(BEAM_PHASE_PER_TRAVEL).toBe(0.05);
        expect(TIME_PHASE_PER_SECOND).toBe(0.3);
        expect(GLINT_TICKS_PER_SECOND).toBe(8);
    });

    it('stays within each period and matches an unwrapped float64 reference over a 4-hour session', () => {
        const state = createPhaseState();
        const out = fresh();
        let seed = 12345;
        const random = () => {
            seed = (seed * 1664525 + 1013904223) % 4294967296;
            return seed / 4294967296;
        };
        let beat = 0;
        let travel = 0;
        let time = 0;
        let bpm = 120;
        const frames = 4 * 3600 * 60;
        advancePhases(state, 0, beat, 1, out);
        let worst = 0;
        let firstOutOfRange = -1;
        for (let i = 0; i < frames; i++) {
            // A jittery frame time, a tempo change every ~30 s and a speed change every ~45 s.
            const dt = (1 / 60) * (0.5 + random() * 1.0);
            if (i % 1800 === 0) {
                bpm = 80 + Math.floor(random() * 100);
            }
            const speed = [0.25, 0.5, 1, 1.5, 2][Math.floor(i / 2700) % 5];
            beat += (dt * bpm) / 60;
            travel += (dt * bpm * RIB_SPACING * speed) / 60;
            time += dt * speed;
            advancePhases(state, dt, beat, speed, out);

            // One boolean per frame rather than nine expect() calls: 864000 frames of expects take over a minute.
            const inRange =
                out.ribTravel >= 0 &&
                out.ribTravel < RIB_SPACING &&
                out.beamPhase >= 0 &&
                out.beamPhase < TWO_PI &&
                out.timePhase >= 0 &&
                out.timePhase < TWO_PI &&
                Number.isInteger(out.glintTick) &&
                out.glintTick >= 0 &&
                out.glintTick < GLINT_TICKS;
            if (!inRange && firstOutOfRange < 0) firstOutOfRange = i;

            if (i % 600 === 0 || i === frames - 1) {
                worst = Math.max(
                    worst,
                    circularDifference(out.ribTravel, mod(travel, RIB_SPACING), RIB_SPACING),
                    circularDifference(out.beamPhase, mod(travel * 0.05, TWO_PI), TWO_PI),
                    circularDifference(out.timePhase, mod(time * 0.3, TWO_PI), TWO_PI),
                );
                const reference = mod(time * 8, GLINT_TICKS);
                // The tick is a floor, so it may differ by one only when the reference sits on an integer.
                const off = circularDifference(out.glintTick, Math.floor(reference), GLINT_TICKS);
                expect(off <= 1).toBe(true);
                if (off === 1) {
                    expect(Math.min(reference % 1, 1 - (reference % 1))).toBeLessThan(1e-6);
                }
            }
        }
        // The reference accumulates its own rounding over 864000 frames; both stay far below a visible step.
        expect(firstOutOfRange).toBe(-1);
        expect(worst).toBeLessThan(1e-6);
    });

    it('wraps without a jump: the step across a wrap is the increment', () => {
        const state = createPhaseState();
        const out = fresh();
        advancePhases(state, 0, 0, 1, out);
        advancePhases(state, 0, 0.99, 1, out);
        const before = out.ribTravel;
        advancePhases(state, 0, 1.01, 1, out);
        expect(mod(out.ribTravel - before, RIB_SPACING)).toBeCloseTo(0.02 * RIB_SPACING, 9);
    });

    it('scales the increment by speed and leaves the value alone when speed changes', () => {
        const state = createPhaseState();
        const out = fresh();
        advancePhases(state, 0, 0, 1, out);
        advancePhases(state, 0.1, 0.5, 1, out);
        const held = { ...out };
        advancePhases(state, 0, 0.5, 2, out);
        expect(out).toEqual(held);
        advancePhases(state, 0.1, 0.75, 2, out);
        expect(out.ribTravel).toBeCloseTo(mod(0.5 * RIB_SPACING + 0.25 * RIB_SPACING * 2, RIB_SPACING), 12);
        expect(out.timePhase).toBeCloseTo(0.1 * 0.3 + 0.2 * 0.3, 12);
    });

    it('adds nothing when the beat position goes backwards, and counts on from the lower one', () => {
        const state = createPhaseState();
        const out = fresh();
        advancePhases(state, 0, 5, 1, out);
        advancePhases(state, 0, 4, 1, out);
        expect(out.ribTravel).toBe(0);
        expect(out.beamPhase).toBe(0);
        advancePhases(state, 0, 4.5, 1, out);
        expect(out.ribTravel).toBeCloseTo(0.5 * RIB_SPACING, 12);
    });

    it('wraps the glint tick at GLINT_TICKS and a negative step that rounds up to the period lands on zero', () => {
        const state = createPhaseState();
        const out = fresh();
        advancePhases(state, 0, 0, 1, out);
        advancePhases(state, GLINT_TICKS / GLINT_TICKS_PER_SECOND + 0.5, 0, 1, out);
        expect(out.glintTick).toBe(4);
        advancePhases(state, -1e-30, 0, 1, out);
        expect(out.glintTick).toBeLessThan(GLINT_TICKS);

        const tiny = createPhaseState();
        advancePhases(tiny, 0, 0, 1, out);
        advancePhases(tiny, -1e-20, 0, 1, out);
        expect(out.timePhase).toBe(0);
    });

    const BAD = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    const CASES = (['dtSeconds', 'position', 'speed'] as const).flatMap((input) =>
        BAD.map((value) => ({ input, value })),
    );

    it.each(CASES)('drops a frame whose $input is $value and carries on without a jump', ({ input, value }) => {
        const state = createPhaseState();
        const out = fresh();
        advancePhases(state, 0, 0, 1, out);
        advancePhases(state, 0.1, 0.5, 1, out);
        const heldState = { ...state };
        const heldOut = { ...out };

        const frame = { dtSeconds: 0.1, position: 0.6, speed: 1, [input]: value };
        advancePhases(state, frame.dtSeconds, frame.position, frame.speed, out);
        expect(state).toEqual(heldState);
        expect(out).toEqual(heldOut);

        advancePhases(state, 0.1, 0.75, 1, out);
        expect(out.ribTravel).toBeCloseTo(mod(0.75 * RIB_SPACING, RIB_SPACING), 12);
        expect(out.beamPhase).toBeCloseTo(0.75 * RIB_SPACING * BEAM_PHASE_PER_TRAVEL, 12);
        expect(out.timePhase).toBeCloseTo(0.2 * TIME_PHASE_PER_SECOND, 12);
        expect(out.glintTick).toBe(Math.floor(0.2 * GLINT_TICKS_PER_SECOND));
    });

    it('takes the first finite position as its baseline after a non-finite first frame', () => {
        const state = createPhaseState();
        const out = fresh();
        advancePhases(state, 0, Number.NaN, 1, out);
        expect(out).toEqual(fresh());
        advancePhases(state, 0, 40, 1, out);
        expect(out).toEqual({ ribTravel: 0, beamPhase: 0, timePhase: 0, glintTick: 0 });
    });
});
