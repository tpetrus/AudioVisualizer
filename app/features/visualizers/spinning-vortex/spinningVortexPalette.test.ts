import { describe, expect, it } from 'vitest';
import { MARCH_FRAGMENT, glslFloat } from './spinningVortexShaders';
import { VORTEX_EMISSIVE_BOUNDS, VORTEX_PALETTE_GLSL, vortexPaletteCpu } from './spinningVortexPalette';

// The variant tints of spinningVortexShaders.ts.
const TINTS = [
    [0.5, 0.72, 1.0],
    [0.68, 0.55, 1.0],
    [0.42, 0.92, 0.88],
] as const;

function colorOf(depth: number, phase: number, tint: readonly number[], leadHue: number, energy: number): number[] {
    const out = [0, 0, 0];
    vortexPaletteCpu(depth, phase, tint, leadHue, energy, out);
    return out;
}

function distance(a: number[], b: number[]): number {
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

describe('vortexPaletteCpu', () => {
    it('stays within 0..1 on every channel, also for inputs outside their range', () => {
        for (const tint of TINTS) {
            for (let depth = -0.5; depth <= 1.5; depth += 0.25) {
                for (let phase = -2; phase <= 2; phase += 0.37) {
                    for (const leadHue of [-0.3, 0, 0.33, 0.7, 1.4]) {
                        for (const energy of [-1, 0, 0.5, 1, 3]) {
                            for (const c of colorOf(depth, phase, tint, leadHue, energy)) {
                                expect(c).toBeGreaterThanOrEqual(0);
                                expect(c).toBeLessThanOrEqual(1);
                            }
                        }
                    }
                }
            }
        }
    });

    it('has period 1 in phase', () => {
        for (const phase of [0, 0.13, 0.5, 0.87]) {
            const a = colorOf(0.4, phase, TINTS[1], 0.2, 0.3);
            const b = colorOf(0.4, phase + 1, TINTS[1], 0.2, 0.3);
            const c = colorOf(0.4, phase - 3, TINTS[1], 0.2, 0.3);
            expect(distance(a, b)).toBeLessThan(1e-9);
            expect(distance(a, c)).toBeLessThan(1e-9);
        }
    });

    it('gives distinct colors for the three variants (AC3)', () => {
        const colors = TINTS.map((tint) => colorOf(0.3, 0.2, tint, 0.5, 0.5));
        for (let i = 0; i < 3; i++) {
            for (let j = i + 1; j < 3; j++) {
                expect(distance(colors[i], colors[j])).toBeGreaterThan(0.05);
            }
        }
    });

    it('gives distinct colors for different lead hues (AC3)', () => {
        const colors = [0, 0.33, 0.66, 0.9].map((hue) => colorOf(0.3, 0.2, TINTS[0], hue, 0.5));
        for (let i = 0; i < colors.length; i++) {
            for (let j = i + 1; j < colors.length; j++) {
                expect(distance(colors[i], colors[j])).toBeGreaterThan(0.02);
            }
        }
    });

    it('runs warm near the camera and cool far away', () => {
        const near = colorOf(0, 0, TINTS[0], 0.5, 0);
        const far = colorOf(1, 0, TINTS[0], 0.5, 0);
        expect(near[0]).toBeGreaterThan(near[2]);
        expect(far[2]).toBeGreaterThan(far[0]);
    });

    it('lets the energy move the color, but only a little (a slow input)', () => {
        const calm = colorOf(0.5, 0.3, TINTS[2], 0.1, 0);
        const intense = colorOf(0.5, 0.3, TINTS[2], 0.1, 1);
        expect(distance(calm, intense)).toBeGreaterThan(0);
        expect(distance(calm, intense)).toBeLessThan(0.5);
    });

    it('writes into a typed array too', () => {
        const out = new Float64Array(3);
        vortexPaletteCpu(0.5, 0.5, TINTS[0], 0.5, 0.5, out);
        expect(Array.from(out)).toEqual(colorOf(0.5, 0.5, TINTS[0], 0.5, 0.5));
    });
});

describe('VORTEX_EMISSIVE_BOUNDS', () => {
    it('keeps every bound at or under the old maximum of its term', () => {
        expect(VORTEX_EMISSIVE_BOUNDS.veins).toBeLessThanOrEqual(1);
        expect(VORTEX_EMISSIVE_BOUNDS.ember).toBeLessThanOrEqual(2.0);
        expect(VORTEX_EMISSIVE_BOUNDS.frost).toBeLessThanOrEqual(6.75);
        expect(VORTEX_EMISSIVE_BOUNDS.strobe).toBeLessThanOrEqual(0.2);
        expect(VORTEX_EMISSIVE_BOUNDS.endCore).toBeLessThanOrEqual(3.75);
    });

    it('injects the same values into the GLSL', () => {
        const names = {
            veins: 'VORTEX_VEINS_MAX',
            ember: 'VORTEX_EMBER_MAX',
            frost: 'VORTEX_FROST_MAX',
            strobe: 'VORTEX_STROBE_MAX',
            endCore: 'VORTEX_END_CORE_MAX',
        } as const;
        for (const [key, name] of Object.entries(names)) {
            const value = VORTEX_EMISSIVE_BOUNDS[key as keyof typeof names];
            expect(VORTEX_PALETTE_GLSL).toContain(`const float ${name} = ${glslFloat(value)};`);
        }
    });

    it('is included by the march fragment, before main', () => {
        expect(MARCH_FRAGMENT).toContain(VORTEX_PALETTE_GLSL);
        expect(VORTEX_PALETTE_GLSL).toContain(
            'vec3 vortexPalette(float depth, float phase, vec3 variantTint, float leadHue, float energy) {',
        );
        expect(VORTEX_PALETTE_GLSL).toContain('vec3 vortexEmission(');
    });
});
