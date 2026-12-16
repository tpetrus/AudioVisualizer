import { describe, expect, it } from 'vitest';
import { fillPinColors, hueToRgb, TIP_FLASH_RGB } from './pinWallColors';
import { createPinGrid } from './pinWallField';
import { createPinWallFrame } from './pinWallSignals';

const grid = createPinGrid(16, 10);

function colorsFor(change: (f: ReturnType<typeof createPinWallFrame>) => void, h = 0.5) {
    const frame = createPinWallFrame();
    change(frame);
    const colors = new Float32Array(grid.count * 3);
    fillPinColors(colors, new Float32Array(grid.count).fill(h), grid, frame);
    return colors;
}

describe('hueToRgb', () => {
    it('maps hue turns to saturated colors and wraps', () => {
        const a = new Float32Array(3);
        hueToRgb(0, a);
        expect(a[0]).toBeGreaterThan(a[1]);
        expect(a[0]).toBeGreaterThan(a[2]);
        const b = new Float32Array(3);
        hueToRgb(1, b);
        expect(Array.from(b)).toEqual(Array.from(a));
        hueToRgb(-0.5, b);
        const c = new Float32Array(3);
        hueToRgb(0.5, c);
        expect(Array.from(b)).toEqual(Array.from(c));
    });
});

describe('fillPinColors', () => {
    it('makes taller pins brighter steel', () => {
        const low = colorsFor(() => {}, 0.1);
        const high = colorsFor(() => {}, 0.9);
        expect(high[0]).toBeGreaterThan(low[0]);
    });
    it('flashes the raised tips in the cool seam color, and leaves resting pins dark', () => {
        const rest = colorsFor(() => {}, 0.9);
        const raised = colorsFor((f) => (f.tipFlash = 1), 0.9);
        const resting = colorsFor((f) => (f.tipFlash = 1), 0);
        const lift = [0, 1, 2].map((c) => raised[c] - rest[c]);
        expect(lift[2]).toBeGreaterThan(1);
        // Blue-white: blue gains most, red least, in the seam color's proportions.
        expect(lift[2]).toBeGreaterThan(lift[1]);
        expect(lift[1]).toBeGreaterThan(lift[0]);
        expect(lift[0] / lift[2]).toBeCloseTo(TIP_FLASH_RGB[0] / TIP_FLASH_RGB[2], 5);
        expect(Array.from(resting)).toEqual(Array.from(colorsFor(() => {}, 0)));
        // A half-raised pin flashes less than a fully raised one.
        const half = colorsFor((f) => (f.tipFlash = 1), 0.5);
        const halfRest = colorsFor(() => {}, 0.5);
        expect(half[2] - halfRest[2]).toBeLessThan(lift[2] / 2);
    });
    it('colors pins near the contour level with the lead hue', () => {
        const rest = colorsFor(() => {});
        const contour = colorsFor((f) => {
            f.contour = 1;
            f.contourLevel = 0.5;
            f.leadHue = 0;
        });
        expect(contour[0]).toBeGreaterThan(rest[0]);
        expect(contour[1]).toBeLessThan(rest[1]);
        const far = colorsFor((f) => {
            f.contour = 1;
            f.contourLevel = 0.9;
        });
        expect(Array.from(far)).toEqual(Array.from(rest));
    });
});
