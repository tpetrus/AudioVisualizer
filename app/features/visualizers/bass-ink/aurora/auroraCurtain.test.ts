import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { AuroraCurtain } from './auroraCurtain';
import {
    AURORA_RICH_RENDER_SCALES,
    auroraCurtainConfig,
    layerRow,
    maxLayerCount,
    richLevelFor,
} from './auroraCurtainConfig';
import { ENHANCED_RENDER_SCALES } from '../enhanced/bassInkEnhancedConfig';
import { AURORA_MAX_LAYERS, auroraFragmentShader, glslFloat } from './auroraShaders';
import type { AuroraUniforms } from './auroraTypes';

const caps = { standard: 0.2, enhanced: 0.35 };
const rest: AuroraUniforms = {
    intensity: 0.5,
    calm: 0.5,
    vividness: 0,
    height: 0.6,
    ripple: 0.3,
    sway: 0.25,
    hueShift: 0.01,
    tintMix: 1,
    parallax: 0.4,
    drift: 0.3,
};

function make(): { curtain: AuroraCurtain; material: THREE.ShaderMaterial; u: Record<string, THREE.IUniform> } {
    const curtain = new AuroraCurtain(caps);
    const material = (curtain.object3d as THREE.Mesh).material as THREE.ShaderMaterial;
    return { curtain, material, u: material.uniforms };
}

function saturation(c: THREE.Color): number {
    const hi = Math.max(c.r, c.g, c.b);
    return hi === 0 ? 0 : (hi - Math.min(c.r, c.g, c.b)) / hi;
}

describe('AuroraCurtain mesh', () => {
    it('is one fullscreen additive quad drawn behind the cloud', () => {
        const { curtain, material } = make();
        expect(curtain.object3d).toBeInstanceOf(THREE.Mesh);
        expect(curtain.object3d.renderOrder).toBe(-1);
        expect(curtain.object3d.frustumCulled).toBe(false);
        expect(material.transparent).toBe(true);
        expect(material.blending).toBe(THREE.AdditiveBlending);
        expect(material.depthTest).toBe(false);
        expect(material.depthWrite).toBe(false);
    });

    it('starts standard, enabled, at rest, with dim gray tints', () => {
        const { curtain, u } = make();
        expect(curtain.enabled).toBe(true);
        expect(curtain.object3d.visible).toBe(true);
        expect(u.uLayers.value).toBe(2);
        expect(u.uRays.value).toBe(1);
        expect(u.uMaxLuma.value).toBe(caps.standard);
        expect(u.uAspect.value).toBe(1);
        expect(u.uTintMix.value).toBe(1);
        expect(u.uIntensity.value).toBe(0);
        const tint = u.uTint0.value as THREE.Color;
        expect(tint.r).toBeCloseTo(auroraCurtainConfig.restTint, 6);
        expect(saturation(tint)).toBe(0);
    });

    it('shows and hides with setEnabled', () => {
        const { curtain } = make();
        curtain.setEnabled(false);
        expect(curtain.enabled).toBe(false);
        expect(curtain.object3d.visible).toBe(false);
        curtain.setEnabled(true);
        expect(curtain.enabled).toBe(true);
        expect(curtain.object3d.visible).toBe(true);
    });
    it('scales the intensity by setFade, clamped, and treats a non-finite fade as 1', () => {
        const { curtain, u } = make();
        const uniforms: AuroraUniforms = { ...rest, intensity: 0.8 };
        curtain.update(uniforms);
        expect(u.uIntensity.value).toBeCloseTo(0.8, 6);
        curtain.setFade(0.25);
        curtain.update(uniforms);
        expect(u.uIntensity.value).toBeCloseTo(0.2, 6);
        curtain.setFade(-1);
        curtain.update(uniforms);
        expect(u.uIntensity.value).toBe(0);
        curtain.setFade(Number.NaN);
        curtain.update(uniforms);
        expect(u.uIntensity.value).toBeCloseTo(0.8, 6);
        curtain.setFade(2);
        curtain.update(uniforms);
        expect(u.uIntensity.value).toBeCloseTo(0.8, 6);
    });
});

describe('AuroraCurtain.setVariant', () => {
    const cases: [Parameters<AuroraCurtain['setVariant']>[0], number, number, number, number][] = [
        ['software', 0, 1, 0, caps.standard],
        ['software', 5, 1, 0, caps.standard],
        ['standard', 0, 2, 1, caps.standard],
        ['standard', 3, 2, 1, caps.standard],
        ['rich', 0, 4, 1, caps.enhanced],
        ['rich', 1, 3, 1, caps.enhanced],
        ['rich', 2, 2, 1, caps.enhanced],
        ['rich', 5, 2, 1, caps.enhanced],
        ['rich', -1, 4, 1, caps.enhanced],
        ['rich', NaN, 4, 1, caps.enhanced],
    ];
    it.each(cases)('%s level %s gives %s layers, rays %s, cap %s', (variant, level, layers, rays, luma) => {
        const { curtain, u } = make();
        curtain.setVariant(variant, level);
        expect(u.uLayers.value).toBe(layers);
        expect(u.uRays.value).toBe(rays);
        expect(u.uMaxLuma.value).toBe(luma);
    });

    it('defaults the level to 0', () => {
        const { curtain, u } = make();
        curtain.setVariant('rich');
        expect(u.uLayers.value).toBe(4);
    });

    it('is idempotent and never asks for a recompile', () => {
        const { curtain, material } = make();
        const version = material.version;
        const defines = JSON.stringify(material.defines);
        curtain.setVariant('rich', 1);
        curtain.setVariant('rich', 1);
        curtain.setVariant('software');
        expect(material.version).toBe(version);
        expect(JSON.stringify(material.defines)).toBe(defines);
    });
});

describe('AuroraCurtain.update', () => {
    it('copies every field into its uniform', () => {
        const { curtain, u } = make();
        curtain.update(rest);
        expect(u.uIntensity.value).toBe(0.5);
        expect(u.uHeight.value).toBe(0.6);
        expect(u.uRipple.value).toBe(0.3);
        expect(u.uSway.value).toBe(0.25);
        expect(u.uHueShift.value).toBe(0.01);
        expect(u.uTintMix.value).toBe(1);
        expect(u.uParallax.value).toBe(0.4);
        expect(u.uDrift.value).toBe(0.3);
    });

    it('replaces non-finite values with safe ones', () => {
        const { curtain, u } = make();
        curtain.update({
            intensity: NaN,
            calm: NaN,
            vividness: NaN,
            height: Infinity,
            ripple: NaN,
            sway: NaN,
            drift: NaN,
            hueShift: NaN,
            tintMix: NaN,
            parallax: NaN,
        });
        for (const name of ['uIntensity', 'uHeight', 'uRipple', 'uSway', 'uDrift', 'uHueShift', 'uParallax']) {
            expect(u[name].value).toBe(0);
        }
        expect(u.uTintMix.value).toBe(1);
    });
});

describe('AuroraCurtain.setTints', () => {
    const palette = { core: [1, 0.2, 0.1], edge: new Float32Array([0.1, 0.3, 1]) };

    it('copies in place, keeping the Color objects, and desaturates', () => {
        const { curtain, u } = make();
        const before = [u.uTint0.value, u.uTint1.value, u.uTint2.value];
        curtain.setTints(palette);
        curtain.update(rest);
        expect([u.uTint0.value, u.uTint1.value, u.uTint2.value]).toEqual(before);
        before.forEach((c, i) => expect(c).toBe([u.uTint0.value, u.uTint1.value, u.uTint2.value][i]));
        const core = u.uTint0.value as THREE.Color;
        const edge = u.uTint2.value as THREE.Color;
        const middle = u.uTint1.value as THREE.Color;
        expect(saturation(core)).toBeLessThan(saturation(new THREE.Color().setRGB(1, 0.2, 0.1)));
        expect(saturation(core)).toBeGreaterThan(0);
        expect(saturation(edge)).toBeLessThan(saturation(new THREE.Color().setRGB(0.1, 0.3, 1)));
        expect(middle.r).toBeCloseTo((core.r + edge.r) / 2, 6);
        expect(middle.b).toBeCloseTo((core.b + edge.b) / 2, 6);
    });

    it('desaturates less as the vividness rises, and treats a NaN vividness as 0', () => {
        const shown = (vividness: number) => {
            const { curtain, u } = make();
            curtain.setTints(palette);
            curtain.update({ ...rest, vividness });
            return u.uTint0.value as THREE.Color;
        };
        const flat = saturation(shown(0));
        const vivid = saturation(shown(1));
        expect(vivid).toBeGreaterThan(flat);
        expect(saturation(shown(0.5))).toBeGreaterThan(flat);
        expect(saturation(shown(0.5))).toBeLessThan(vivid);
        // Out of range clamps, and NaN reads as 0 (the flattest look).
        expect(saturation(shown(5))).toBeCloseTo(vivid, 9);
        expect(saturation(shown(Number.NaN))).toBeCloseTo(flat, 9);
        // Full vividness keeps (1 - desaturation * (1 - boost)) of the color.
        const keep = 1 - auroraCurtainConfig.desaturation * (1 - auroraCurtainConfig.vividBoost);
        const luma = 0.2126 * 1 + 0.7152 * 0.2 + 0.0722 * 0.1;
        expect(shown(1).r).toBeCloseTo(luma + (1 - luma) * keep, 6);
    });

    it('recomputes the tints in place on update, creating no new colors', () => {
        const { curtain, u } = make();
        const colors = [u.uTint0.value, u.uTint1.value, u.uTint2.value];
        curtain.setTints(palette);
        const spy = vi.spyOn(THREE.Color.prototype, 'clone');
        for (let i = 0; i < 5; i++) curtain.update({ ...rest, vividness: i / 4 });
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
        colors.forEach((c, i) => expect(c).toBe([u.uTint0.value, u.uTint1.value, u.uTint2.value][i]));
    });

    it('keeps luminance and treats bad channels as 0', () => {
        const { curtain, u } = make();
        curtain.setTints({ core: [0.5, 0.5, 0.5], edge: [NaN, -1, Infinity] });
        curtain.update(rest);
        const core = u.uTint0.value as THREE.Color;
        expect(core.g).toBeCloseTo(0.5, 6);
        const edge = u.uTint2.value as THREE.Color;
        expect([edge.r, edge.g, edge.b]).toEqual([0, 0, 0]);
    });

    it('snapshots the shown tints as the previous ones when tintMix drops, and only then', () => {
        const { curtain, u } = make();
        const previous = u.uPrevTint0.value as THREE.Color;
        curtain.setTints(palette);
        curtain.update(rest);
        // Steady and rising tintMix never snapshots.
        expect(previous.r).toBeCloseTo(auroraCurtainConfig.restTint, 6);
        curtain.update({ ...rest, tintMix: 0 });
        const core = u.uTint0.value as THREE.Color;
        expect(previous.r).toBeCloseTo(core.r, 6);
        // Tints change after the section change; the previous set holds while tintMix rises.
        curtain.setTints({ core: [0, 1, 0], edge: [0, 0, 1] });
        curtain.update({ ...rest, tintMix: 0.5 });
        expect(previous.r).not.toBeCloseTo((u.uTint0.value as THREE.Color).r, 3);
        curtain.update({ ...rest, tintMix: 0.5 });
        expect(previous.r).toBeGreaterThan(0.1);
    });

    it('starts a fade from the old color when setTints comes before update, as the scene calls them', () => {
        const { curtain, u } = make();
        const previous = u.uPrevTint0.value as THREE.Color;
        curtain.setTints(palette);
        curtain.update(rest);
        const old = (u.uTint0.value as THREE.Color).clone();
        curtain.setTints({ core: [0, 1, 0], edge: [0, 0, 1] });
        curtain.update({ ...rest, tintMix: 0 });
        expect(previous.r).toBeCloseTo(old.r, 6);
        expect(previous.g).toBeCloseTo(old.g, 6);
        expect(previous.b).toBeCloseTo(old.b, 6);
        expect(previous.g).not.toBeCloseTo((u.uTint0.value as THREE.Color).g, 3);
    });

    it('starts a change in the middle of a fade from the blended color', () => {
        const { curtain, u } = make();
        const previous = u.uPrevTint0.value as THREE.Color;
        curtain.setTints(palette);
        curtain.update(rest);
        const first = (u.uTint0.value as THREE.Color).clone();
        curtain.setTints({ core: [0, 1, 0], edge: [0, 0, 1] });
        curtain.update({ ...rest, tintMix: 0 });
        const second = (u.uTint0.value as THREE.Color).clone();
        curtain.update({ ...rest, tintMix: 0.4 });
        curtain.setTints({ core: [1, 1, 1], edge: [1, 1, 1] });
        curtain.update({ ...rest, tintMix: 0.1 });
        // What was shown at mix 0.4 was 60% of the first color and 40% of the second.
        expect(previous.r).toBeCloseTo(first.r * 0.6 + second.r * 0.4, 6);
        expect(previous.g).toBeCloseTo(first.g * 0.6 + second.g * 0.4, 6);
    });
});

describe('AuroraCurtain.setAspect and dispose', () => {
    it('ignores bad aspects', () => {
        const { curtain, u } = make();
        curtain.setAspect(1.78);
        expect(u.uAspect.value).toBe(1.78);
        for (const bad of [NaN, Infinity, 0, -2]) {
            curtain.setAspect(bad);
            expect(u.uAspect.value).toBe(1.78);
        }
    });

    it('frees the geometry and the material once', () => {
        const { curtain, material } = make();
        const geometry = (curtain.object3d as THREE.Mesh).geometry;
        const geometrySpy = vi.spyOn(geometry, 'dispose');
        const materialSpy = vi.spyOn(material, 'dispose');
        curtain.dispose();
        curtain.dispose();
        expect(geometrySpy).toHaveBeenCalledTimes(1);
        expect(materialSpy).toHaveBeenCalledTimes(1);
    });
});

describe('config and shader source', () => {
    it('sets MAX_LAYERS to the largest layer count in the table', () => {
        expect(AURORA_MAX_LAYERS).toBe(maxLayerCount());
        expect(AURORA_MAX_LAYERS).toBe(4);
        expect(auroraFragmentShader).toContain(`#define MAX_LAYERS ${AURORA_MAX_LAYERS}`);
        expect(auroraCurtainConfig.periods.length).toBeGreaterThanOrEqual(AURORA_MAX_LAYERS);
        expect(auroraCurtainConfig.cellsPerUnit.length).toBeGreaterThanOrEqual(AURORA_MAX_LAYERS);
    });

    it('keeps the periods whole numbers, growing with depth, and the ray density whole', () => {
        const { periods, rayDensity } = auroraCurtainConfig;
        for (const p of periods) expect(Number.isInteger(p)).toBe(true);
        expect([...periods].sort((a, b) => a - b)).toEqual([...periods]);
        expect(Number.isInteger(rayDensity)).toBe(true);
    });

    it('caps the summed luminance and breaks out of the layer loop', () => {
        expect(auroraFragmentShader).toContain('if (i >= uLayers) break;');
        expect(auroraFragmentShader).toContain('c *= uMaxLuma * (1.0 - exp(-luma / uMaxLuma)) / max(luma, 1e-5);');
        expect(auroraFragmentShader).toContain('dot(c, vec3(0.299, 0.587, 0.114))');
        expect(auroraFragmentShader).toContain('#include <colorspace_fragment>');
    });

    it('writes float literals with a decimal point', () => {
        expect(glslFloat(8)).toBe('8.0');
        expect(glslFloat(0.45)).toBe('0.45');
    });

    it('reads a level outside the table as the nearest row', () => {
        expect(layerRow('rich', 99)).toEqual({ layers: 2, rays: true });
        expect(layerRow('standard', -3)).toEqual({ layers: 2, rays: true });
    });
});

describe('richLevelFor', () => {
    it('keeps its copy of the render scales equal to the enhanced config', () => {
        expect(AURORA_RICH_RENDER_SCALES).toEqual(ENHANCED_RENDER_SCALES);
    });

    it('has a rich row for every step-down level', () => {
        expect(auroraCurtainConfig.table.rich).toHaveLength(AURORA_RICH_RENDER_SCALES.length);
    });

    it('maps each render scale to its level, the nearest one for an inexact scale, and a bad one to 0', () => {
        expect(AURORA_RICH_RENDER_SCALES.map(richLevelFor)).toEqual([0, 1, 2]);
        expect(richLevelFor(0.74)).toBe(1);
        expect(richLevelFor(0.1)).toBe(2);
        expect(richLevelFor(Number.NaN)).toBe(0);
    });
});

// A port of the fragment shader's hash21 and periodicNoise, so the wrap can be checked without a GPU. GLSL fract is
// x - floor(x), and mod is x - y * floor(x / y), which differs from JS % for negative x.
const fract = (x: number) => x - Math.floor(x);
const glslMod = (x: number, y: number) => x - y * Math.floor(x / y);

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
    const x0 = glslMod(cx, period);
    const x1 = glslMod(cx + 1, period);
    const a = hash21(x0, cy);
    const b = hash21(x1, cy);
    const c = hash21(x0, cy + 1);
    const d = hash21(x1, cy + 1);
    const mix = (m: number, n: number, t: number) => m + (n - m) * t;
    return mix(mix(a, b, fx), mix(c, d, fx), fy);
}

describe('periodic noise wrap', () => {
    const xs = [-13.7, -2.25, -0.5, 0, 0.3, 1.9, 6.45, 21.1];
    const ys = [-4.2, 0, 1.5, 7.31, 20.8];
    const { periods, rayDensity } = auroraCurtainConfig;

    it.each([...periods])('repeats after one whole period of %s cells', (period) => {
        for (const x of xs) {
            for (const y of ys) {
                expect(periodicNoise(x + period, y, period)).toBeCloseTo(periodicNoise(x, y, period), 9);
            }
        }
    });

    it.each([...periods])('repeats the ray octave of period %s after one ray period', (period) => {
        const ray = period * rayDensity;
        for (const x of xs) {
            for (const y of ys) {
                expect(periodicNoise(x * rayDensity + ray, y, ray)).toBeCloseTo(
                    periodicNoise(x * rayDensity, y, ray),
                    9,
                );
            }
        }
    });
});
