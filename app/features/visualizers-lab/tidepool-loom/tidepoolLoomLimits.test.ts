import { describe, expect, it } from 'vitest';
import { SIGNAL_MAX_DT } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { tidepoolLoomBudget } from './tidepoolLoomBudget';
import {
    cflCells,
    DYE_DECAY_PER_SECOND,
    MAX_DYE,
    MAX_FORCE_ACCEL,
    MAX_SPEED,
    VELOCITY_DRAG,
} from './tidepoolLoomLimits';

describe('stability limits', () => {
    it('keeps the fastest water under 3 cells per step on both grids at the host dt cap', () => {
        const full = tidepoolLoomBudget({ tier: 'full', halfFloat: true, float: false }, false);
        const low = tidepoolLoomBudget({ tier: 'low', halfFloat: true, float: false }, false);
        expect(cflCells(SIGNAL_MAX_DT, full.grid)).toBeLessThan(3);
        expect(cflCells(SIGNAL_MAX_DT, low.grid)).toBeLessThan(cflCells(SIGNAL_MAX_DT, full.grid));
    });

    it('scales the CFL bound with dt and grid', () => {
        expect(cflCells(0.01, 100)).toBeCloseTo(0.01 * MAX_SPEED * 100);
        expect(cflCells(0, 256)).toBe(0);
    });

    it('has positive, finite bounds that decay dye and drag velocity', () => {
        for (const value of [MAX_SPEED, MAX_DYE, MAX_FORCE_ACCEL, VELOCITY_DRAG, DYE_DECAY_PER_SECOND]) {
            expect(value).toBeGreaterThan(0);
            expect(Number.isFinite(value)).toBe(true);
        }
        // A force held for one drag time constant cannot exceed the speed clamp by much more than itself.
        expect(MAX_FORCE_ACCEL / VELOCITY_DRAG).toBeGreaterThan(MAX_SPEED);
    });
});
