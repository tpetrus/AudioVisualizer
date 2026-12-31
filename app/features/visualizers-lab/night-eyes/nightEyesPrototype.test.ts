import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import {
    createdGpuObjectCount,
    labTestContext,
    labTestSignals,
    teardownLikeHost,
    undisposedGpuObjects,
} from '~/test/labThree';
import { LabScript } from '~/test/labReactions';
import { restingLabFrame } from '../core/labFrame';
import { nightEyesControls } from './nightEyesControls';
import { nightEyesCrowdLight } from './nightEyesEyes';
import { nightEyesPrototype } from './nightEyesPrototype';

vi.mock('three', async (importOriginal) => {
    const { trackedThree } = await import('~/test/labThree');
    return trackedThree(await importOriginal<typeof import('three')>());
});

function crowdOf(scene: THREE.Scene) {
    const mesh = scene.children.find((child) => child.renderOrder === 1) as THREE.Mesh;
    return mesh.geometry as THREE.InstancedBufferGeometry;
}

const attribute = (geometry: THREE.BufferGeometry, name: string) =>
    (geometry.getAttribute(name) as THREE.InstancedBufferAttribute).array as Float32Array;

describe('nightEyesPrototype', () => {
    it('has the agreed id, label and sliders', () => {
        expect(nightEyesPrototype.id).toBe('night-eyes');
        expect(nightEyesPrototype.label).toBe('Night Eyes');
        expect(nightEyesPrototype.controls).toBe(nightEyesControls);
    });

    it.each([
        ['full', 48],
        ['low', 24],
    ] as const)('runs and frees everything on the %s tier', async (tier, cap) => {
        const scene = new THREE.Scene();
        const instance = nightEyesPrototype.create(labTestContext(scene, { budget: { tier } }));
        const geometry = crowdOf(scene);
        const resting = restingLabFrame(nightEyesControls);

        instance.update(labTestSignals(), 1 / 60);
        expect(geometry.instanceCount).toBe(Math.min(28, cap));

        const frame = { ...resting, params: { ...resting.params, cats: 48 } };
        instance.update(labTestSignals({ time: 1, flash: 1 }), 1 / 60, frame);
        expect(geometry.instanceCount).toBe(cap);

        for (const [width, height] of [
            [2100, 900],
            [500, 900],
            [800, 0],
        ]) {
            instance.resize(width, height, 2);
            instance.update(labTestSignals({ time: 2 }), 1 / 60, frame);
            expect(instance.camera.position.z).toBeGreaterThan(5);
            expect(attribute(geometry, 'aPlace').every(Number.isFinite)).toBe(true);
        }

        await teardownLikeHost(instance, scene);
        expect(createdGpuObjectCount()).toBeGreaterThan(0);
        expect(undisposedGpuObjects()).toEqual([]);
    });

    it('hands the glint and the core pulse to the shaders', () => {
        const scene = new THREE.Scene();
        const instance = nightEyesPrototype.create(labTestContext(scene));
        const { uniforms } = (scene.children[0] as THREE.Mesh).material as THREE.ShaderMaterial;
        const { signals, reactions, frame } = new LabScript(true, nightEyesControls);
        reactions.corePulse = reactions.phaseScale = 1;
        frame.glint = 0.6;
        instance.update(signals, 1 / 60, frame);
        expect(uniforms.uGlint.value).toBeCloseTo(0.6);
        expect(uniforms.uCore.value).toBe(1);
        instance.dispose();
    });

    it('draws from the arrays it computes, sorted back to front, with a steady light', () => {
        const scene = new THREE.Scene();
        const instance = nightEyesPrototype.create(labTestContext(scene));
        const geometry = crowdOf(scene);
        const frame = { ...restingLabFrame(), params: { cats: 48, reach: 1, blink: 0 } };
        expect(frame.shape.transitionAge).toBe(SIGNAL_NEVER);

        const { reactions } = new LabScript(true);
        const light = (swell: number) => {
            reactions.swell = swell;
            for (let i = 0; i < 90; i++) instance.update(labTestSignals(), 1 / 60, { ...frame, reactions });
            const eye = attribute(geometry, 'aEye');
            return nightEyesCrowdLight(attribute(geometry, 'aPlace'), eye, 48, instance.camera.position.z);
        };
        const dim = light(0);
        const slit = attribute(geometry, 'aEye')[1];
        expect(light(1) / dim).toBeGreaterThan(0.98);
        expect(light(1) / dim).toBeLessThan(1.02);
        expect(attribute(geometry, 'aEye')[1]).toBeGreaterThan(slit);

        const place = attribute(geometry, 'aPlace');
        for (let slot = 1; slot < 48; slot++) {
            expect(place[slot * 4 + 2]).toBeGreaterThanOrEqual(place[slot * 4 - 2]);
        }
        instance.dispose();
    });
});
