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
import { pinWallPrototype } from './pinWallPrototype';

vi.mock('three', async (importOriginal) => {
    const { trackedThree } = await import('~/test/labThree');
    return trackedThree(await importOriginal<typeof import('three')>());
});

describe('pinWallPrototype', () => {
    it('has the lab id and label', () => {
        expect(pinWallPrototype.id).toBe('pin-wall');
        expect(pinWallPrototype.label).toBe('Pin Wall');
        expect(pinWallPrototype.needsFloatTargets).toBeUndefined();
    });

    for (const tier of ['full', 'low'] as const) {
        it(`runs frames and frees everything on the ${tier} tier`, async () => {
            const scene = new THREE.Scene();
            const context = labTestContext(scene, { budget: { tier } });
            const instance = pinWallPrototype.create(context);
            const pins = scene.children.find((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh)!;
            expect(pins.count).toBe(tier === 'full' ? 6144 : 2560);

            const states = [
                {},
                { bass: 1, sub: 0.8, beatPosition: 3, barPhase: 0.4, brightness: 0.5 },
                { kickStrength: 1, kickAge: 0.1 },
                { snareStrength: 1, snareAge: 0.1 },
                { hats: 1, time: 2 },
                { lead: 1, leadHue: 0.6 },
                { sectionCount: 1, sectionAge: 0.1, tempo: 128 },
                { sectionCount: 1, sectionAge: 1.2, tempo: 128 },
                { flash: 1 },
            ];
            for (const state of states) instance.update(labTestSignals(state), 1 / 30);
            instance.update(labTestSignals({ kickAge: SIGNAL_NEVER }), 0);

            const z = pins.instanceMatrix.array as Float32Array;
            let tallest = 0;
            for (let i = 0; i < pins.count; i++) tallest = Math.max(tallest, z[i * 16 + 14]);
            expect(tallest).toBeGreaterThan(0);
            expect(pins.instanceMatrix.version).toBeGreaterThan(0);
            expect(pins.instanceColor!.version).toBeGreaterThan(0);

            instance.resize(400, 300, 1);
            expect(instance.camera.aspect).toBeCloseTo(4 / 3);
            await teardownLikeHost(instance, scene);
            expect(createdGpuObjectCount()).toBeGreaterThan(0);
            expect(undisposedGpuObjects()).toEqual([]);
        });
    }

    it('raises the key light only on flash', () => {
        const scene = new THREE.Scene();
        const instance = pinWallPrototype.create(labTestContext(scene));
        const key = scene.children.find((c): c is THREE.DirectionalLight => c instanceof THREE.DirectionalLight)!;
        instance.update(labTestSignals({ bass: 1, kickStrength: 1, kickAge: 0 }), 1 / 60);
        const base = key.intensity;
        instance.update(labTestSignals({ flash: 1 }), 1 / 60);
        expect(key.intensity).toBeGreaterThan(base);
    });
});
