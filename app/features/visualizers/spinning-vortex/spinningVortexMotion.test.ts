import { describe, expect, it } from 'vitest';
import { MOTION_CALM_INTENSITY, MOTION_FULL_INTENSITY, REST_MOTION_SCALE } from './spinningVortexConfig';
import { spinningVortexMotionScale } from './spinningVortexMotion';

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
