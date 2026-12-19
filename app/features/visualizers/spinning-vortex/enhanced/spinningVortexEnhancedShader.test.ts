import { createGlslang } from 'glslang-wasm';
import { ShaderChunk } from 'three';
import { describe, expect, it } from 'vitest';
import { ENHANCED_DECLARATIONS_MARKER, ENHANCED_SHADING_MARKER, MARCH_FRAGMENT } from '../spinningVortexShaders';
import { VORTEX_EMISSIVE_BOUNDS } from '../spinningVortexPalette';
import { spinningVortexEnhancedConfig } from './spinningVortexEnhancedConfig';
import {
    ENHANCED_DECLARATIONS,
    ENHANCED_OUTPUT_FRAGMENT,
    ENHANCED_SHADING,
    injectEnhancedSurface,
    neutralToneMap,
} from './spinningVortexEnhancedShader';

const config = spinningVortexEnhancedConfig;

describe('injectEnhancedSurface', () => {
    it('replaces both markers and leaves the rest of the march alone', () => {
        const source = injectEnhancedSurface(MARCH_FRAGMENT);

        expect(source).not.toContain(ENHANCED_DECLARATIONS_MARKER);
        expect(source).not.toContain(ENHANCED_SHADING_MARKER);
        expect(source).toContain(ENHANCED_DECLARATIONS);
        expect(source).toContain(ENHANCED_SHADING);
        expect(
            source
                .replace(ENHANCED_DECLARATIONS, ENHANCED_DECLARATIONS_MARKER)
                .replace(ENHANCED_SHADING, ENHANCED_SHADING_MARKER),
        ).toBe(MARCH_FRAGMENT);
    });

    it('throws when either marker is missing', () => {
        expect(() => injectEnhancedSurface(MARCH_FRAGMENT.replace(ENHANCED_DECLARATIONS_MARKER, ''))).toThrow(/marker/);
        expect(() => injectEnhancedSurface(MARCH_FRAGMENT.replace(ENHANCED_SHADING_MARKER, ''))).toThrow(/marker/);
        expect(() => injectEnhancedSurface('void main() {}')).toThrow(/marker/);
    });

    it('is behind ENHANCED_SURFACE, so a program without the define is the basic one', () => {
        for (const block of [ENHANCED_DECLARATIONS, ENHANCED_SHADING]) {
            expect(block.trim().startsWith('#ifdef ENHANCED_SURFACE')).toBe(true);
            expect(block.trim().endsWith('#endif')).toBe(true);
        }
    });

    it('has no sampler, no environment and no cube-UV include: the surface is analytic', () => {
        const all = ENHANCED_DECLARATIONS + ENHANCED_SHADING;
        expect(all).not.toMatch(/sampler|texture|envMap|cube_uv|textureCubeUV|uStone|uIce|uTexScale|uPixelFootprint/);
        expect(ENHANCED_DECLARATIONS).toMatch(/uniform float uEnhance;/);
    });

    it('builds on the palette, and keeps the fade mix as its last line so uEnhance 0 is the basic picture', () => {
        expect(ENHANCED_SHADING).toContain('pal');
        expect(ENHANCED_SHADING).toContain('vortexEmission(');
        expect(ENHANCED_SHADING.trim().split('\n').slice(-3)[0]).toContain('col = mix(col, enhanced, uEnhance);');
    });

    it('is periodic: the detail noise wraps its cell index to the period, on the wall coordinates', () => {
        expect(ENHANCED_DECLARATIONS).toContain('mod(i, period)');
        expect(ENHANCED_SHADING).toContain('enhNoise(wallUv, vec2(6.0, 4.0))');
        // Whole-number periods, so the wrap of the travel never pops.
        for (const match of ENHANCED_SHADING.matchAll(/vec2\((\d+\.\d), (\d+\.\d)\)\)/g)) {
            expect(Number.isInteger(Number(match[1]))).toBe(true);
            expect(Number.isInteger(Number(match[2]))).toBe(true);
        }
    });

    it('drives every glow from geometry, depth and the slow intensity: no flash, strobe, kick, snare or lead input', () => {
        const added = ENHANCED_SHADING.split('\n')
            .filter((line) => !/uKickGlow/.test(line))
            .join('\n');
        expect(added).not.toMatch(/uStrobe|uFissure|uFrost|uFlash|uLead|uSnare|uGlintTick/);
        // The kick glow line is the basic look's, unchanged, and it reads uKickGlow (already limited).
        expect(ENHANCED_SHADING).toContain(
            'enhanced += mix(tint * 0.55, ribColor, ribAmt) * uKickGlow * uGlow * 1.2 * exp(-dist * 0.35) * diff;',
        );
    });

    it('adds the veins only through vortexEmission, with a weight that leaves room under the bound for the basic veins', () => {
        expect(ENHANCED_SHADING).toMatch(/vortexEmission\(pal, enhVeinWeight, vec3\(0\.0\), 0\.0,/);
        expect(config.veinGlow).toBeGreaterThan(0);
        expect(config.veinGlow).toBeLessThanOrEqual(0.3);
        expect(VORTEX_EMISSIVE_BOUNDS.veins).toBeLessThanOrEqual(1);
    });

    it('keeps the body under the bloom threshold and the glow above it', () => {
        expect(config.surfaceKnee).toBeLessThan(config.surfaceCap);
        expect(config.surfaceCap).toBeLessThan(config.bloomThreshold);
        expect(config.rimGlow).toBeGreaterThan(config.bloomThreshold);
        expect(ENHANCED_SHADING).toContain('enhSoftCap(enhanced)');
    });

    it('keeps the bloom within the flash cap and lowers the threshold so the glow blooms', () => {
        expect(config.bloomFlashGain).toBeLessThanOrEqual(0.25);
        expect(config.bloomThreshold).toBeGreaterThanOrEqual(0.55);
        expect(config.bloomThreshold).toBeLessThanOrEqual(0.65);
    });
});

describe('neutralToneMap', () => {
    const out = [0, 0, 0];

    // Hue in degrees from RGB.
    function hue([r, g, b]: number[]): number {
        const max = Math.max(r, g, b);
        const delta = max - Math.min(r, g, b);
        if (delta === 0) return 0;
        let h: number;
        if (max === r) h = ((g - b) / delta) % 6;
        else if (max === g) h = (b - r) / delta + 2;
        else h = (r - g) / delta + 4;
        return (h * 60 + 360) % 360;
    }
    const hueDistance = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

    it('passes values below the compression start through apart from the toe offset', () => {
        neutralToneMap([0.5, 0.3, 0.2], 1, out);
        // The smallest channel 0.2 is above the toe (0.08), so the offset is a constant 0.04.
        expect(out[0]).toBeCloseTo(0.46, 12);
        expect(out[1]).toBeCloseTo(0.26, 12);
        expect(out[2]).toBeCloseTo(0.16, 12);
        neutralToneMap([0.7, 0.05, 0.05], 1, out);
        const toe = 0.05 - 6.25 * 0.05 * 0.05;
        expect(out[0]).toBeCloseTo(0.7 - toe, 12);
        expect(out[1]).toBeCloseTo(0.05 - toe, 12);
    });

    it('applies the exposure before the curve and can write over its input', () => {
        const rgb = [0.25, 0.25, 0.25];
        neutralToneMap(rgb, 2, rgb);
        expect(rgb[0]).toBeCloseTo(0.5 - 0.04, 12);
    });

    it('compresses a peak above the start, never past 1, and monotonically', () => {
        let previous = 0;
        for (let peak = 0.8; peak < 50; peak *= 1.3) {
            neutralToneMap([peak, 0.2, 0.2], 1, out);
            expect(Math.max(...out)).toBeLessThan(1);
            expect(Math.max(...out)).toBeGreaterThan(previous);
            previous = Math.max(...out);
        }
    });

    it.each([
        ['the orange fissures', [1.0 * 2.2, 0.42 * 2.2, 0.08 * 2.2]],
        ['the cyan frost', [0.5 * 1.5, 1.0 * 1.5, 1.0 * 1.5]],
    ])('keeps %s in their hue and channel order at the config exposure', (_name, emissive) => {
        const base = [0.12, 0.16, 0.22];
        const color = emissive.map((value, index) => value + base[index]);

        neutralToneMap(color, config.exposure, out);

        expect(hueDistance(hue(out), hue(color))).toBeLessThan(10);
        const order = (rgb: number[]) => [0, 1, 2].sort((a, b) => rgb[b] - rgb[a] || a - b);
        expect(order(out)).toEqual(order(color));
    });
});

describe('the output fragment', () => {
    it('mixes the basic gamma picture with the tone-mapped one by uEnhance', () => {
        expect(ENHANCED_OUTPUT_FRAGMENT).toContain('vec3 basic = pow(clamp(col, 0.0, 1.0), vec3(0.4545));');
        expect(ENHANCED_OUTPUT_FRAGMENT).toContain(
            'vec3 toned = pow(clamp(NeutralToneMap(col, uExposure), 0.0, 1.0), vec3(0.4545));',
        );
        expect(ENHANCED_OUTPUT_FRAGMENT).toContain('gl_FragColor = vec4(mix(basic, toned, uEnhance), 1.0);');
    });

    it('has an edge-weighted radial chromatic aberration: three samples of tHdr, no flash, a sharp center', () => {
        const source = ENHANCED_OUTPUT_FRAGMENT;
        expect(source).toContain('uniform float uChromatic;');
        expect(source.match(/texture2D\(tHdr,/g)).toHaveLength(3);
        expect(source).toContain('texture2D(tHdr, vUv + shift).r');
        expect(source).toContain('texture2D(tHdr, vUv).g');
        expect(source).toContain('texture2D(tHdr, vUv - shift).b');
        expect(source).toContain('uChromatic * edge * edge');
        expect(source).not.toMatch(/flash|strobe|kick|snare/i);
    });

    it('has the same tone map as the TypeScript port, line for line', () => {
        for (const line of [
            'const float StartCompression = 0.8 - 0.04;',
            'const float Desaturation = 0.15;',
            'color *= exposure;',
            'float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;',
            'color -= offset;',
            'if (peak < StartCompression) return color;',
            'float newPeak = 1.0 - d * d / (peak + d - StartCompression);',
            'color *= newPeak / peak;',
            'float g = 1.0 - 1.0 / (Desaturation * (peak - newPeak) + 1.0);',
            'return mix(color, vec3(newPeak), g);',
        ]) {
            expect(ENHANCED_OUTPUT_FRAGMENT).toContain(line);
        }
    });
});

// A real GLSL front end (glslang, type checking included) over the shaders as three assembles them, so a type slip such
// as a vec4 assigned to a vec3 fails here and not only in the browser. The wasm loads once per file.
const glslang = await createGlslang();

// three's WebGL 2 prefix, reduced to what these shaders use: the version line, the precision, the defines and a fragment
// output, then the ShaderChunk includes expanded the way three's resolveIncludes does.
function assembleFragment(body: string, defines: Record<string, string | number>): string {
    const defineLines = Object.entries(defines).map(([name, value]) => `#define ${name} ${value}`);
    const expanded = body.replace(/^[ \t]*#include <(\w+)>/gm, (_match, name: string) => {
        const chunk = (ShaderChunk as Record<string, string>)[name];
        if (chunk === undefined) throw new Error(`Unknown shader chunk ${name}`);
        return chunk;
    });
    return [
        '#version 300 es',
        'precision highp float;',
        'precision highp int;',
        'precision highp sampler2D;',
        'layout(location = 0) out highp vec4 pc_fragColor;',
        '#define gl_FragColor pc_fragColor',
        '#define varying in',
        '#define texture2D texture',
        // Declared by three's prefix too, so a shader that redeclares them must fail here as it would in the app.
        'uniform mat4 viewMatrix;',
        'uniform vec3 cameraPosition;',
        'uniform bool isOrthographic;',
        ...defineLines,
        expanded,
    ].join('\n');
}

async function errorsOf(source: string): Promise<string[]> {
    const { diagnostics } = await glslang.check(source, { stage: 'fragment', link: true });
    return diagnostics.filter((entry) => entry.severity === 'error').map((entry) => entry.message);
}

describe('assembled march shaders type-check', () => {
    const enhancedDefines = {
        STEPS: 40,
        HDR_OUTPUT: 1,
        ENHANCED_SURFACE: 1,
    };
    const enhancedSource = injectEnhancedSurface(MARCH_FRAGMENT);

    it('accepts the basic, the HDR and the enhanced march and the enhanced output', async () => {
        expect(await errorsOf(assembleFragment(MARCH_FRAGMENT, { STEPS: 40 }))).toEqual([]);
        expect(await errorsOf(assembleFragment(MARCH_FRAGMENT, { STEPS: 40, HDR_OUTPUT: 1 }))).toEqual([]);
        expect(await errorsOf(assembleFragment(enhancedSource, enhancedDefines))).toEqual([]);
        expect(await errorsOf(assembleFragment(ENHANCED_OUTPUT_FRAGMENT, {}))).toEqual([]);
    });

    it('rejects a vec4 assigned to a vec3 in the enhanced shading', async () => {
        const slip = 'vec3 enhanced = enhAlbedo';
        expect(enhancedSource).toContain(slip);
        const broken = enhancedSource
            .replace(slip, 'vec3 enhanced = vec4(1.0)')
            .replace(/ \* \(0\.15 \+ 1\.2 \* enhShade \* lamp\) \* mix\(0\.4, 1\.0, open\);/, ';');
        const errors = await errorsOf(assembleFragment(broken, enhancedDefines));
        expect(errors.join('\n')).toMatch(/cannot convert from .*4-component vector.* to .*3-component vector/);
    });
});
