import { describe, expect, it } from 'vitest';
import { nightEyesCrowdLight, nightEyesIrisGain, nightEyesLitArea } from './nightEyesEyes';

describe('the eye', () => {
    it('loses lit area as the pupil rounds and as the lids close', () => {
        expect(nightEyesLitArea(1, 1)).toBeLessThan(nightEyesLitArea(1, 0));
        expect(nightEyesLitArea(0.4, 0)).toBeLessThan(nightEyesLitArea(1, 0));
        expect(nightEyesLitArea(0, 0.5)).toBe(0);
        expect(nightEyesLitArea(-1, 0.5)).toBe(0);
    });

    it('brightens the iris to make up for a wider pupil', () => {
        expect(nightEyesIrisGain(0)).toBe(1);
        for (let pupil = 0; pupil <= 1; pupil += 0.1) {
            expect(nightEyesIrisGain(pupil) * nightEyesLitArea(1, pupil)).toBeCloseTo(nightEyesLitArea(1, 0), 10);
            // More than this would clip the iris colors.
            expect(nightEyesIrisGain(pupil)).toBeLessThan(1.5);
        }
    });

    it('weighs each shown cat by its size on screen', () => {
        const eye = new Float32Array([1, 0, 1, 0, 1, 0, 1, 0]);
        const near = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1]);
        const one = nightEyesCrowdLight(near, eye, 1, 10);
        expect(one).toBeCloseTo(2 * nightEyesLitArea(1, 0), 6);
        expect(nightEyesCrowdLight(near, eye, 2, 10)).toBeCloseTo(2 * one, 6);
        const far = new Float32Array([0, 0, -10, 1]);
        expect(nightEyesCrowdLight(far, eye, 1, 10)).toBeCloseTo(one / 4, 6);
    });
});
