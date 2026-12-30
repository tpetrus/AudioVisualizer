import type { PinGrid } from './pinWallField';
import type { PinWallFrame } from './pinWallSignals';

// What a hit's light adds to the pins it throws out, at full strength: the bass glows like hot metal, the snare like a cool
// spark. Above 1 in total on a raised pin, so the brightest bloom when enhanced.
export const BASS_LIGHT_RGB = [1.3, 0.46, 0.1] as const;
export const SNARE_LIGHT_RGB = [0.5, 0.64, 0.76] as const;

// Heat: how hot a pin reads, from its height and the music's intensity. It rises over a few hits and cools slowly, so a
// single kick warms the wall a little and cannot strobe it.
export const HEAT_RISE_SECONDS = 0.3;
export const HEAT_COOL_SECONDS = 1;
// Heat per unit of height at full intensity: a pin three fifths of the way out in a peak is fully hot.
export const HEAT_GAIN = 1.65;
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
function clamp01(value: number): number {
    return value > 0 ? (value < 1 ? value : 1) : 0;
}

// Moves each pin's heat toward its height times the intensity, in place. `shade` is the height the pins are lit by
// (PinWall.shade), not the one they stand at: heat is slow, so heat that followed every hit would peak on the next offbeat.
// Allocation-free.
export function stepHeat(
    heat: Float32Array,
    shade: Readonly<Float32Array>,
    count: number,
    intensity: number,
    momentSwell: number,
    dt: number,
): void {
    const up = 1 - Math.exp(-Math.max(0, dt) / HEAT_RISE_SECONDS);
    const down = 1 - Math.exp(-Math.max(0, dt) / HEAT_COOL_SECONDS);
    const gain = HEAT_GAIN * intensity + HEAT_MOMENT_GAIN * momentSwell;
    for (let i = 0; i < count; i++) {
        const target = clamp01(gain * shade[i]);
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
const hotColor = new Float32Array(3);

// Writes each pin's color (r, g, b) into `colors` from the height it is lit by (PinWall.shade) and how hot it is: brushed
// steel that brightens with height and glows through red and orange as it heats, the lead contour, and the light of the
// two hits (`bassLit` and `snareLit`, per pin), which lands with their throw.
export function fillPinColors(
    colors: Float32Array,
    shade: Readonly<Float32Array>,
    heat: Readonly<Float32Array>,
    grid: PinGrid,
    frame: Readonly<PinWallFrame>,
    bassLit: Readonly<Float32Array>,
    snareLit: Readonly<Float32Array>,
): void {
    hueToRgb(frame.leadHue, leadRgb);
    const hasContour = frame.contour > 0;
    for (let i = 0; i < grid.count; i++) {
        const h = clamp01(shade[i]);
        const warm = heat[i];
        const base = 0.3 + 0.6 * h;
        let r = base * 0.85;
        let g = base * 0.92;
        let b = base;
        if (warm > 0) {
            hotRgb(warm, hotColor);
            const k = smoothRise(warm / HEAT_STEEL);
            // A hot pin keeps some of its shading by height, so the relief stays readable when the whole wall glows.
            const shade = 0.55 + 0.45 * h;
            r += (hotColor[0] * shade - r) * k;
            g += (hotColor[1] * shade - g) * k;
            b += (hotColor[2] * shade - b) * k;
        }
        if (hasContour) {
            const k = frame.contour * smoothBand(h - frame.contourLevel, 0.06);
            r += (leadRgb[0] * 1.6 - r) * k;
            g += (leadRgb[1] * 1.6 - g) * k;
            b += (leadRgb[2] * 1.6 - b) * k;
        }
        const hot = bassLit[i];
        const cool = snareLit[i];
        r += BASS_LIGHT_RGB[0] * hot + SNARE_LIGHT_RGB[0] * cool;
        g += BASS_LIGHT_RGB[1] * hot + SNARE_LIGHT_RGB[1] * cool;
        b += BASS_LIGHT_RGB[2] * hot + SNARE_LIGHT_RGB[2] * cool;
        const o = i * 3;
        colors[o] = r;
        colors[o + 1] = g;
        colors[o + 2] = b;
    }
}
