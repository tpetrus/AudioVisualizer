import { describe, expect, it } from 'vitest';
import { YARN_CHASE_CONTROLS } from './yarnChaseControls';

describe('YARN_CHASE_CONTROLS', () => {
    it('has the wave, jitter and tangle sliders', () => {
        expect(YARN_CHASE_CONTROLS.map((control) => control.key)).toEqual(['wave', 'jitter', 'tangle']);
    });

    it.each(YARN_CHASE_CONTROLS)('$key starts in range and on a step', (control) => {
        expect(control.default).toBeGreaterThanOrEqual(control.min);
        expect(control.default).toBeLessThanOrEqual(control.max);
        const steps = (control.default - control.min) / control.step;
        expect(steps).toBeCloseTo(Math.round(steps));
    });
});
