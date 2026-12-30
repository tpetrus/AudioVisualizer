import { describe, expect, it } from 'vitest';
import { nightEyesControls } from './nightEyesControls';

describe('nightEyesControls', () => {
    it('has the three sliders with defaults in range and on a step', () => {
        expect(nightEyesControls.map((control) => control.key)).toEqual(['cats', 'reach', 'blink']);
        for (const { min, max, step, default: value } of nightEyesControls) {
            expect(value).toBeGreaterThanOrEqual(min);
            expect(value).toBeLessThanOrEqual(max);
            const steps = (value - min) / step;
            expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-9);
        }
    });
});
