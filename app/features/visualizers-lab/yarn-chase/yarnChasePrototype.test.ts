import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { LabScript } from '~/test/labReactions';
import {
    createdGpuObjectCount,
    labTestContext,
    labTestSignals,
    teardownLikeHost,
    undisposedGpuObjects,
} from '~/test/labThree';
import { restingLabFrame } from '../core/labFrame';
import { YARN_CHASE_CONTROLS } from './yarnChaseControls';
import { yarnChasePrototype } from './yarnChasePrototype';

vi.mock('three', async (importOriginal) => {
    const { trackedThree } = await import('~/test/labThree');
    return trackedThree(await importOriginal<typeof import('three')>());
});

function build(tier: 'full' | 'low' = 'full') {
    const scene = new THREE.Scene();
    const instance = yarnChasePrototype.create(labTestContext(scene, { budget: { tier } }));
    const meshes = scene.children as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
    // Every material shares the frame's uniforms, so the first one shows what was written.
    const uniform = (name: string) => meshes[0].material.uniforms[name].value as number;
    return { scene, instance, meshes, uniform };
}

describe('yarnChasePrototype', () => {
    it('has the agreed id, label and sliders', () => {
        expect(yarnChasePrototype.id).toBe('yarn-chase');
        expect(yarnChasePrototype.label).toBe('Yarn Chase');
        expect(yarnChasePrototype.controls).toBe(YARN_CHASE_CONTROLS);
    });

    it.each([
        ['full', 6],
        ['low', 5],
    ] as const)('runs a song and frees everything on the %s tier', async (tier, layers) => {
        const { scene, instance, meshes } = build(tier);
        expect(meshes).toHaveLength(layers);
        expect(meshes.map((mesh) => mesh.renderOrder)).toEqual(meshes.map((_, index) => index));
        const frame = restingLabFrame(YARN_CHASE_CONTROLS);
        for (let i = 0; i < 30; i++) {
            instance.update(labTestSignals({ time: i / 60, beatPosition: i / 30 }), 1 / 60, frame);
        }
        expect(createdGpuObjectCount()).toBeGreaterThan(0);
        await teardownLikeHost(instance, scene);
        expect(undisposedGpuObjects()).toEqual([]);
    });

    it('runs without a frame', () => {
        const { instance, uniform } = build();
        instance.update(labTestSignals({ flash: 0.5 }), 1 / 60);
        expect(uniform('uWave')).toBeCloseTo(0.07);
        expect(uniform('uGlow')).toBe(0.5);
    });

    it('applies a slider value on the next frame', () => {
        const { instance, uniform } = build();
        const signals = labTestSignals();
        const script = new LabScript(true, YARN_CHASE_CONTROLS);
        script.drive('swell');
        const { frame } = script;
        for (let i = 0; i < 30; i++) instance.update(signals, 1 / 60, frame);
        const before = uniform('uWave');
        instance.update(signals, 1 / 60, { ...frame, params: { ...frame.params, wave: 2 } });
        expect(uniform('uWave')).toBeGreaterThan(before + 0.2);
    });

    it('backs off for a narrow window and keeps the camera aspect', () => {
        const { instance } = build();
        instance.resize(1600, 900, 1);
        const wide = instance.camera.position.z;
        expect(instance.camera.aspect).toBeCloseTo(16 / 9);
        instance.resize(400, 900, 1);
        expect(instance.camera.position.z).toBeGreaterThan(wide);
        instance.resize(400, 0, 1);
        expect(Number.isFinite(instance.camera.position.z)).toBe(true);
    });
});
