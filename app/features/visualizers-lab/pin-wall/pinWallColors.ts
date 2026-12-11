import type { PinGrid } from './pinWallField';
import { hash01 } from './pinWallField';
import type { PinWallFrame } from './pinWallSignals';

// Pins above this wall y are the top rows where hat glints appear.
export const GLINT_MIN_Y = 0.76;

// A saturated color of a 0..1 hue written into `out` (r, g, b at offset 0..2); no allocation.
export function hueToRgb(hue: number, out: Float32Array): void {
    const h = (((hue % 1) + 1) % 1) * 6;
    const s = 0.8;
    const v = 1;
    const k = (n: number) => (n + h) % 6;
    const f = (n: number) => v - v * s * Math.max(0, Math.min(k(n), 4 - k(n), 1));
    out[0] = f(5);
    out[1] = f(3);
    out[2] = f(1);
}

function smoothBand(distance: number, width: number): number {
    const d = Math.abs(distance) / width;
    return d >= 1 ? 0 : 1 - d * d * (3 - 2 * d);
}

const leadRgb = new Float32Array(3);

// Writes each pin's color (r, g, b) into `colors`: brushed steel that brightens with height, plus the scan line, the
// hat glints on the top rows and the lead contour. These are local accents only; the wall's overall brightness never
// changes here.
export function fillPinColors(
    colors: Float32Array,
    heights: Float32Array,
    grid: PinGrid,
    frame: Readonly<PinWallFrame>,
): void {
    hueToRgb(frame.leadHue, leadRgb);
    const hasScan = frame.scanStrength > 0;
    const hasContour = frame.contour > 0;
    for (let i = 0; i < grid.count; i++) {
        const h = heights[i];
        const base = 0.3 + 0.6 * h;
        let r = base * 0.85;
        let g = base * 0.92;
        let b = base;
        if (hasContour) {
            const k = frame.contour * smoothBand(h - frame.contourLevel, 0.06);
            r += (leadRgb[0] * 1.6 - r) * k;
            g += (leadRgb[1] * 1.6 - g) * k;
            b += (leadRgb[2] * 1.6 - b) * k;
        }
        if (hasScan) {
            const k = 1.6 * frame.scanStrength * smoothBand(grid.y[i] - frame.scanY, 0.09);
            r += k;
            g += k * 0.9;
            b += k * 0.7;
        }
        if (frame.glint > 0 && grid.y[i] > GLINT_MIN_Y && hash01(i, frame.glintSlot) < frame.glint) {
            r += 1.6;
            g += 1.6;
            b += 1.6;
        }
        const o = i * 3;
        colors[o] = r;
        colors[o + 1] = g;
        colors[o + 2] = b;
    }
}
