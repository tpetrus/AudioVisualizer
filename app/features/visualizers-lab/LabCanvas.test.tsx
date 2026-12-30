// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { createRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioHubContext } from '~/features/audio/hub/useAudioHub';
import { AudioHubLayersContext } from '~/features/audio/hub/layers/useAudioHubLayers';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { installFakeResizeObserver, type InstalledResizeObservers } from '~/test/fakeResizeObserver';
import { FakeRenderer } from '~/test/fakeThree';
import { LabCanvas } from './LabCanvas';
import { type LabInstance, type LabPrototype } from './core/labTypes';
import { SIGNAL_MAX_DT, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';

vi.mock('three', async (importOriginal) => {
    const { threeFakes } = await import('~/test/fakeThree');
    return { ...(await importOriginal<typeof import('three')>()), ...threeFakes };
});

function fakeInstance(withRender = false): LabInstance {
    return {
        camera: new THREE.PerspectiveCamera(),
        update: vi.fn(),
        render: withRender ? vi.fn() : undefined,
        resize: vi.fn(),
        dispose: vi.fn(),
    };
}

function fakePrototype(instance: LabInstance, needsFloatTargets?: boolean): LabPrototype {
    return { id: 'fake', label: 'Fake', needsFloatTargets, create: vi.fn(() => instance) };
}

describe('LabCanvas', () => {
    let layers: FakeAudioHubLayers;
    let resizes: InstalledResizeObservers;

    beforeEach(() => {
        layers = new FakeAudioHubLayers(new FakeAudioHub());
        resizes = installFakeResizeObserver();
    });

    function wrapper({ children }: { children: ReactNode }) {
        return (
            <AudioHubContext.Provider value={layers.hub}>
                <AudioHubLayersContext.Provider value={layers}>{children}</AudioHubLayersContext.Provider>
            </AudioHubContext.Provider>
        );
    }

    it('creates the prototype once with the scene, the renderer and the budget, and reports the budget', () => {
        const instance = fakeInstance();
        const prototype = fakePrototype(instance);
        const onBudget = vi.fn();

        const { container } = render(<LabCanvas prototype={prototype} onBudget={onBudget} />, { wrapper });

        expect(container.querySelectorAll('canvas')).toHaveLength(1);
        expect(prototype.create).toHaveBeenCalledTimes(1);
        const [context] = vi.mocked(prototype.create).mock.calls[0];
        expect(context.renderer).toBe(FakeRenderer.last);
        expect(context.scene).toBeInstanceOf(THREE.Scene);
        expect(context.pixelRatio).toBeGreaterThan(0);
        // The fake renderer has no WebGL context, so it reports no float targets.
        expect(onBudget).toHaveBeenCalledWith({ tier: 'full', halfFloat: false, float: false });
    });

    it('updates the layers and the signals once per frame and passes the delta in seconds, clamped', () => {
        const instance = fakeInstance();
        const signalsRef = createRef<HubSignals | null>() as { current: HubSignals | null };
        render(<LabCanvas prototype={fakePrototype(instance)} signalsRef={signalsRef} />, { wrapper });
        layers.set({ bassline: 0.6 });

        FakeRenderer.last.renderFrame(0);
        FakeRenderer.last.renderFrame(16);
        FakeRenderer.last.renderFrame(2000);

        expect(layers.update).toHaveBeenCalledTimes(3);
        const deltas = vi.mocked(instance.update).mock.calls.map(([, dt]) => dt);
        expect(deltas[0]).toBe(0);
        expect(deltas[1]).toBeCloseTo(0.016);
        expect(deltas[2]).toBe(SIGNAL_MAX_DT);
        const signals = vi.mocked(instance.update).mock.calls[0][0];
        expect(signals).toBe(signalsRef.current);
        expect(signals.bassline).toBe(0.6);
        // Without its own render, the host draws the scene with the instance's camera.
        expect(FakeRenderer.last.render).toHaveBeenCalledWith(expect.any(THREE.Scene), instance.camera);
    });

    it('lets an instance draw its own frames', () => {
        const instance = fakeInstance(true);
        render(<LabCanvas prototype={fakePrototype(instance)} />, { wrapper });

        FakeRenderer.last.renderFrame(0);

        expect(instance.render).toHaveBeenCalledTimes(1);
        expect(FakeRenderer.last.render).not.toHaveBeenCalled();
    });

    it('passes canvas resizes on with the pixel ratio', () => {
        const instance = fakeInstance();
        render(<LabCanvas prototype={fakePrototype(instance)} />, { wrapper });

        resizes.resize(640, 360);

        expect(instance.resize).toHaveBeenCalledWith(640, 360, expect.any(Number));
    });

    it('does not create a prototype that needs float targets the GPU lacks, and still renders', () => {
        const instance = fakeInstance();
        const prototype = fakePrototype(instance, true);
        render(<LabCanvas prototype={prototype} />, { wrapper });
        resizes.resize(640, 360);

        FakeRenderer.last.renderFrame(0);

        expect(prototype.create).not.toHaveBeenCalled();
        expect(FakeRenderer.last.render).toHaveBeenCalledTimes(1);
    });

    it('disposes the instance and the renderer and clears the signals on unmount', () => {
        const instance = fakeInstance();
        const signalsRef = createRef<HubSignals | null>() as { current: HubSignals | null };
        const { unmount, container } = render(
            <LabCanvas prototype={fakePrototype(instance)} signalsRef={signalsRef} />,
            { wrapper },
        );
        const renderer = FakeRenderer.last;

        unmount();

        expect(instance.dispose).toHaveBeenCalledTimes(1);
        expect(renderer.dispose).toHaveBeenCalledTimes(1);
        expect(renderer.forceContextLoss).toHaveBeenCalledTimes(1);
        expect(signalsRef.current).toBeNull();
        expect(container.querySelector('canvas')).toBeNull();
    });

    it('keeps exactly one live instance through a StrictMode double mount', () => {
        const instances: LabInstance[] = [];
        const prototype: LabPrototype = {
            id: 'fake',
            label: 'Fake',
            create: vi.fn(() => {
                const instance = fakeInstance();
                instances.push(instance);
                return instance;
            }),
        };
        const signalsRef = createRef<HubSignals | null>() as { current: HubSignals | null };
        const disposals = () => instances.map((instance) => vi.mocked(instance.dispose).mock.calls.length);

        // Strict mode has to wrap the root for React to mount the effects twice.
        const { container, unmount } = render(<LabCanvas prototype={prototype} signalsRef={signalsRef} />, {
            wrapper,
            reactStrictMode: true,
        });

        expect(instances).toHaveLength(2);
        expect(disposals()).toEqual([1, 0]);
        expect(container.querySelectorAll('canvas')).toHaveLength(1);
        const [discarded, live] = instances;
        const [discardedRenderer, renderer] = FakeRenderer.instances;
        expect(discardedRenderer.dispose).toHaveBeenCalledTimes(1);

        layers.set({ bassline: 0.6 });
        renderer.renderFrame(0);
        expect(discarded.update).not.toHaveBeenCalled();
        expect(live.update).toHaveBeenCalledTimes(1);
        expect(vi.mocked(live.update).mock.calls[0][0]).toBe(signalsRef.current);
        expect(signalsRef.current?.bassline).toBe(0.6);

        unmount();

        expect(disposals()).toEqual([1, 1]);
        expect(renderer.dispose).toHaveBeenCalledTimes(1);
        expect(signalsRef.current).toBeNull();
        expect(container.querySelector('canvas')).toBeNull();
    });

    it('leaves a newer canvas its signals when an older one unmounts', () => {
        const signalsRef = { current: null as HubSignals | null };
        const first = render(<LabCanvas prototype={fakePrototype(fakeInstance())} signalsRef={signalsRef} />, {
            wrapper,
        });
        const firstSignals = signalsRef.current;
        render(<LabCanvas prototype={fakePrototype(fakeInstance())} signalsRef={signalsRef} />, { wrapper });
        const secondSignals = signalsRef.current;

        first.unmount();

        expect(secondSignals).not.toBe(firstSignals);
        expect(signalsRef.current).toBe(secondSignals);
    });
});
