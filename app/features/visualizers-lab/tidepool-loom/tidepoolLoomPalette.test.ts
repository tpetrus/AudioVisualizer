import { describe, expect, it } from 'vitest';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { FLUSH_RATE, FLUSH_SECONDS, flushRateFor, paletteMixFor } from './tidepoolLoomPalette';

describe('paletteMixFor', () => {
    it('sits on palette A before any change and on the parity target long after one', () => {
        expect(paletteMixFor(0, SIGNAL_NEVER)).toBe(0);
        expect(paletteMixFor(1, SIGNAL_NEVER)).toBe(1);
        expect(paletteMixFor(2, SIGNAL_NEVER)).toBe(0);
    });

    it('crossfades over about one second without a cut', () => {
        expect(paletteMixFor(1, 0)).toBe(0);
        const quarter = paletteMixFor(1, 0.25);
        const half = paletteMixFor(1, 0.5);
        const threeQuarter = paletteMixFor(1, 0.75);
        expect(quarter).toBeGreaterThan(0);
        expect(half).toBeCloseTo(0.5);
        expect(threeQuarter).toBeGreaterThan(half);
        expect(paletteMixFor(1, 1)).toBe(1);
        // The next change fades back down.
        expect(paletteMixFor(2, 0.5)).toBeCloseTo(0.5);
        expect(paletteMixFor(2, 0)).toBe(1);
    });

    it('ignores a negative age and a negative count', () => {
        expect(paletteMixFor(1, -1)).toBe(0);
        expect(paletteMixFor(-1, SIGNAL_NEVER)).toBe(1);
    });
});

describe('flushRateFor', () => {
    it('starts at the full rate and eases to zero over the flush', () => {
        expect(flushRateFor(0)).toBe(FLUSH_RATE);
        expect(flushRateFor(FLUSH_SECONDS / 2)).toBeCloseTo(FLUSH_RATE / 2);
        expect(flushRateFor(FLUSH_SECONDS)).toBe(0);
    });

    it('is zero before any section change and for a negative age', () => {
        expect(flushRateFor(SIGNAL_NEVER)).toBe(0);
        expect(flushRateFor(-0.1)).toBe(0);
    });

    it('fades most of the dye out over the flush', () => {
        // The integral of the linear ramp is FLUSH_RATE * FLUSH_SECONDS / 2.
        expect(Math.exp(-(FLUSH_RATE * FLUSH_SECONDS) / 2)).toBeLessThan(0.1);
    });
});
