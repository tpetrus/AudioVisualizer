import { createGlslang } from 'glslang-wasm';
import { ShaderChunk } from 'three';
import { describe, expect, it } from 'vitest';
import { auroraFragmentFinish, auroraFragmentPrelude, auroraLayerSum } from './auroraShaders';
import { auroraTunnelConfig } from './auroraTunnelConfig';
import {
    auroraTunnelCellExpression,
    auroraTunnelFragmentShader,
    auroraTunnelVertexShader,
    auroraTunnelYExpression,
} from './auroraTunnelShaders';

describe('tunnel shader source', () => {
    it('is assembled from the shared prelude, layer sum and finish', () => {
        expect(auroraTunnelFragmentShader.startsWith(auroraFragmentPrelude)).toBe(true);
        expect(auroraTunnelFragmentShader).toContain(
            auroraLayerSum(auroraTunnelCellExpression, auroraTunnelYExpression),
        );
        expect(auroraTunnelFragmentShader).toContain(auroraFragmentFinish);
        expect(auroraTunnelFragmentShader).toContain(
            'c *= uMaxLuma * (1.0 - exp(-luma / uMaxLuma)) / max(luma, 1e-5);',
        );
    });

    it('does not depend on uParallax outside the shared declaration, nor on the screen', () => {
        expect(auroraTunnelCellExpression).not.toContain('uParallax');
        const body = auroraTunnelFragmentShader.slice(auroraFragmentPrelude.length);
        expect(body).not.toContain('uParallax');
        expect(body).not.toContain('ndc');
    });

    it('wraps the lattice around the cone by whole periods and the band phase by whole cycles', () => {
        expect(auroraTunnelCellExpression).toBe('vUv.x * period');
        expect(Number.isInteger(auroraTunnelConfig.streamCycles)).toBe(true);
        expect(auroraTunnelFragmentShader).toContain(
            `float bandPhase = fract(${auroraTunnelConfig.bands}.0 * vUv.y + ${auroraTunnelConfig.streamCycles}.0 * uDrift);`,
        );
    });

    it('masks with the camera-end and ink-end fades along v and the band top', () => {
        expect(auroraTunnelFragmentShader).toContain('smoothstep(0.0, 0.3, vUv.y)');
        expect(auroraTunnelFragmentShader).toContain('1.0 - smoothstep(0.65, 1.0, vUv.y)');
        expect(auroraTunnelFragmentShader).toContain('float mask = cameraFade * inkFade * bandFade;');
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
