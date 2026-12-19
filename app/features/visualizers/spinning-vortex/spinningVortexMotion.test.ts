import { describe, expect, it } from 'vitest';
import {
    MOTION_CALM_INTENSITY,
    MOTION_FULL_INTENSITY,
    RAY_COUNTER_RATE,
    RAY_REST_SCALE,
    RAY_TURN_RATE,
    REST_MOTION_SCALE,
    TWO_PI,
} from './spinningVortexConfig';
import { advanceRayPhases, createRayPhases, spinningVortexMotionScale } from './spinningVortexMotion';

describe('spinningVortexMotionScale', () => {
    it('keeps the motion almost still through a calm passage', () => {
        for (const intensity of [0, 0.3, 0.6, MOTION_CALM_INTENSITY]) {
            expect(spinningVortexMotionScale(intensity)).toBe(REST_MOTION_SCALE);
        }
        // The far nave (30 units) turns at most about 7 degrees either way at the full twist of 0.06.
        expect((0.06 * REST_MOTION_SCALE * 30 * 180) / Math.PI).toBeLessThan(7.5);
    });

    it('gives the full motion to an intense passage', () => {
        expect(spinningVortexMotionScale(MOTION_FULL_INTENSITY)).toBe(1);
        expect(spinningVortexMotionScale(1.5)).toBe(1);
    });

    it('rises smoothly and never backwards in between', () => {
        let previous = spinningVortexMotionScale(MOTION_CALM_INTENSITY);
        for (let i = 1; i <= 20; i++) {
            const next = spinningVortexMotionScale(
                MOTION_CALM_INTENSITY + ((MOTION_FULL_INTENSITY - MOTION_CALM_INTENSITY) * i) / 20,
            );
            expect(next).toBeGreaterThanOrEqual(previous);
            // No step bigger than a smoothstep's steepest over a twentieth of the ramp.
            expect(next - previous).toBeLessThanOrEqual(0.08);
            previous = next;
        }
    });

    it('treats a bad intensity as calm', () => {
        expect(spinningVortexMotionScale(Number.NaN)).toBe(REST_MOTION_SCALE);
        expect(spinningVortexMotionScale(Number.POSITIVE_INFINITY)).toBe(REST_MOTION_SCALE);
    });
});

describe('advanceRayPhases', () => {
    it('turns both sets at full pace when the music is intense', () => {
        const phases = createRayPhases();
        advanceRayPhases(phases, 0.5, 1, 1);
        expect(phases.main).toBeCloseTo(0.5 * RAY_TURN_RATE, 9);
        expect(phases.counter).toBeCloseTo(0.5 * RAY_COUNTER_RATE, 9);
        // Six rays at RAY_TURN_RATE: about 11 degrees a second.
        expect((RAY_TURN_RATE / 6) * (180 / Math.PI)).toBeCloseTo(11.5, 0);
    });

    it('keeps drifting slowly through a calm passage', () => {
        const phases = createRayPhases();
        advanceRayPhases(phases, 1, 0.2, 1);
        const floor = RAY_REST_SCALE + (1 - RAY_REST_SCALE) * REST_MOTION_SCALE;
        expect(phases.main).toBeCloseTo(RAY_TURN_RATE * floor, 9);
        expect(phases.main).toBeGreaterThan(0);
    });

    it('wraps to [0, 2pi) and follows the speed control', () => {
        const phases = createRayPhases();
        for (let i = 0; i < 1000; i++) advanceRayPhases(phases, 1 / 30, 1, 2);
        expect(phases.main).toBeGreaterThanOrEqual(0);
        expect(phases.main).toBeLessThan(TWO_PI);
        expect(phases.counter).toBeLessThan(TWO_PI);
        const stopped = createRayPhases();
        advanceRayPhases(stopped, 1, 1, 0);
        expect(stopped.main).toBe(0);
    });

    it('turns nothing for a bad frame time or speed', () => {
        const phases = createRayPhases();
        advanceRayPhases(phases, Number.NaN, 1, 1);
        advanceRayPhases(phases, -1, 1, 1);
        advanceRayPhases(phases, 1, 1, Number.NaN);
        expect(phases).toEqual({ main: 0, counter: 0 });
    });
});
