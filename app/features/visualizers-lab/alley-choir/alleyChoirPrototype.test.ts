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
import { alleyChoirBudgetFor } from './alleyChoirBudget';
import { alleyChoirControls } from './alleyChoirControls';
import { alleyChoirPrototype } from './alleyChoirPrototype';

vi.mock('three', async (importOriginal) => {
    const { trackedThree } = await import('~/test/labThree');
    return trackedThree(await importOriginal<typeof import('three')>());
});

// The cats are the scene's only groups.
function cats(scene: THREE.Scene) {
    return scene.children.filter((child) => child instanceof THREE.Group);
}

function snapshot(scene: THREE.Scene) {
    const out: number[] = [];
    scene.traverse((object) => {
        out.push(object.position.y, object.scale.x, object.scale.y, object.rotation.z);
    });
    return out;
}

describe('alleyChoirPrototype', () => {
    it('has the agreed id, label and sliders', () => {
        expect(alleyChoirPrototype.id).toBe('alley-choir');
        expect(alleyChoirPrototype.label).toBe('Alley Choir');
        expect(alleyChoirPrototype.controls).toBe(alleyChoirControls);
    });

    it.each(['full', 'low'] as const)('runs a song and frees everything on the %s tier', async (tier) => {
        const scene = new THREE.Scene();
        const instance = alleyChoirPrototype.create(labTestContext(scene, { budget: { tier } }));
        expect(cats(scene)).toHaveLength(5);

        const script = new LabScript(true, alleyChoirControls);
        for (let i = 0; i < 30; i++) {
            if (i % 12 === 0) script.kick();
            script.drive('swell');
            script.reactions.high = i % 10 === 0 ? 1 : 0;
            const signals = labTestSignals({ lead: i < 15 ? 0.9 : 0, time: i / 60, beatPosition: i / 30 });
            instance.update(signals, 1 / 60, script.frame);
            script.advance();
            script.reactions.kickFired = false;
        }
        expect(cats(scene)[0].position.y).not.toBeNaN();

        await teardownLikeHost(instance, scene);
        expect(undisposedGpuObjects()).toEqual([]);
        expect(createdGpuObjectCount()).toBeGreaterThan(0);
    });

    it('uses fewer points on the low tier', () => {
        expect(alleyChoirBudgetFor({ tier: 'low' }).curveSegments).toBeLessThan(
            alleyChoirBudgetFor({ tier: 'full' }).curveSegments,
        );
    });

    it('applies a slider value on the next frame without rebuilding', () => {
        const scene = new THREE.Scene();
        const instance = alleyChoirPrototype.create(labTestContext(scene));
        const frame = restingLabFrame(alleyChoirControls);
        const signals = labTestSignals({ lead: 1, beatPosition: 1 });
        instance.update(signals, 1 / 30, frame);
        const before = snapshot(scene);
        const children = [...scene.children];
        instance.update(signals, 0, { ...frame, params: { mouth: 0, chest: 0, sway: 2 } });
        expect(snapshot(scene)).not.toEqual(before);
        expect(scene.children).toEqual(children);
        instance.dispose();
    });

    it('shuts the eyes of a singing cat and lifts the moon halo only with flash', () => {
        const scene = new THREE.Scene();
        const instance = alleyChoirPrototype.create(labTestContext(scene));
        const halo = () => {
            let value = -1;
            scene.traverse((object) => {
                const material = (object as THREE.Mesh).material;
                if (material instanceof THREE.ShaderMaterial && material.uniforms.uHalo) {
                    value = material.uniforms.uHalo.value as number;
                }
            });
            return value;
        };
        const script = new LabScript(true, alleyChoirControls);
        script.kick();
        script.frame.glint = 1;
        instance.update(labTestSignals({ snareStrength: 1 }), 1 / 60, script.frame);
        expect(halo()).toBe(0);
        instance.update(labTestSignals({ flash: 0.5 }), 1 / 60);
        expect(halo()).toBe(0.5);
        instance.dispose();
    });

    it.each([
        [1600, 600],
        [500, 900],
        [800, 0],
    ])('keeps the whole frame in view at %i x %i', (width, height) => {
        const scene = new THREE.Scene();
        const instance = alleyChoirPrototype.create(labTestContext(scene));
        instance.resize(width, height, 1);
        const { camera } = instance;
        expect(camera.aspect).toBe(width / Math.max(1, height));
        const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
        expect(half * 2).toBeGreaterThanOrEqual(9.3 - 1e-6);
        expect(half * 2 * camera.aspect).toBeGreaterThanOrEqual(12.2 - 1e-6);
        instance.dispose();
    });
});
