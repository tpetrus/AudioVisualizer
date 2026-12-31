import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
    createdGpuObjectCount,
    createLabTestRenderer,
    labTestContext,
    labTestSignals,
    teardownLikeHost,
    undisposedGpuObjects,
} from '~/test/labThree';
import { LabScript } from '~/test/labReactions';
import { tidepoolLoomPrototype } from './tidepoolLoomPrototype';

vi.mock('three', async (importOriginal) => {
    const { trackedThree } = await import('~/test/labThree');
    return trackedThree(await importOriginal<typeof import('three')>());
});

function runFrames(instance: ReturnType<typeof tidepoolLoomPrototype.create>) {
    const dt = 1 / 60;
    const script = new LabScript(true);
    const { reactions, frame } = script;
    const states = [
        {},
        { beatPhase: 0.3, barPhase: 0.6, beatPosition: 3, time: 1 },
        { time: 1.1 },
        { snareStrength: 0.9, snareAge: 0.01, time: 1.2 },
        { snareStrength: 0.8, snareAge: 0.02, time: 1.3 },
        { lead: 1, leadHue: 0.4, time: 1.4 },
        { time: 1.5 },
        { flash: 1, time: 3 },
    ];
    for (const [i, state] of states.entries()) {
        // The reactions arrive one after another beside the hub's own events.
        if (i === 1) script.drive('swell');
        if (i === 2) script.drive('kick');
        if (i === 4) script.drive('high');
        if (i === 6) script.drive('cue');
        frame.glint = reactions.high;
        instance.update(labTestSignals(state), dt, frame);
        instance.render?.();
    }
}

describe('tidepoolLoomPrototype', () => {
    it('has its id, label and needs float targets', () => {
        expect(tidepoolLoomPrototype.id).toBe('tidepool-loom');
        expect(tidepoolLoomPrototype.label).toBe('Tidepool Loom');
        expect(tidepoolLoomPrototype.needsFloatTargets).toBe(true);
    });

    for (const tier of ['full', 'low'] as const) {
        it(`creates, runs frames, resizes and frees everything on the ${tier} tier`, async () => {
            const scene = new THREE.Scene();
            const context = labTestContext(scene, { budget: { tier } });
            const renderer = context.renderer as unknown as ReturnType<typeof createLabTestRenderer>;
            const instance = tidepoolLoomPrototype.create(context);
            expect(instance.camera).toBeInstanceOf(THREE.PerspectiveCamera);

            runFrames(instance);
            instance.resize(400, 800, 2);
            instance.render?.();

            expect(renderer.render).toHaveBeenCalled();
            // The last pass of a frame draws to the screen, and the target the host had is restored.
            expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null);
            expect(scene.children).toHaveLength(0);
            const solver = tier === 'full' ? 20 : 8;
            const passesFor = (frames: number) => frames * (solver + 6);
            expect(renderer.render.mock.calls.length).toBeGreaterThan(passesFor(8));

            await teardownLikeHost(instance, scene);
            expect(createdGpuObjectCount()).toBeGreaterThan(0);
            expect(undisposedGpuObjects()).toEqual([]);
        });
    }

    it('restores a render target the host had set', () => {
        const scene = new THREE.Scene();
        const context = labTestContext(scene);
        const renderer = context.renderer as unknown as ReturnType<typeof createLabTestRenderer>;
        const hostTarget = new THREE.WebGLRenderTarget(4, 4);
        renderer.setRenderTarget(hostTarget);
        const instance = tidepoolLoomPrototype.create(context);
        instance.update(labTestSignals({}), 1 / 60);
        instance.render?.();
        expect(renderer.getRenderTarget()).toBe(hostTarget);
        instance.dispose();
    });

    it('uses float targets when the device filters them linearly', async () => {
        const scene = new THREE.Scene();
        const renderer = createLabTestRenderer({
            extensions: ['EXT_color_buffer_float', 'OES_texture_float_linear'],
        });
        const context = { ...labTestContext(scene), renderer: renderer as never };
        const instance = tidepoolLoomPrototype.create(context);
        expect(renderer.getContext().getExtension).toHaveBeenCalledWith('OES_texture_float_linear');
        instance.render?.();
        await teardownLikeHost(instance, scene);
        expect(undisposedGpuObjects()).toEqual([]);
    });
});
