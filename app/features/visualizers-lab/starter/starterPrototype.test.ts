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
import { LAB_PROTOTYPES } from '../core/prototypes';
import { starterControls } from './starterControls';
import { starterPrototype } from './starterPrototype';

vi.mock('three', async (importOriginal) => {
    const { trackedThree } = await import('~/test/labThree');
    return trackedThree(await importOriginal<typeof import('three')>());
});

function build() {
    const scene = new THREE.Scene();
    const instance = starterPrototype.create(labTestContext(scene));
    const beads = scene.children.find((child) => child instanceof THREE.InstancedMesh)!;
    const heights = () => Array.from({ length: beads.count }, (_, i) => beads.instanceMatrix.array[i * 16 + 13]);
    return { scene, instance, heights };
}

describe('starterPrototype', () => {
    it('is only for copying: the lab does not list it', () => {
        expect(LAB_PROTOTYPES.map(({ id }) => id)).not.toContain(starterPrototype.id);
    });

    it('runs, follows a resize and frees everything', async () => {
        const { scene, instance } = build();
        instance.update(labTestSignals(), 1 / 60);
        const dark = (scene.background as THREE.Color).b;
        instance.update(labTestSignals({ flash: 1 }), 1 / 60, new LabScript(true, starterControls).frame);
        expect((scene.background as THREE.Color).b).toBeGreaterThan(dark);

        instance.resize(400, 200, 1);
        expect(instance.camera.aspect).toBe(2);

        await teardownLikeHost(instance, scene);
        expect(createdGpuObjectCount()).toBeGreaterThan(0);
        expect(undisposedGpuObjects()).toEqual([]);
    });

    it('lifts the beads with the spectrum, and holds them under reduced motion', () => {
        const { instance, heights } = build();
        const { signals, reactions, frame } = new LabScript(false, starterControls);
        reactions.spectrum.fill(1);
        instance.update(signals, 1 / 60, frame);
        expect(Math.min(...heights())).toBeGreaterThan(0.5);
        frame.reducedMotion = true;
        instance.update(signals, 1 / 60, frame);
        expect(Math.max(...heights())).toBe(0);
    });
});
