import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
    createdGpuObjectCount,
    labTestContext,
    labTestSignals,
    teardownLikeHost,
    undisposedGpuObjects,
} from '~/test/labThree';
import { LabScript } from '~/test/labReactions';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { applyMercuryShader, createMercuryUniforms, mercuryFoundryPrototype } from './mercuryFoundryPrototype';

// The shared fake PMREM hands out a bare texture; this one hands out a whole target, as three's does.
const pmremTargets = vi.hoisted(() => [] as { texture: unknown; dispose: ReturnType<typeof vi.fn> }[]);

vi.mock('three', async (importOriginal) => {
    const { trackedThree } = await import('~/test/labThree');
    class TargetPmrem {
        fromScene() {
            const target = { texture: { isTexture: true, dispose: vi.fn() }, dispose: vi.fn() };
            pmremTargets.push(target);
            return target;
        }
        dispose() {}
    }
    return { ...trackedThree(await importOriginal<typeof import('three')>()), PMREMGenerator: TargetPmrem };
});

describe('mercuryFoundryPrototype', () => {
    it('has the agreed id and label', () => {
        expect(mercuryFoundryPrototype.id).toBe('mercury-foundry');
        expect(mercuryFoundryPrototype.label).toBe('Mercury Foundry');
        expect(mercuryFoundryPrototype.needsFloatTargets).toBeUndefined();
    });

    it.each(['full', 'low'] as const)('runs a song and frees everything on the %s tier', async (tier) => {
        const scene = new THREE.Scene();
        const context = labTestContext(scene, { budget: { tier } });
        const instance = mercuryFoundryPrototype.create(context);

        expect(scene.background).toBeInstanceOf(THREE.Color);
        expect(scene.environment).not.toBeNull();

        const states = [
            {},
            { barPhase: 0.4, beatPhase: 0.2, time: 1 },
            { snareStrength: 1, snareAge: 0.02, time: 3 },
            { lead: 1, leadHue: 0.6, time: 5 },
            { sectionCount: 1, sectionAge: 0.2, time: 6 },
            { sectionCount: 1, sectionAge: SIGNAL_NEVER, time: 7 },
            { flash: 1, time: 8 },
        ];
        const background = new THREE.Color();
        for (const state of states) {
            instance.update(labTestSignals(state), 1 / 60);
            if (state.sectionCount === 1 && state.sectionAge === 0.2) background.copy(scene.background as THREE.Color);
        }
        expect(scene.environmentIntensity).toBeGreaterThan(1);
        expect((scene.background as THREE.Color).getHex()).not.toBe(background.getHex());

        instance.resize(400, 200, 2);
        expect(instance.camera.aspect).toBe(2);

        await teardownLikeHost(instance, scene);
        expect(undisposedGpuObjects()).toEqual([]);
        expect(createdGpuObjectCount()).toBeGreaterThan(0);
    });

    it('lights the scene with the PMREM target and frees the target itself on dispose', () => {
        const scene = new THREE.Scene();
        const instance = mercuryFoundryPrototype.create(labTestContext(scene));
        const target = pmremTargets.at(-1)!;
        expect(scene.environment).toBe(target.texture);
        expect(target.dispose).not.toHaveBeenCalled();

        instance.dispose();

        expect(target.dispose).toHaveBeenCalledTimes(1);
        expect(scene.environment).toBeNull();
    });

    it('punches the blob on a kick', () => {
        const scene = new THREE.Scene();
        const instance = mercuryFoundryPrototype.create(labTestContext(scene));
        const blob = scene.children[0];
        const script = new LabScript(true);
        script.kick();
        instance.update(labTestSignals(), 1 / 60, script.frame);
        expect(blob.scale.x).toBeGreaterThan(1);
        instance.update(labTestSignals(), 1 / 60);
        expect(blob.scale.x).toBe(1);
        instance.dispose();
    });

    it('splices its shader code in through onBeforeCompile', () => {
        const scene = new THREE.Scene();
        const instance = mercuryFoundryPrototype.create(labTestContext(scene));
        const mesh = scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
        const shader = {
            uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.physical.uniforms),
            vertexShader: THREE.ShaderLib.physical.vertexShader,
            fragmentShader: THREE.ShaderLib.physical.fragmentShader,
        };
        mesh.material.onBeforeCompile(
            shader as unknown as THREE.WebGLProgramParametersWithUniforms,
            undefined as never,
        );
        expect(shader.vertexShader).toContain('mercurySpin');
        expect(shader.vertexShader).not.toContain('#include <begin_vertex>');
        expect(shader.fragmentShader).toContain('uSeam');
        expect(shader.fragmentShader).toContain('mercuryHash(floor');
        expect(shader.uniforms).toHaveProperty('uSpike');

        // What the reactions move must reach the program, not only the mapped values.
        const script = new LabScript(true);
        for (const input of ['swell', 'kick', 'high'] as const) script.drive(input);
        script.reactions.corePulse = 1;
        script.frame.glint = 1;
        instance.update(labTestSignals({ time: 1 }), 1 / 60, script.frame);
        for (const name of ['uSwell', 'uSpike', 'uRippleAmp', 'uBelt', 'uShiver', 'uSparkle', 'uTime']) {
            expect(shader.uniforms[name].value, name).toBeGreaterThan(0);
        }
        instance.dispose();
    });
});

describe('applyMercuryShader', () => {
    it('keeps the longitude seams defined at the poles, where atan has two zero arguments', () => {
        const uniforms = createMercuryUniforms(10);
        const shader = { uniforms: {}, vertexShader: '', fragmentShader: '#include <emissivemap_fragment>' };
        applyMercuryShader(shader, uniforms);
        expect(shader.fragmentShader).toContain('atan(d.z, d.x + 1e-5)');
    });

    it('shares the uniform objects so later writes reach the program', () => {
        const uniforms = createMercuryUniforms(10);
        const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: '', fragmentShader: '' };
        applyMercuryShader(shader, uniforms);
        expect(shader.uniforms.uSwell).toBe(uniforms.uSwell);
    });
});
