import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
    createLabTestRenderer,
    createdGpuObjectCount,
    labTestContext,
    labTestSignals,
    teardownLikeHost,
    undisposedGpuObjects,
} from '~/test/labThree';
import { cathedralPrototype } from './cathedralPrototype';

vi.mock('three', async (importOriginal) => {
    const { trackedThree } = await import('~/test/labThree');
    return trackedThree(await importOriginal<typeof import('three')>());
});

describe('cathedralPrototype', () => {
    it('has the agreed id and label', () => {
        expect(cathedralPrototype.id).toBe('cathedral');
        expect(cathedralPrototype.label).toBe('Subterranean Cathedral');
        expect(cathedralPrototype.needsFloatTargets).toBeUndefined();
    });

    it.each(['full', 'low'] as const)('runs frames, resizes and frees everything on the %s tier', async (tier) => {
        const scene = new THREE.Scene();
        const renderer = createLabTestRenderer();
        const context = { ...labTestContext(scene, { budget: { tier } }), renderer: renderer as never };
        const instance = cathedralPrototype.create(context);

        const states = [
            {},
            { sub: 1, bass: 0.9, beatPosition: 3.3, barPhase: 0.4 },
            { kickStrength: 1, flash: 1 },
            { snareStrength: 1 },
            { hats: 1 },
            { lead: 1, leadHue: 0.6 },
            { sectionCount: 1, sectionAge: 0.2 },
            { sectionCount: 2, sectionAge: 2 },
        ];
        for (const state of states) {
            instance.update(labTestSignals(state), 1 / 60);
            instance.render?.();
        }
        expect(renderer.render).toHaveBeenCalledTimes(states.length * 2);
        expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null);

        instance.camera.aspect = 2;
        instance.update(labTestSignals(), 1 / 60);
        instance.resize(1000, 500, 2);
        instance.resize(0, 0, 1);

        await teardownLikeHost(instance, scene);
        expect(createdGpuObjectCount()).toBeGreaterThan(0);
        expect(undisposedGpuObjects()).toEqual([]);
    });
});
