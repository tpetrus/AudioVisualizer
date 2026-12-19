import { describe, expect, it } from 'vitest';
import {
    BASS_LIGHT_RGB,
    fillPinColors,
    HEAT_COOL_SECONDS,
    HEAT_GAIN,
    HEAT_RISE_SECONDS,
    hotRgb,
    hueToRgb,
    SNARE_LIGHT_RGB,
    stepHeat,
} from './pinWallColors';
import { createPinGrid } from './pinWallField';
import { createPinWallFrame } from './pinWallSignals';

const grid = createPinGrid(16, 10);

function colorsFor(
    change: (f: ReturnType<typeof createPinWallFrame>) => void,
    h = 0.5,
    heat = 0,
    { bass = 0, snare = 0 } = {},
) {
    const frame = createPinWallFrame();
    change(frame);
    const colors = new Float32Array(grid.count * 3);
    const each = (value: number) => new Float32Array(grid.count).fill(value);
    fillPinColors(colors, each(h), each(heat), grid, frame, each(bass), each(snare));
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
    it('lights a bass hit like hot metal and a snare like a cool spark', () => {
        const dark = colorsFor(() => {});
        const added = (light: { bass?: number; snare?: number }) => {
            const lit = colorsFor(() => {}, 0.5, 0, light);
            return [0, 1, 2].map((c) => lit[c] - dark[c]);
        };
        added({ bass: 0.5 }).forEach((v, c) => expect(v).toBeCloseTo(0.5 * BASS_LIGHT_RGB[c], 5));
        added({ snare: 0.5 }).forEach((v, c) => expect(v).toBeCloseTo(0.5 * SNARE_LIGHT_RGB[c], 5));
        const bass = added({ bass: 1 });
        const snare = added({ snare: 1 });
        expect(bass[0]).toBeGreaterThan(bass[1]);
        expect(bass[1]).toBeGreaterThan(bass[2]);
        expect(snare[2]).toBeGreaterThan(snare[1]);
        expect(snare[1]).toBeGreaterThan(snare[0]);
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
        const full = 0.5 * HEAT_GAIN;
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
