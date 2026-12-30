import { describe, expect, it } from 'vitest';
import { bassInkSceneConfig } from './bassInkSceneConfig';
import { FOCUSED_RIPPLE_GAIN, FOCUSED_RIPPLE_LOBES, FOCUSED_RIPPLE_SPEED, stepFocusedRipple } from './inkFocused';

const { columns } = bassInkSceneConfig.spectrum;

function setup() {
    return { targets: new Float32Array(columns) };
}

const mean = (values: Float32Array) => values.reduce((sum, v) => sum + v, 0) / values.length;

describe('inkFocused', () => {
    it('rests at zero: no swell, no ripple', () => {
        const { targets } = setup();
        targets.fill(1);
        stepFocusedRipple(0, 12.3, targets);
        expect(Math.max(...targets)).toBe(0);
    });

    it('ripples exactly as tall as the swell, so the shell moves with the core', () => {
        const { targets } = setup();
        stepFocusedRipple(1, 0.4, targets);
        const full = Array.from(targets);
        expect(Math.max(...full)).toBeCloseTo(FOCUSED_RIPPLE_GAIN, 2);
        expect(Math.min(...full)).toBeCloseTo(0, 2);
        expect(mean(targets)).toBeCloseTo(FOCUSED_RIPPLE_GAIN / 2, 5);
        // Half the swell is half the ripple at every column: nothing but the swell sets its height.
        stepFocusedRipple(0.5, 0.4, targets);
        targets.forEach((value, column) => expect(value).toBeCloseTo(full[column] / 2, 6));
    });

    it('has its lobes travel along the rim over time', () => {
        const { targets } = setup();
        stepFocusedRipple(1, 0, targets);
        const before = Array.from(targets);
        // A quarter of a lobe's period later, the pattern has moved a quarter of a lobe along the columns.
        const lobe = columns / FOCUSED_RIPPLE_LOBES;
        stepFocusedRipple(1, 0.25 / FOCUSED_RIPPLE_SPEED, targets);
        for (let column = 0; column + lobe / 4 < columns; column++) {
            expect(targets[column + lobe / 4]).toBeCloseTo(before[column], 5);
        }
        // A whole period later it is back where it started.
        stepFocusedRipple(1, 1 / FOCUSED_RIPPLE_SPEED, targets);
        targets.forEach((value, column) => expect(value).toBeCloseTo(before[column], 5));
    });

    it('stays within 0..1 and reads a bad swell or clock as calm', () => {
        const { targets } = setup();
        stepFocusedRipple(Number.NaN, 1, targets);
        expect(Math.max(...targets)).toBe(0);
        stepFocusedRipple(5, Number.POSITIVE_INFINITY, targets);
        expect(Math.max(...targets)).toBeLessThanOrEqual(FOCUSED_RIPPLE_GAIN + 1e-9);
        expect(Math.min(...targets)).toBeGreaterThanOrEqual(0);
    });
});
