import { describe, expect, it } from 'vitest';
import { auroraCurtainConfig as config } from './auroraCurtainConfig';
import { auroraFragmentShader } from './auroraShaders';

// A TypeScript port of the fragment shader's `hash21` and `periodicNoise`, line for line, so the wrap can be checked
// numerically without a GPU.
const fract = (v: number): number => v - Math.floor(v);
const mod = (a: number, b: number): number => a - b * Math.floor(a / b);

function hash21(px: number, py: number): number {
    let x = fract(px * 123.34);
    let y = fract(py * 456.21);
    const d = x * (x + 45.32) + y * (y + 45.32);
    x += d;
    y += d;
    return fract(x * y);
}

function periodicNoise(px: number, py: number, period: number): number {
    const cx = Math.floor(px);
    const cy = Math.floor(py);
    let fx = fract(px);
    let fy = fract(py);
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const x0 = mod(cx, period);
    const x1 = mod(cx + 1, period);
    const a = hash21(x0, cy);
    const b = hash21(x1, cy);
    const c = hash21(x0, cy + 1);
    const d = hash21(x1, cy + 1);
    const mix = (p: number, q: number, t: number): number => p + (q - p) * t;
    return mix(mix(a, b, fx), mix(c, d, fx), fy);
}

// The sample grid: negative, fractional and large x, and several rows.
const xs = Array.from({ length: 83 }, (_, i) => -20.5 + i * 0.731);
const ys = [0, 1.3, 7.31, 40.7];

function expectWraps(period: number): void {
    for (const x of xs) {
        for (const y of ys) {
            expect(Math.abs(periodicNoise(x + period, y, period) - periodicNoise(x, y, period))).toBeLessThan(1e-6);
        }
    }
}

describe('aurora periodic noise wrap', () => {
    it('reads its periods from the config as whole numbers', () => {
        for (const p of config.periods) expect(Number.isInteger(p)).toBe(true);
        expect(Number.isInteger(config.rayDensity)).toBe(true);
        expect(Number.isInteger(config.fineRayDensity)).toBe(true);
    });

    it('emits the same periods into the shader string', () => {
        const body = /float layerPeriod\(int i\) \{([\s\S]*?)\n\}/.exec(auroraFragmentShader)?.[1] ?? '';
        const values = [...body.matchAll(/return ([0-9.]+);/g)].map((m) => Number(m[1]));
        expect(values).toEqual([...config.periods]);
        for (const v of values) expect(Number.isInteger(v)).toBe(true);
    });

    it('repeats every layer pattern after one period', () => {
        for (const period of config.periods) expectWraps(period);
    });

    it('repeats the rays after one period of the layer', () => {
        for (const period of config.periods) {
            expectWraps(period * config.rayDensity);
        }
    });

    it('repeats the fine rays after one period of the layer', () => {
        for (const period of config.periods) {
            expectWraps(period * config.rayDensity * config.fineRayDensity);
        }
    });

    it('would fail on a non-integer period', () => {
        const bad = config.periods[0] + 0.5;
        const worst = Math.max(
            ...xs.map((x) => Math.abs(periodicNoise(x + bad, 1.3, bad) - periodicNoise(x, 1.3, bad))),
        );
        expect(worst).toBeGreaterThan(1e-3);
    });
});
