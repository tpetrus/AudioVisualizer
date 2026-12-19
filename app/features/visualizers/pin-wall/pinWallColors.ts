import type { PinGrid } from './pinWallField';
import type { PinWallFrame } from './pinWallSignals';

// The tip flash's color: the cool blue-white of the old seam lines. Above 1 at full flash, so it blooms when enhanced.
export const TIP_FLASH_RGB = [0.62, 0.83, 1] as const;
export const TIP_FLASH_STRENGTH = 1.8;
// The flash rises with height to this power, so resting pins stay dark and only the raised tips light.
export const TIP_FLASH_POWER = 2;

// Heat: how hot a pin reads, from its height and the music's intensity. It rises over a few hits and cools slowly, so a
// single kick warms the wall a little and cannot strobe it.
export const HEAT_RISE_SECONDS = 0.3;
export const HEAT_COOL_SECONDS = 1;
// Heat per unit of height at full intensity: a pin three quarters of the way out in a peak is fully hot.
export const HEAT_GAIN = 1.35;
// What a big moment's glow adds to that.
export const HEAT_MOMENT_GAIN = 0.35;

// The colors steel goes through as it heats, in linear light, evenly spaced over 0..1: deep red, red-orange,
// orange, amber. Kept near 1 because the warm key light is strong: brighter stops clip to a flat lime yellow.
const HOT_STOPS = [
    [0.36, 0.028, 0.012],
    [0.68, 0.085, 0.018],
    [0.92, 0.2, 0.03],
    [1.08, 0.4, 0.09],
] as const;
// Below this heat a pin is still turning from steel to the first hot color.
export const HEAT_STEEL = 0.3;
// The flash's color on a hot pin: amber rather than the cool blue-white, and weaker, since the pin is bright already.
const HOT_FLASH_RGB = [0.5, 0.26, 0.08] as const;

function clamp01(value: number): number {
    return value > 0 ? (value < 1 ? value : 1) : 0;
}

// Moves each pin's heat toward its height times the intensity, in place. Allocation-free.
export function stepHeat(
    heat: Float32Array,
    shown: Readonly<Float32Array>,
    count: number,
    intensity: number,
    momentSwell: number,
    dt: number,
): void {
    const up = 1 - Math.exp(-Math.max(0, dt) / HEAT_RISE_SECONDS);
    const down = 1 - Math.exp(-Math.max(0, dt) / HEAT_COOL_SECONDS);
    const gain = HEAT_GAIN * intensity + HEAT_MOMENT_GAIN * momentSwell;
    for (let i = 0; i < count; i++) {
        const target = clamp01(gain * shown[i]);
        heat[i] += (target - heat[i]) * (target > heat[i] ? up : down);
    }
}

// The hot color at a 0..1 heat, written into `out`.
export function hotRgb(heat: number, out: Float32Array): void {
    const x = clamp01(heat) * (HOT_STOPS.length - 1);
    const k = Math.min(HOT_STOPS.length - 2, Math.floor(x));
    const t = x - k;
    for (let c = 0; c < 3; c++) out[c] = HOT_STOPS[k][c] + (HOT_STOPS[k + 1][c] - HOT_STOPS[k][c]) * t;
}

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

function smoothRise(t: number): number {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
}

const leadRgb = new Float32Array(3);
const hot = new Float32Array(3);

// Writes each pin's color (r, g, b) into `colors` from how far it stands out and how hot it is: brushed steel that
// brightens with height and glows through red and orange as it heats, the lead contour, and the tip flash on the raised
// pins. Heat is slow (stepHeat), so anything fast here is a local accent or the capped flash. `lift` is how far the wall
// as a whole stands out beyond its recent average; it is taken off first, so a bass hit throws the pins without
// pulsing the brightness of the whole screen, and only the relief between pins is shaded.
export function fillPinColors(
    colors: Float32Array,
    shown: Readonly<Float32Array>,
    heat: Readonly<Float32Array>,
    grid: PinGrid,
    frame: Readonly<PinWallFrame>,
    lift = 0,
): void {
    hueToRgb(frame.leadHue, leadRgb);
    const hasContour = frame.contour > 0;
    const flash = frame.tipFlash * TIP_FLASH_STRENGTH;
    for (let i = 0; i < grid.count; i++) {
        const h = clamp01(shown[i] - lift);
        const warm = heat[i];
        const base = 0.3 + 0.6 * h;
        let r = base * 0.85;
        let g = base * 0.92;
        let b = base;
        if (warm > 0) {
            hotRgb(warm, hot);
            const k = smoothRise(warm / HEAT_STEEL);
            // A hot pin keeps some of its shading by height, so the relief stays readable when the whole wall glows.
            const shade = 0.55 + 0.45 * h;
            r += (hot[0] * shade - r) * k;
            g += (hot[1] * shade - g) * k;
            b += (hot[2] * shade - b) * k;
        }
        if (hasContour) {
            const k = frame.contour * smoothBand(h - frame.contourLevel, 0.06);
            r += (leadRgb[0] * 1.6 - r) * k;
            g += (leadRgb[1] * 1.6 - g) * k;
            b += (leadRgb[2] * 1.6 - b) * k;
        }
        if (flash > 0) {
            const k = flash * h ** TIP_FLASH_POWER;
            r += (TIP_FLASH_RGB[0] + (HOT_FLASH_RGB[0] - TIP_FLASH_RGB[0]) * warm) * k;
            g += (TIP_FLASH_RGB[1] + (HOT_FLASH_RGB[1] - TIP_FLASH_RGB[1]) * warm) * k;
            b += (TIP_FLASH_RGB[2] + (HOT_FLASH_RGB[2] - TIP_FLASH_RGB[2]) * warm) * k;
        }
        const o = i * 3;
        colors[o] = r;
        colors[o + 1] = g;
        colors[o + 2] = b;
    }
}
