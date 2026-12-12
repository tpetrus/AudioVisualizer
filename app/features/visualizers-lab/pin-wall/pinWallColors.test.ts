import { describe, expect, it } from 'vitest';
import { fillPinColors, GLINT_MIN_Y, hueToRgb } from './pinWallColors';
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
    it('lights the pins on the scan line only', () => {
        const rest = colorsFor(() => {});
        const scan = colorsFor((f) => {
            f.scanStrength = 1;
            f.scanY = grid.y[3 * grid.cols];
        });
        expect(scan[3 * grid.cols * 3]).toBeGreaterThan(rest[3 * grid.cols * 3] + 0.5);
        expect(scan[9 * grid.cols * 3]).toBe(rest[9 * grid.cols * 3]);
    });
    it('glints only on the top rows and deterministically', () => {
        const run = () =>
            colorsFor((f) => {
                f.glint = 0.5;
                f.glintSlot = 4;
            });
        const rest = colorsFor(() => {});
        const glint = run();
        expect(Array.from(glint)).toEqual(Array.from(run()));
        let top = 0;
        for (let i = 0; i < grid.count; i++) {
            const lit = glint[i * 3] > rest[i * 3] + 1;
            if (lit) {
                top++;
                expect(grid.y[i]).toBeGreaterThan(GLINT_MIN_Y);
            }
        }
        expect(top).toBeGreaterThan(0);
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
