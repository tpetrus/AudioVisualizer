import { describe, expect, it } from 'vitest';
import {
    CubesGlints,
    ENHANCED_GLINT_SCALE,
    ENHANCED_GLINT_SCALES,
    GLINT_GROUPS,
    GLINT_MEAN_MAX,
    GLINT_PEAK,
    type GlintLayers,
} from './cubesGlints';
import type { CubeMaterialVariant } from './cubesMaterialVariant';
import { cubesEnhancedConfig } from './enhanced/cubesEnhancedConfig';

const DT = 1 / 60;
const COUNT = 42 * 32;
const SILENT: GlintLayers = { hats: 0, high: 0, mid: 0, lead: 0 };
const FULL: GlintLayers = { hats: 1, high: 1, mid: 1, lead: 1 };
const LAYERS = ['hats', 'high', 'mid', 'lead'] as const;

const mean = (values: Float32Array) => values.reduce((total, value) => total + value, 0) / values.length;

describe('CubesGlints', () => {
    it('is dark, and costs no light at all, while every layer is silent', () => {
        expect(new CubesGlints(COUNT).step(SILENT, DT)).toBeUndefined();
    });

    it.each(LAYERS.map((layer, group) => [layer, group] as const))(
        'lights only its own cubes for the %s',
        (layer, g) => {
            const glints = new CubesGlints(COUNT);
            let lit = 0;
            for (let i = 0; i < 60; i++) {
                glints.step({ ...SILENT, [layer]: 1 }, DT)!.forEach((light, cube) => {
                    if (light === 0) return;
                    expect(glints.groups[cube]).toBe(g);
                    lit++;
                });
            }
            expect(lit).toBeGreaterThan(0);
        },
    );

    it('shares the cubes between the groups and leaves some out', () => {
        const { groups } = new CubesGlints(COUNT);
        for (let g = -1; g < GLINT_GROUPS; g++) {
            expect(groups.filter((group) => group === g).length).toBeGreaterThan(COUNT * 0.1);
        }
    });

    it('rises within 0.03 s and falls over 0.3 s', () => {
        const glints = new CubesGlints(COUNT);
        for (let i = 0; i < 30; i++) glints.step({ ...SILENT, hats: 1 }, 0.001);
        expect(glints.levels[0]).toBeCloseTo(1 - Math.exp(-1), 2);
        for (let i = 0; i < 60; i++) glints.step({ ...SILENT, hats: 1 }, DT);
        for (let i = 0; i < 300; i++) glints.step(SILENT, 0.001);
        expect(glints.levels[0]).toBeCloseTo(Math.exp(-1), 2);
    });

    it.each([1, 7, 50, COUNT, 75 * 32])('stays inside the caps per cube and on average with %i cubes', (count) => {
        for (const scale of [1, ENHANCED_GLINT_SCALE]) {
            const glints = new CubesGlints(count);
            for (let i = 0; i < 240; i++) {
                const light = glints.step(FULL, DT, scale);
                if (!light) continue;
                expect(Math.max(...light)).toBeLessThanOrEqual(GLINT_PEAK * scale + 1e-6);
                expect(Math.min(...light)).toBeGreaterThanOrEqual(0);
                expect(mean(light)).toBeLessThanOrEqual(GLINT_MEAN_MAX * scale + 1e-6);
            }
        }
    });

    it.each(Object.keys(cubesEnhancedConfig.material) as CubeMaterialVariant[])(
        'keeps color plus emission of a full glint within the peak with %s cubes',
        (variant) => {
            const material = cubesEnhancedConfig.material[variant];
            // A white material, so the cube's color is the glint itself; the emission adds it again, fully flashed.
            expect(material.color).toBe(0xffffff);
            const shown = GLINT_PEAK * ENHANCED_GLINT_SCALES[variant];
            expect(shown * (1 + material.emissiveBase + material.emissiveFlash)).toBeLessThanOrEqual(GLINT_PEAK);
        },
    );

    it('uses the scale of the material the look draws with', () => {
        expect(ENHANCED_GLINT_SCALE).toBe(ENHANCED_GLINT_SCALES[cubesEnhancedConfig.cubeMaterial]);
    });

    it('treats a bad layer or step as nothing', () => {
        const glints = new CubesGlints(COUNT);
        expect(glints.step({ hats: Number.NaN, high: -1, mid: Number.NaN, lead: Number.NaN }, DT)).toBeUndefined();
        expect(glints.step(FULL, Number.NaN)).toBeUndefined();
        const light = glints.step({ ...FULL, hats: 9 }, 5)!;
        expect(light.every(Number.isFinite)).toBe(true);
        expect(Math.max(...light)).toBeLessThanOrEqual(GLINT_PEAK);
    });

    it('carries its levels and twinkles over to the glints of another grid size', () => {
        const old = new CubesGlints(COUNT);
        const never = new CubesGlints(COUNT);
        for (let i = 0; i < 100; i++) {
            old.step(FULL, DT);
            never.step(FULL, DT);
        }

        const smaller = new CubesGlints(50);
        smaller.carryFrom(old);
        expect(Array.from(smaller.levels)).toEqual(Array.from(old.levels));

        // At the same size the carried glints draw exactly what an uninterrupted grid does.
        const same = new CubesGlints(COUNT);
        same.carryFrom(old);
        expect(Array.from(same.step(FULL, DT)!)).toEqual(Array.from(never.step(FULL, DT)!));
    });

    it('goes dark at once on reset', () => {
        const glints = new CubesGlints(COUNT);
        glints.step(FULL, DT);
        glints.reset();
        expect(glints.step(SILENT, DT)).toBeUndefined();
        expect(glints.light.every((light) => light === 0)).toBe(true);
    });
});
