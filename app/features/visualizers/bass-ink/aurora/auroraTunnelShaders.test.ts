import { createGlslang } from 'glslang-wasm';
import { ShaderChunk } from 'three';
import { describe, expect, it } from 'vitest';
import { auroraFragmentFinish, auroraFragmentPrelude, glslFloat } from './auroraShaders';
import { auroraTunnelConfig } from './auroraTunnelConfig';
import { auroraTunnelFragmentShader, auroraTunnelVertexShader } from './auroraTunnelShaders';

describe('tunnel shader source', () => {
    it('is assembled from the shared prelude and finish, with its own streak field between them', () => {
        expect(auroraTunnelFragmentShader.startsWith(auroraFragmentPrelude)).toBe(true);
        expect(auroraTunnelFragmentShader).toContain(auroraFragmentFinish);
        expect(auroraTunnelFragmentShader).toContain('vec3 sum = vec3(0.0);');
        expect(auroraTunnelFragmentShader).toContain('float mask = cameraFade * inkFade;');
        expect(auroraTunnelFragmentShader).toContain(
            'c *= uMaxLuma * (1.0 - exp(-luma / uMaxLuma)) / max(luma, 1e-5);',
        );
    });

    it('does not use the curtain layer sum, so no band or ring structure is left', () => {
        const body = auroraTunnelFragmentShader.slice(auroraFragmentPrelude.length);
        expect(body).not.toContain('bandPhase');
        expect(body).not.toContain('ribbon');
        expect(body).not.toContain('columnRise');
        expect(body).not.toContain('vertical');
        expect(auroraTunnelFragmentShader).not.toContain('float ribbon =');
    });

    it('does not depend on uParallax outside the shared declaration, nor on the screen', () => {
        const body = auroraTunnelFragmentShader.slice(auroraFragmentPrelude.length);
        expect(body).not.toContain('uParallax');
        expect(body).not.toContain('ndc');
    });

    it('closes the lane lattice at the seam and the drift wrap with whole numbers', () => {
        for (const lanes of auroraTunnelConfig.lanes) expect(Number.isInteger(lanes)).toBe(true);
        expect(Number.isInteger(auroraTunnelConfig.speedMin)).toBe(true);
        expect(Number.isInteger(auroraTunnelConfig.speedMax)).toBe(true);
        expect(Number.isInteger(auroraTunnelConfig.hazeAround)).toBe(true);
        expect(Number.isInteger(auroraTunnelConfig.hazeStream)).toBe(true);
        expect(Number.isInteger(auroraTunnelConfig.shimmerCycles)).toBe(true);
        for (const lanes of auroraTunnelConfig.lanes) {
            expect(auroraTunnelFragmentShader).toContain(`return ${lanes}.0;`);
        }
        // The drift is multiplied only by a speed built from a floored hash on a whole minimum, and a whole stream count.
        expect(auroraTunnelFragmentShader).toContain(`float speed = ${auroraTunnelConfig.speedMin}.0 + floor(`);
        expect(auroraTunnelFragmentShader).toContain('speed * uDrift');
        expect(auroraTunnelFragmentShader).toContain(`${auroraTunnelConfig.hazeStream}.0 * uDrift`);
    });

    it('masks with the camera-end and ink-end fades along v only', () => {
        expect(auroraTunnelFragmentShader).toContain(
            `smoothstep(0.0, ${glslFloat(auroraTunnelConfig.cameraFadeLength)}, vUv.y)`,
        );
        expect(auroraTunnelFragmentShader).toContain(
            `1.0 - smoothstep(${glslFloat(1 - auroraTunnelConfig.inkFadeLength)}, 1.0, vUv.y)`,
        );
    });

    it('sways each streak in a wave that travels with it, in whole cycles so the drift wrap stays seamless', () => {
        expect(Number.isInteger(auroraTunnelConfig.waveCycles)).toBe(true);
        expect(auroraTunnelFragmentShader).toContain('float travel = repeats * vUv.y + speed * uDrift + hPhase;');
        expect(auroraTunnelFragmentShader).toContain(`${auroraTunnelConfig.waveCycles}.0 * travel + hWave) + sway)`);
    });

    it('adds both neighboring lanes, so a swaying streak or its veil is never cut at a lane edge', () => {
        expect(auroraTunnelFragmentShader).toContain('for (int k = -1; k <= 1; k++)');
        expect(auroraTunnelFragmentShader).toContain('float lane = mod(baseLane + float(k), lanes);');
        // The farthest a core or veil can sit from its lane center, plus two half widths, stays under 1.5 lanes.
        const reach =
            auroraTunnelConfig.laneJitter +
            auroraTunnelConfig.waveAmplitude +
            2 * Math.max(auroraTunnelConfig.widthNear, auroraTunnelConfig.veilWidth);
        expect(reach).toBeLessThan(1.6);
        // The veil trails past the streak but still ends inside one repeat, so fract never wraps it onto the next head.
        expect(auroraTunnelConfig.lengthLoud * auroraTunnelConfig.veilLength).toBeLessThan(1);
    });

    it('declares its own warp uniform after the shared prelude and stretches, thins and brightens with it (C8)', () => {
        const body = auroraTunnelFragmentShader.slice(auroraFragmentPrelude.length);
        expect(auroraFragmentPrelude).not.toContain('uWarp');
        expect(body.startsWith('\nuniform float uWarp;\n')).toBe(true);
        expect(body).toContain(`${glslFloat(auroraTunnelConfig.warpLength)}, uWarp);`);
        expect(body).toContain(`mix(1.0, ${glslFloat(auroraTunnelConfig.warpThin)}, uWarp)`);
        expect(body).toContain(`(1.0 + ${glslFloat(auroraTunnelConfig.warpGain)} * uWarp)`);
        // The veil stays inside one repeat even at full warp.
        expect(body).toContain('float veilLen = min(len * ');
        expect(auroraTunnelConfig.warpLength).toBeLessThan(1);
        // A surge, not a flash: the brightness rise over the 2 s envelope stays well under half.
        expect(auroraTunnelConfig.warpGain).toBeLessThan(0.5);
    });

    it('projects with the standard three.js matrices', () => {
        expect(auroraTunnelVertexShader).toContain('vUv = uv;');
        expect(auroraTunnelVertexShader).toContain('projectionMatrix * modelViewMatrix');
    });
});

// A real GLSL front end over the shaders as three assembles them, so a type slip fails here and not only in the browser.
const glslang = await createGlslang();

function expand(body: string): string {
    return body.replace(/^[ \t]*#include <(\w+)>/gm, (_match, name: string) => {
        const chunk = (ShaderChunk as Record<string, string>)[name];
        if (chunk === undefined) throw new Error(`Unknown shader chunk ${name}`);
        return chunk;
    });
}

// three's WebGL 2 prefixes, reduced to what these shaders use.
function assembleFragment(body: string): string {
    return [
        '#version 300 es',
        'precision highp float;',
        'precision highp int;',
        'layout(location = 0) out highp vec4 pc_fragColor;',
        '#define gl_FragColor pc_fragColor',
        '#define varying in',
        'uniform mat4 viewMatrix;',
        'uniform vec3 cameraPosition;',
        'vec4 linearToOutputTexel(vec4 value) { return value; }',
        expand(body),
    ].join('\n');
}

function assembleVertex(body: string): string {
    return [
        '#version 300 es',
        'precision highp float;',
        'precision highp int;',
        '#define attribute in',
        '#define varying out',
        'uniform mat4 modelViewMatrix;',
        'uniform mat4 projectionMatrix;',
        'in vec3 position;',
        'in vec2 uv;',
        expand(body),
    ].join('\n');
}

async function errorsOf(source: string, stage: 'vertex' | 'fragment'): Promise<string[]> {
    const { diagnostics } = await glslang.check(source, { stage, link: true });
    return diagnostics.filter((entry) => entry.severity === 'error').map((entry) => entry.message);
}

describe('assembled tunnel shaders type-check', () => {
    it('accepts the vertex and the fragment shader', async () => {
        expect(await errorsOf(assembleVertex(auroraTunnelVertexShader), 'vertex')).toEqual([]);
        expect(await errorsOf(assembleFragment(auroraTunnelFragmentShader), 'fragment')).toEqual([]);
    });

    it('rejects a vec4 assigned to a vec3, so the check is real', async () => {
        const broken = auroraTunnelFragmentShader.replace('vec3 sum = vec3(0.0);', 'vec3 sum = vec4(0.0);');
        expect(broken).not.toBe(auroraTunnelFragmentShader);
        expect((await errorsOf(assembleFragment(broken), 'fragment')).length).toBeGreaterThan(0);
    });
});
