import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { disposeScene } from '~/lib/three/disposeScene';
import {
    createdGpuObjectCount,
    createLabTestRenderer,
    labTestContext,
    labTestSignals,
    teardownLikeHost,
    undisposedGpuObjects,
} from './labThree';

vi.mock('three', async (importOriginal) => {
    const { trackedThree } = await import('~/test/labThree');
    return trackedThree(await importOriginal<typeof import('three')>());
});

describe('the lab dispose ledger', () => {
    it('lists what was created and not disposed, by class', () => {
        const geometry = new THREE.BoxGeometry();
        const material = new THREE.MeshStandardMaterial();
        const target = new THREE.WebGLRenderTarget(4, 4);
        geometry.dispose();

        expect(createdGpuObjectCount()).toBe(3);
        expect(undisposedGpuObjects().sort()).toEqual(['MeshStandardMaterial', 'WebGLRenderTarget']);
        material.dispose();
        target.dispose();
        expect(undisposedGpuObjects()).toEqual([]);
    });

    it('keeps instanceof working for objects three made itself, so disposeScene still frees textures', () => {
        const target = new THREE.WebGLRenderTarget(4, 4);
        expect(target.texture instanceof THREE.Texture).toBe(true);
        const canvasTexture = new THREE.CanvasTexture({} as HTMLCanvasElement);
        expect(canvasTexture instanceof THREE.Texture).toBe(true);
        canvasTexture.dispose();

        const scene = new THREE.Scene();
        const map = new THREE.DataTexture(new Uint8Array(4), 1, 1);
        scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map })));
        disposeScene(scene);
        target.dispose();
        expect(undisposedGpuObjects()).toEqual([]);
    });

    // vi.mock does not reach into node_modules, so an addon's own objects are invisible to the ledger: a prototype
    // must still dispose them (RoomEnvironment.dispose, for example), but only a review catches a miss there.
    it('does not see what three addons create', () => {
        const room = new RoomEnvironment();
        expect(createdGpuObjectCount()).toBe(0);
        room.dispose();
    });

    it('tears an instance down the way the lab host does', async () => {
        const context = labTestContext(new THREE.Scene(), { budget: { tier: 'low' } });
        expect(context.budget).toEqual({ tier: 'low', halfFloat: true, float: true });
        const own = new THREE.WebGLRenderTarget(2, 2);
        context.scene.add(new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshBasicMaterial()));
        const instance = {
            camera: new THREE.PerspectiveCamera(),
            update: vi.fn(),
            resize: vi.fn(),
            dispose: () => own.dispose(),
        };
        instance.update(labTestSignals({ kickStrength: 1 }), 1 / 60);

        await teardownLikeHost(instance, context.scene);

        expect(undisposedGpuObjects()).toEqual([]);
    });

    it('offers a renderer stand-in whose context reports the given extensions', () => {
        const renderer = createLabTestRenderer({ extensions: [] });
        expect(renderer.getContext().getExtension('EXT_color_buffer_float')).toBeNull();
        renderer.setRenderTarget('target');
        expect(renderer.getRenderTarget()).toBe('target');
    });
});
