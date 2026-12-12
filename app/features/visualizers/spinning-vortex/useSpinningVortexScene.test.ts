// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultValues } from '~/components/ControlPanel/controls';
import { SIGNAL_MAX_DT } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { installFakeResizeObserver } from '~/test/fakeResizeObserver';
import { FakeRenderer } from '~/test/fakeThree';
import { spinningVortexControls, type SpinningVortexControlValues } from './spinningVortexControls';
import { useSpinningVortexScene } from './useSpinningVortexScene';

vi.mock('three', async (importOriginal) => {
    const { threeFakes } = await import('~/test/fakeThree');
    return { ...(await importOriginal<typeof import('three')>()), ...threeFakes };
});

// The view has its own spec; here only how the hook drives it matters.
const viewMock = vi.hoisted(() => ({ instances: [] as unknown[], softwareRenderer: false }));
vi.mock('./spinningVortexView', () => ({
    SpinningVortexView: class {
        camera = { aspect: 1, updateProjectionMatrix: vi.fn() };
        update = vi.fn();
        setTier = vi.fn();
        render = vi.fn();
        resize = vi.fn();
        dispose = vi.fn();
        constructor(
            readonly renderer: unknown,
            readonly options: unknown,
        ) {
            viewMock.instances.push(this);
        }
    },
}));
vi.mock('~/lib/three/renderBudget', () => ({ isSoftwareRenderer: () => viewMock.softwareRenderer }));

const telemetry = vi.hoisted(() => ({ register: vi.fn(), unregister: vi.fn(), tick: vi.fn() }));
vi.mock('~/features/audio/devTelemetry', () => ({
    registerTelemetryProbe: (...args: unknown[]) => {
        telemetry.register(...args);
        return telemetry.unregister;
    },
    tickTelemetry: telemetry.tick,
}));

interface FakeView {
    options: { tier: string; width: number; height: number; pixelRatio: number };
    update: ReturnType<typeof vi.fn>;
    setTier: ReturnType<typeof vi.fn>;
    render: ReturnType<typeof vi.fn>;
    resize: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
    camera: { aspect: number };
}

function mount(overrides: Partial<SpinningVortexControlValues> = {}) {
    const resizes = installFakeResizeObserver();
    const hub = new FakeAudioHub();
    const layers = new FakeAudioHubLayers(hub);
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 800 });
    Object.defineProperty(container, 'clientHeight', { value: 600 });
    const valuesRef: { current: SpinningVortexControlValues } = {
        current: { ...defaultValues(spinningVortexControls), ...overrides },
    };
    const hook = renderHook(() =>
        useSpinningVortexScene({ current: container }, { hub, layersReader: layers, valuesRef }),
    );
    const renderer = FakeRenderer.last;
    const view = viewMock.instances.at(-1) as FakeView;
    return { ...hook, renderer, view, hub, layers, valuesRef, resizes, container };
}

describe('useSpinningVortexScene', () => {
    beforeEach(() => {
        viewMock.instances.length = 0;
        viewMock.softwareRenderer = false;
        telemetry.register.mockClear();
        telemetry.unregister.mockClear();
        telemetry.tick.mockClear();
    });
    afterEach(() => vi.unstubAllGlobals());

    it('builds one view sized to the canvas, on the full tier for a real GPU', () => {
        const { view, renderer } = mount();

        expect(viewMock.instances).toHaveLength(1);
        expect(view.options).toMatchObject({ width: 800, height: 600, tier: 'full' });
        expect(renderer.parameters).toBeDefined();
    });

    it('picks the low tier on a software renderer on auto, and honors an explicit quality', () => {
        viewMock.softwareRenderer = true;
        expect(mount().view.options.tier).toBe('low');
        expect(mount({ quality: 'high' }).view.options.tier).toBe('full');
        viewMock.softwareRenderer = false;
        expect(mount({ quality: 'low' }).view.options.tier).toBe('low');
    });

    it('caps the pixel ratio at 2', () => {
        vi.stubGlobal('devicePixelRatio', 3);
        expect(mount().view.options.pixelRatio).toBe(2);
    });

    it('each frame updates the layers, applies the settings and the tier, and renders through the view', () => {
        const { view, renderer, layers, valuesRef } = mount();
        valuesRef.current = { ...valuesRef.current, speed: 1.5, brightness: 0.5, glow: 0.25, quality: 'low' };

        renderer.renderFrame(0);
        renderer.renderFrame(16);

        expect(layers.update).toHaveBeenCalledTimes(2);
        expect(view.setTier).toHaveBeenLastCalledWith('low');
        expect(view.update).toHaveBeenCalledTimes(2);
        const [signals, dt, settings] = view.update.mock.calls[1];
        expect(signals).toBeDefined();
        expect(dt).toBeCloseTo(0.016, 6);
        expect(settings).toEqual({ speed: 1.5, brightness: 0.5, glow: 0.25 });
        expect(view.render).toHaveBeenCalledTimes(2);
    });

    it('reuses one settings object and clamps a long frame to the signal limit', () => {
        const { view, renderer } = mount();

        renderer.renderFrame(0);
        renderer.renderFrame(5000);

        expect(view.update.mock.calls[1][1]).toBe(SIGNAL_MAX_DT);
        expect(view.update.mock.calls[1][2]).toBe(view.update.mock.calls[0][2]);
    });

    it('follows control changes without rebuilding the scene', () => {
        const { view, renderer, valuesRef } = mount();
        renderer.renderFrame(0);

        valuesRef.current = { ...valuesRef.current, speed: 2 };
        renderer.renderFrame(16);

        expect(viewMock.instances).toHaveLength(1);
        expect(FakeRenderer.instances).toHaveLength(1);
        expect(view.update.mock.calls[1][2]).toMatchObject({ speed: 2 });
    });

    it('resizes the view in device pixels of the capped ratio', () => {
        const { view, resizes } = mount();

        resizes.resize(1000, 400);

        expect(view.resize).toHaveBeenCalledWith(1000, 400, 1);
    });

    it('registers the telemetry probe in dev, ticks it per frame and reports the reaction values', () => {
        const { renderer } = mount();
        expect(telemetry.register).toHaveBeenCalledWith(
            'spinning-vortex',
            expect.arrayContaining(['travel', 'wallHeave', 'kickGlow', 'strobe', 'mix']),
            expect.any(Function),
        );

        renderer.renderFrame(0);
        renderer.renderFrame(16);
        expect(telemetry.tick).toHaveBeenCalledTimes(2);

        const out = new Float32Array(5);
        (telemetry.register.mock.calls.at(-1)![2] as (out: Float32Array) => void)(out);
        expect(Array.from(out).every(Number.isFinite)).toBe(true);
    });

    it('disposes the view and the probe on unmount, and nothing before', () => {
        const { view, unmount, renderer } = mount();
        expect(view.dispose).not.toHaveBeenCalled();

        unmount();

        expect(view.dispose).toHaveBeenCalledTimes(1);
        expect(telemetry.unregister).toHaveBeenCalledTimes(1);
        expect(renderer.dispose).toHaveBeenCalledTimes(1);
        expect(renderer.animationLoop).toBeNull();
    });
});
