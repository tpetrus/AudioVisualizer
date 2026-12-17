import { createGlslang } from 'glslang-wasm';
import { ShaderChunk } from 'three';
import { describe, expect, it } from 'vitest';
import { bassInkSceneConfig } from '../bass-ink/bassInkSceneConfig';
import { enhancedSprayVertexShader } from '../bass-ink/enhanced/bassInkEnhancedShaders';
import {
    sprayAlpha,
    sprayFragmentShader,
    sprayOffset,
    sprayOrbitDeclarations,
    sprayOrbitFunctions,
    sprayVertexShader,
} from './sprayShaders';

const config = bassInkSceneConfig.spray;

describe('sprayOffset', () => {
    it('is 0 at and before birth', () => {
        expect(sprayOffset(0)).toBe(0);
        expect(sprayOffset(-1)).toBe(0);
    });

    it('grows with age but never passes speed * dragSeconds', () => {
        const bound = config.speed * config.dragSeconds;
        let previous = 0;
        for (const age of [0.01, 0.1, 0.3, 0.9, 5, 1000]) {
            const offset = sprayOffset(age);
            expect(offset).toBeGreaterThan(previous);
            expect(offset).toBeLessThanOrEqual(bound);
            previous = offset;
        }
    });

    it('starts at the full speed', () => {
        expect(sprayOffset(1e-4) / 1e-4).toBeCloseTo(config.speed, 1);
    });
});

describe('sprayAlpha', () => {
    it('is 0 before birth and from lifeSeconds on', () => {
        expect(sprayAlpha(-0.01)).toBe(0);
        expect(sprayAlpha(0)).toBe(0);
        expect(sprayAlpha(config.lifeSeconds)).toBe(0);
        expect(sprayAlpha(config.lifeSeconds + 1)).toBe(0);
    });

    it('rises linearly to 1 over attackSeconds, then falls to 0', () => {
        expect(sprayAlpha(config.attackSeconds / 2)).toBeCloseTo(0.5, 6);
        expect(sprayAlpha(config.attackSeconds)).toBeCloseTo(1, 6);
        const mid = (config.attackSeconds + config.lifeSeconds) / 2;
        expect(sprayAlpha(mid)).toBeCloseTo(0.5, 6);
        expect(sprayAlpha(config.lifeSeconds - 1e-4)).toBeLessThan(0.01);
    });
});

describe('spray shader strings', () => {
    it('declare the attributes and uniforms the pool feeds', () => {
        for (const name of ['aDir', 'aBirth', 'aStrength', 'uTime', 'uPointScale']) {
            expect(sprayVertexShader).toContain(name);
        }
        for (const name of ['uColor', 'uAlphaScale']) {
            expect(sprayFragmentShader).toContain(name);
        }
    });
});

describe('the spray orbit (contract C7)', () => {
    it('is in both the standard and the enhanced vertex shader, applied in world space and faded near the camera', () => {
        for (const shader of [sprayVertexShader, enhancedSprayVertexShader]) {
            expect(shader).toContain(sprayOrbitDeclarations);
            expect(shader).toContain(sprayOrbitFunctions);
            expect(shader).toContain('vec4 world = modelMatrix * vec4(p, 1.0);');
            expect(shader).toContain('viewMatrix * vec4(sprayOrbitWorld(world.xyz, age), 1.0)');
            expect(shader).toContain('* sprayOrbitFade(-mv.z);');
        }
    });

    it('scales the orbit time by the level, so level 0 leaves every speck on its plain path', () => {
        expect(sprayOrbitFunctions).toContain('float t = max(age - uOrbitHandoff, 0.0) * uOrbit;');
        expect(sprayOrbitFunctions).toContain('mix(1.0, smoothstep(0.6, uOrbitNearFade, viewDepth), uOrbit)');
    });
});

// A real GLSL front end over the vertex shaders as three assembles them, so a type slip fails here and not only in the
// browser.
const glslang = await createGlslang();

function assembleVertex(body: string): string {
    const expanded = body.replace(/^[ \t]*#include <(\w+)>/gm, (_match, name: string) => {
        const chunk = (ShaderChunk as Record<string, string>)[name];
        if (chunk === undefined) throw new Error(`Unknown shader chunk ${name}`);
        return chunk;
    });
    return [
        '#version 300 es',
        'precision highp float;',
        'precision highp int;',
        '#define attribute in',
        '#define varying out',
        'uniform mat4 modelMatrix;',
        'uniform mat4 viewMatrix;',
        'uniform mat4 modelViewMatrix;',
        'uniform mat4 projectionMatrix;',
        'in vec3 position;',
        expanded,
    ].join('\n');
}

async function errorsOf(source: string): Promise<string[]> {
    const { diagnostics } = await glslang.check(source, { stage: 'vertex', link: true });
    return diagnostics.filter((entry) => entry.severity === 'error').map((entry) => entry.message);
}

describe('assembled spray vertex shaders type-check', () => {
    it('accepts the standard and the enhanced vertex shader', async () => {
        expect(await errorsOf(assembleVertex(sprayVertexShader))).toEqual([]);
        expect(await errorsOf(assembleVertex(enhancedSprayVertexShader))).toEqual([]);
    });

    it('rejects a vec4 assigned to a vec3, so the check is real', async () => {
        const broken = sprayVertexShader.replace('vec3 rel = world - uOrbitCenter;', 'vec3 rel = vec4(world, 1.0);');
        expect(broken).not.toBe(sprayVertexShader);
        expect((await errorsOf(assembleVertex(broken))).length).toBeGreaterThan(0);
    });
});
