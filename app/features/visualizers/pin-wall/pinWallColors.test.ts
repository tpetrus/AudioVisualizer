import { describe, expect, it } from 'vitest';
import {
    fillPinColors,
    HEAT_COOL_SECONDS,
    HEAT_RISE_SECONDS,
    hotRgb,
    hueToRgb,
    stepHeat,
    TIP_FLASH_RGB,
} from './pinWallColors';
import { createPinGrid } from './pinWallField';
import { createPinWallFrame } from './pinWallSignals';

const grid = createPinGrid(16, 10);

function colorsFor(change: (f: ReturnType<typeof createPinWallFrame>) => void, h = 0.5, heat = 0) {
    const frame = createPinWallFrame();
    change(frame);
    const colors = new Float32Array(grid.count * 3);
    fillPinColors(colors, new Float32Array(grid.count).fill(h), new Float32Array(grid.count).fill(heat), grid, frame);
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
    it('turns steel through red to hot amber as the heat rises, and keeps the relief readable', () => {
        const steel = colorsFor(() => {}, 0.6);
        const red = colorsFor(() => {}, 0.6, 0.35);
        const hot = colorsFor(() => {}, 0.6, 1);
        expect(steel[2]).toBeGreaterThan(steel[0]);
        expect(red[0]).toBeGreaterThan(red[1] * 3);
        expect(red[0]).toBeGreaterThan(red[2] * 3);
        expect(hot[0]).toBeGreaterThan(red[0]);
        expect(hot[1]).toBeGreaterThan(red[1]);
        expect(hot[1]).toBeGreaterThan(hot[2]);
        expect(colorsFor(() => {}, 0.9, 1)[0]).toBeGreaterThan(hot[0]);
    });
    it('shades the relief only: a wall thrown out as a whole keeps its brightness', () => {
        const frame = createPinWallFrame();
        const paint = (h: number, lift: number) => {
            const colors = new Float32Array(grid.count * 3);
            const shown = new Float32Array(grid.count).fill(h);
            fillPinColors(colors, shown, new Float32Array(grid.count), grid, frame, lift);
            return colors[0];
        };
        expect(paint(0.7, 0.5)).toBeCloseTo(paint(0.2, 0), 6);
        expect(paint(0.7, 0)).toBeGreaterThan(paint(0.7, 0.5));
    });
    it('flashes a hot pin in amber and less brightly than a cold one', () => {
        const lift = (heat: number) => {
            const still = colorsFor(() => {}, 0.8, heat);
            const lit = colorsFor((f) => (f.tipFlash = 1), 0.8, heat);
            return [0, 1, 2].map((c) => lit[c] - still[c]);
        };
        const cold = lift(0);
        const warm = lift(1);
        expect(warm[0]).toBeGreaterThan(warm[2]);
        expect(warm[0] + warm[1] + warm[2]).toBeLessThan(cold[0] + cold[1] + cold[2]);
    });
});

describe('hotRgb', () => {
    it('clamps its heat and never steps', () => {
        const a = new Float32Array(3);
        const b = new Float32Array(3);
        hotRgb(-1, a);
        hotRgb(0, b);
        expect(a).toEqual(b);
        hotRgb(5, a);
        hotRgb(1, b);
        expect(a).toEqual(b);
        for (let heat = 0.01; heat <= 1; heat += 0.01) {
            hotRgb(heat - 0.01, a);
            hotRgb(heat, b);
            for (let c = 0; c < 3; c++) expect(Math.abs(b[c] - a[c])).toBeLessThan(0.02);
        }
    });
});

describe('stepHeat', () => {
    it('warms within its rise time, cools over a second, and follows height times intensity', () => {
        const heat = new Float32Array(2);
        const shown = new Float32Array([0.5, 0]);
        const run = (seconds: number, intensity: number) => {
            for (let k = 0; k < seconds * 60; k++) stepHeat(heat, shown, 2, intensity, 0, 1 / 60);
        };
        run(HEAT_RISE_SECONDS, 1);
        const full = 0.5 * 1.35;
        expect(heat[0]).toBeCloseTo(full * (1 - Math.exp(-1)), 2);
        expect(heat[1]).toBe(0);
        run(3, 1);
        expect(heat[0]).toBeCloseTo(full, 2);
        run(HEAT_COOL_SECONDS, 0);
        expect(heat[0]).toBeCloseTo(full * Math.exp(-1), 2);
        const calm = heat[0];
        stepHeat(heat, shown, 2, 0, 0, 0);
        expect(heat[0]).toBe(calm);
    });
});
