import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultValues } from '~/components/ControlPanel/controls';
import { LabScript } from '~/test/labReactions';
import {
    createdGpuObjectCount,
    labTestContext,
    labTestSignals,
    teardownLikeHost,
    undisposedGpuObjects,
} from '~/test/labThree';
import { restingLabFrame } from '../core/labFrame';
import { liquidCatBudgetFor } from './liquidCatBudget';
import { liquidCatControls } from './liquidCatControls';
import { liquidCatPrototype } from './liquidCatPrototype';

vi.mock('three', async (importOriginal) => {
    const { trackedThree } = await import('~/test/labThree');
    return trackedThree(await importOriginal<typeof import('three')>());
});

function build(overrides: Parameters<typeof labTestContext>[1] = {}) {
    const scene = new THREE.Scene();
    const instance = liquidCatPrototype.create(labTestContext(scene, overrides));
    const { material } = scene.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    return { scene, instance, material };
}

describe('liquidCatPrototype', () => {
    it('has the agreed id, label and sliders', () => {
        expect(liquidCatPrototype.id).toBe('liquid-cat');
        expect(liquidCatPrototype.label).toBe('Liquid Cat');
        expect(defaultValues(liquidCatControls)).toEqual({ sag: 1, ripple: 1, gloss: 1 });
    });

    it.each(['full', 'low'] as const)('runs, resizes and frees everything on the %s tier', async (tier) => {
        const { scene, instance, material } = build({ budget: { tier } });
        const { tailPoints } = liquidCatBudgetFor({ tier });
        expect(material.defines.TAIL_POINTS).toBe(tailPoints);
        expect(material.uniforms.uTail.value).toHaveLength(tailPoints * 3);
        const script = new LabScript(true, liquidCatControls);
        script.drive('swell');
        script.drive('high');
        script.kick();
        for (let i = 0; i < 30; i++) {
            instance.update(labTestSignals({ time: i / 60, beatPosition: i / 30 }), 1 / 60, script.frame);
        }
        expect(material.uniforms.uRipple.value).toBe(1);
        instance.resize(400, 200, 2);
        expect(instance.camera.aspect).toBe(2);

        await teardownLikeHost(instance, scene);
        expect(createdGpuObjectCount()).toBeGreaterThan(0);
        expect(undisposedGpuObjects()).toEqual([]);
    });

    it('stands further back in a narrow window, so the whole cat fits', () => {
        const wide = build({ width: 1600, height: 900 }).instance;
        const narrow = build({ width: 400, height: 900 }).instance;
        expect(narrow.camera.position.z).toBeGreaterThan(wide.camera.position.z);
    });

    it('draws a moved slider on the next frame with the same material', () => {
        const { instance, material } = build();
        const frame = restingLabFrame(liquidCatControls);
        const signals = labTestSignals({ time: 1 });
        instance.update(signals, 1 / 60, frame);
        expect(material.uniforms.uGloss.value).toBe(1);
        instance.update(signals, 1 / 60, { ...frame, params: { ...frame.params, gloss: 1.7 } });
        expect(material.uniforms.uGloss.value).toBe(1.7);
    });

    it('gives the shader the live pose buffers', () => {
        const { instance, material } = build();
        const head = material.uniforms.uHead.value as Float32Array;
        const before = [...head];
        const rest = restingLabFrame(liquidCatControls);
        const cue = { ...rest.shape.cue, transitionCount: 1, nextFormationIndex: 1 };
        instance.update(labTestSignals(), 1 / 60, { ...rest, shape: { cue, transitionAge: 5 } });
        expect([...head]).not.toEqual(before);
    });
});
