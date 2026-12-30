import { describe, expect, it } from 'vitest';
import { alleyChoirControls } from './alleyChoirControls';

describe('alleyChoirControls', () => {
    it('offers mouth, chest and sway with defaults in range and on a step', () => {
        expect(alleyChoirControls.map((control) => control.key)).toEqual(['mouth', 'chest', 'sway']);
        for (const control of alleyChoirControls) {
            expect(control.default).toBeGreaterThanOrEqual(control.min);
            expect(control.default).toBeLessThanOrEqual(control.max);
            const steps = (control.default - control.min) / control.step;
            expect(steps).toBeCloseTo(Math.round(steps));
        }
    });
});
