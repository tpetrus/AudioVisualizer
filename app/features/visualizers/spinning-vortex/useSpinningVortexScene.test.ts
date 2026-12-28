// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultValues } from '~/components/ControlPanel/controls';
import { SIGNAL_MAX_DT } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { asTracker, FakeRhythmTracker } from '~/test/fakeEngines';
import { FakeAnalyserNode, FakeAudioContext, asWebAudio } from '~/test/fakeWebAudio';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { installFakeResizeObserver } from '~/test/fakeResizeObserver';
import { FakeRenderer } from '~/test/fakeThree';
import {
    spinningVortexEnhancedControls,
    type SpinningVortexEnhancedControlValues as SpinningVortexControlValues,
} from './spinningVortexControls';
import { dismissSlowNotice, FrameRateMonitor, resetSlowNoticeDismissed } from '~/features/settings/frameRateMonitor';
import { ENHANCED_LOAD_TIMEOUT_MS, useSpinningVortexScene } from './useSpinningVortexScene';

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
        renderHdr = vi.fn();
        targetSize = { width: 400, height: 300 };
        phaseReadout = { ribTravel: 0, beamPhase: 0, timePhase: 0, glintTick: 0 };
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
// The loader is replaced so a test decides when, and whether, the enhanced chunk "arrives".
const loaderMock = vi.hoisted(() => ({
    load: undefined as unknown as (signal: AbortSignal) => Promise<unknown>,
    signals: [] as AbortSignal[],
    options: [] as unknown[],
}));
vi.mock('./enhanced/loadSpinningVortexEnhanced', () => ({
    loadSpinningVortexEnhanced: (signal: AbortSignal, options: unknown) => {
        loaderMock.signals.push(signal);
        loaderMock.options.push(options);
        return loaderMock.load(signal);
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
    options: { tier: string; width: number; height: number; pixelRatio: number; reducedMotion: boolean };
    update: ReturnType<typeof vi.fn>;
    setTier: ReturnType<typeof vi.fn>;
    render: ReturnType<typeof vi.fn>;
    renderHdr: ReturnType<typeof vi.fn>;
    targetSize: { width: number; height: number };
    phaseReadout: { ribTravel: number; beamPhase: number; timePhase: number; glintTick: number };
    resize: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
    camera: { aspect: number };
}

interface FakeLook {
    options: unknown;
    target: { width: number; height: number };
    update: ReturnType<typeof vi.fn>;
    setTier: ReturnType<typeof vi.fn>;
    render: ReturnType<typeof vi.fn>;
    resize: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
}

const looks: FakeLook[] = [];
class FakeLookClass {
    target = { width: 400, height: 300 };
    update = vi.fn();
    setTier = vi.fn();
    render = vi.fn();
    resize = vi.fn((width: number, height: number) => {
        this.target.width = width;
        this.target.height = height;
    });
    dispose = vi.fn();
    constructor(readonly options: unknown) {
        looks.push(this);
    }
}

// Lets the promise chain the hook starts settle.
const settle = () => act(async () => {});

function mount(
    overrides: Partial<SpinningVortexControlValues> = {},
    enhanced = false,
    analyser: AnalyserNode | undefined = undefined,
) {
    const tracker = new FakeRhythmTracker();
    const resizes = installFakeResizeObserver();
    const hub = new FakeAudioHub();
    const layers = new FakeAudioHubLayers(hub);
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 800 });
    Object.defineProperty(container, 'clientHeight', { value: 600 });
    const valuesRef: { current: SpinningVortexControlValues } = {
        current: { ...defaultValues(spinningVortexEnhancedControls), ...overrides },
    };
    // Stable across renders, like a real ref, so a rerender never rebuilds the scene.
    const containerRef = { current: container };
    const onEnhancedStatus = vi.fn();
    const onSlowFrames = vi.fn();
    const hook = renderHook(
        ({ on, node }) =>
            useSpinningVortexScene(containerRef, {
                hub,
                layersReader: layers,
                analyser: node,
                rhythm: asTracker(tracker),
                valuesRef,
                enhanced: on,
                onEnhancedStatus,
                onSlowFrames,
            }),
        { initialProps: { on: enhanced, node: analyser } as { on: boolean; node?: AnalyserNode } },
    );
    const renderer = FakeRenderer.last;
    const view = viewMock.instances.at(-1) as FakeView;
    return {
        ...hook,
        tracker,
        renderer,
        view,
        hub,
        layers,
        valuesRef,
        resizes,
        container,
        onEnhancedStatus,
        onSlowFrames,
    };
}

describe('useSpinningVortexScene', () => {
    beforeEach(() => {
        viewMock.instances.length = 0;
        viewMock.softwareRenderer = false;
        looks.length = 0;
        loaderMock.signals.length = 0;
        loaderMock.options.length = 0;
        loaderMock.load = () => Promise.resolve(new FakeLookClass({}));
        telemetry.register.mockClear();
        telemetry.unregister.mockClear();
        telemetry.tick.mockClear();
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        resetSlowNoticeDismissed();
    });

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

    it('falls back to a pixel ratio of 1 and registers no probe outside dev', () => {
        vi.stubEnv('DEV', false);
        vi.stubGlobal('devicePixelRatio', 0);
        const { view, renderer } = mount();

        renderer.renderFrame(0);
        renderer.renderFrame(16);

        expect(view.options.pixelRatio).toBe(1);
        expect(telemetry.register).not.toHaveBeenCalled();
        expect(telemetry.tick).not.toHaveBeenCalled();
        vi.unstubAllEnvs();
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
        // With no analyser the travel eases toward the aurora drift's idle crawl: slow, but never stopped.
        expect(settings).toEqual({
            speed: 1.5,
            brightness: 0.5,
            glow: 0.25,
            intensity: 0,
            travelRate: expect.any(Number) as number,
        });
        expect((settings as { travelRate: number }).travelRate).toBeGreaterThan(0);
        expect((settings as { travelRate: number }).travelRate).toBeLessThan(0.5);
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
            expect.arrayContaining(['travel', 'wallHeave', 'kickGlow', 'strobe', 'mix', 'intensity']),
            expect.any(Function),
        );

        renderer.renderFrame(0);
        renderer.renderFrame(16);
        expect(telemetry.tick).toHaveBeenCalledTimes(2);

        const out = new Float32Array(6);
        (telemetry.register.mock.calls.at(-1)![2] as (out: Float32Array) => void)(out);
        expect(Array.from(out).every(Number.isFinite)).toBe(true);
    });

    it("appends the view's wrapped phases after the existing telemetry columns", () => {
        const { view } = mount();
        const [, columns, read] = telemetry.register.mock.calls.at(-1) as [string, string[], (out: number[]) => void];
        expect(columns).toEqual([
            'travel',
            'wallHeave',
            'kickGlow',
            'strobe',
            'mix',
            'intensity',
            'enhancedLoadMs',
            'tier',
            'ribTravel',
            'beamPhase',
            'glintTick',
        ]);

        Object.assign(view.phaseReadout, { ribTravel: 1.5, beamPhase: 2.5, glintTick: 7 });
        const out = new Array<number>(columns.length).fill(-1);
        read(out);

        expect(out.slice(8)).toEqual([1.5, 2.5, 7]);
    });

    describe('music intensity', () => {
        const lastIntensity = (view: FakeView) => view.update.mock.calls.at(-1)![2].intensity as number;

        function loudAnalyser(): { fake: FakeAnalyserNode; node: AnalyserNode } {
            const fake = new FakeAnalyserNode(new FakeAudioContext());
            fake.setByteFrequencyData(230);
            return { fake, node: asWebAudio<AnalyserNode>(fake) };
        }

        it('rises from the analyser spectrum and the look is handed the same value', async () => {
            const { fake, node } = loudAnalyser();
            const { renderer, view, tracker } = mount({}, true, node);
            tracker.state.bandOnsets.fill(0);
            await settle();

            for (let i = 0; i < 90; i++) renderer.renderFrame(i * 16);

            expect(fake.getByteFrequencyData).toHaveBeenCalledTimes(90);
            expect(lastIntensity(view)).toBeGreaterThan(0);
            expect(looks[0].update.mock.calls.at(-1)![0].intensity).toBe(lastIntensity(view));
            // The probe reports it.
            const out = new Float32Array(6);
            (telemetry.register.mock.calls.at(-1)![2] as (out: Float32Array) => void)(out);
            expect(out[5]).toBe(lastIntensity(view));
        });

        it('reads into one buffer, and builds a new one only when the analyser or its size changes', () => {
            const { fake, node } = loudAnalyser();
            const { renderer, rerender } = mount({}, false, node);
            renderer.renderFrame(0);
            renderer.renderFrame(16);
            const first = fake.getByteFrequencyData.mock.calls[0][0];
            expect(fake.getByteFrequencyData.mock.calls[1][0]).toBe(first);

            fake.fftSize = 1024;
            renderer.renderFrame(32);
            const second = fake.getByteFrequencyData.mock.calls[2][0];
            expect(second).not.toBe(first);
            expect(second.length).toBe(512);

            const other = loudAnalyser();
            rerender({ on: false, node: other.node });
            renderer.renderFrame(48);
            expect(other.fake.getByteFrequencyData).toHaveBeenCalledTimes(1);
        });

        it('falls back to the hub low end, slowly, with no analyser', () => {
            const { renderer, view, hub } = mount();
            hub.setBands([1, 1, 1, 1, 1, 1, 1, 1]);

            for (let i = 0; i < 120; i++) renderer.renderFrame(i * 16);

            expect(lastIntensity(view)).toBeGreaterThan(0);
            expect(lastIntensity(view)).toBeLessThan(1);
        });

        it('drops back to the fallback when the analyser goes away', () => {
            const { node } = loudAnalyser();
            const { renderer, view, rerender } = mount({}, false, node);
            for (let i = 0; i < 90; i++) renderer.renderFrame(i * 16);
            expect(lastIntensity(view)).toBeGreaterThan(0);

            rerender({ on: false, node: undefined });
            for (let i = 90; i < 400; i++) renderer.renderFrame(i * 16);

            expect(lastIntensity(view)).toBeLessThan(0.05);
        });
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

    describe('enhanced look', () => {
        describe('load timeout', () => {
            beforeEach(() => vi.useFakeTimers());
            afterEach(() => vi.useRealTimers());

            it('a stalled load reports error after the timeout and aborts the load', async () => {
                loaderMock.load = () => new Promise(() => {});
                const { onEnhancedStatus } = mount({}, true);
                vi.advanceTimersByTime(ENHANCED_LOAD_TIMEOUT_MS - 1);
                expect(onEnhancedStatus).toHaveBeenLastCalledWith('loading');

                vi.advanceTimersByTime(1);

                expect(onEnhancedStatus).toHaveBeenLastCalledWith('error');
                expect(loaderMock.signals[0].aborted).toBe(true);
            });

            it('a load that finishes in time clears the timer and never reports error', async () => {
                let finish!: (result: unknown) => void;
                loaderMock.load = () => new Promise((resolve) => (finish = resolve));
                const { onEnhancedStatus } = mount({}, true);
                const loading = vi.getTimerCount();
                finish(new FakeLookClass({}));
                await settle();
                expect(onEnhancedStatus).toHaveBeenLastCalledWith('ready');

                vi.advanceTimersByTime(ENHANCED_LOAD_TIMEOUT_MS * 2);

                expect(onEnhancedStatus).not.toHaveBeenCalledWith('error');
                expect(vi.getTimerCount()).toBe(loading - 1);
            });

            it('a late settle of an aborted load does not clear the timeout of the load that replaced it', async () => {
                let calls = 0;
                loaderMock.load = () => {
                    calls++;
                    return calls === 1 ? Promise.resolve(undefined) : new Promise(() => {});
                };
                const { rerender, onEnhancedStatus } = mount({}, true);
                // Off then on in one tick: load A is aborted but its settle only runs as a microtask afterwards.
                rerender({ on: false });
                rerender({ on: true });
                await settle();

                vi.advanceTimersByTime(ENHANCED_LOAD_TIMEOUT_MS);

                expect(onEnhancedStatus).toHaveBeenLastCalledWith('error');
            });

            it('frees a look that resolves after the timeout', async () => {
                let finish!: (result: unknown) => void;
                loaderMock.load = () => new Promise((resolve) => (finish = resolve));
                const { onEnhancedStatus } = mount({}, true);
                vi.advanceTimersByTime(ENHANCED_LOAD_TIMEOUT_MS);

                finish(new FakeLookClass({}));
                await settle();

                expect(looks[0].dispose).toHaveBeenCalledTimes(1);
                expect(onEnhancedStatus).toHaveBeenLastCalledWith('error');
            });

            it('unmounting before the timeout clears the timer', async () => {
                loaderMock.load = () => new Promise(() => {});
                const before = vi.getTimerCount();
                const { unmount, onEnhancedStatus } = mount({}, true);
                const during = vi.getTimerCount();
                unmount();

                expect(vi.getTimerCount()).toBeLessThan(during);
                expect(vi.getTimerCount()).toBeLessThanOrEqual(before);
                vi.advanceTimersByTime(ENHANCED_LOAD_TIMEOUT_MS);
                expect(onEnhancedStatus).not.toHaveBeenCalledWith('error');
            });

            it('records the load duration in the dev telemetry probe', async () => {
                let finish!: (result: unknown) => void;
                loaderMock.load = () => new Promise((resolve) => (finish = resolve));
                mount({}, true);
                const [, columns, read] = telemetry.register.mock.calls.at(-1) as [
                    string,
                    string[],
                    (out: number[]) => void,
                ];
                const out = new Array<number>(columns.length).fill(0);
                read(out);
                expect(out[columns.indexOf('enhancedLoadMs')]).toBe(0);

                vi.advanceTimersByTime(1500);
                finish(new FakeLookClass({}));
                await settle();
                read(out);

                expect(out[columns.indexOf('enhancedLoadMs')]).toBeGreaterThanOrEqual(1500);
            });
        });

        it('reports no status and loads nothing in standard mode', async () => {
            const { onEnhancedStatus, renderer, view } = mount();
            await settle();

            renderer.renderFrame(0);

            expect(onEnhancedStatus).toHaveBeenCalledWith(undefined);
            expect(loaderMock.signals).toHaveLength(0);
            expect(view.render).toHaveBeenCalledTimes(1);
            expect(view.renderHdr).not.toHaveBeenCalled();
        });

        it('toggling on goes loading then ready without rebuilding, and renders through the look', async () => {
            const { rerender, onEnhancedStatus, renderer, view, valuesRef } = mount({ bloom: 0.4 });
            rerender({ on: true });
            expect(onEnhancedStatus).toHaveBeenLastCalledWith('loading');
            renderer.renderFrame(0);
            expect(view.render).toHaveBeenCalledTimes(1);

            await settle();
            expect(onEnhancedStatus).toHaveBeenLastCalledWith('ready');
            expect(looks).toHaveLength(1);
            expect(loaderMock.options[0]).toMatchObject({ renderer, host: view, reducedMotion: false });

            valuesRef.current = { ...valuesRef.current, bloom: 0.8 };
            renderer.renderFrame(16);
            expect(viewMock.instances).toHaveLength(1);
            expect(view.renderHdr).toHaveBeenCalledWith(looks[0].target);
            expect(looks[0].render).toHaveBeenCalledTimes(1);
            expect(view.render).toHaveBeenCalledTimes(1);
            expect(looks[0].update).toHaveBeenLastCalledWith(
                { dt: expect.any(Number), flash: expect.any(Number), intensity: expect.any(Number) },
                { bloom: 0.8 },
            );
        });

        it('starts loading at once when the scene is built with enhanced already on', async () => {
            const { onEnhancedStatus } = mount({}, true);
            expect(onEnhancedStatus).toHaveBeenLastCalledWith('loading');
            await settle();
            expect(onEnhancedStatus).toHaveBeenLastCalledWith('ready');
        });

        it('toggling off frees the look and the basic render resumes', async () => {
            const { rerender, onEnhancedStatus, renderer, view } = mount({}, true);
            await settle();

            rerender({ on: false });

            expect(looks[0].dispose).toHaveBeenCalledTimes(1);
            expect(onEnhancedStatus).toHaveBeenLastCalledWith(undefined);
            renderer.renderFrame(0);
            expect(view.render).toHaveBeenCalledTimes(1);
            expect(view.renderHdr).not.toHaveBeenCalled();
        });

        it('toggling off during the load aborts it, frees the late result and leaves the basic render', async () => {
            let finish!: (result: unknown) => void;
            loaderMock.load = () => new Promise((resolve) => (finish = resolve));
            const { rerender, onEnhancedStatus } = mount({}, true);
            expect(loaderMock.signals[0].aborted).toBe(false);

            rerender({ on: false });
            expect(loaderMock.signals[0].aborted).toBe(true);
            finish(new FakeLookClass({}));
            await settle();

            // The late look is freed, never rendered, and no stale status is reported.
            expect(looks).toHaveLength(1);
            expect(looks[0].dispose).toHaveBeenCalledTimes(1);
            expect(onEnhancedStatus).toHaveBeenLastCalledWith(undefined);
        });

        it('unmounting during the load aborts it and frees the late result', async () => {
            let finish!: (result: unknown) => void;
            loaderMock.load = () => new Promise((resolve) => (finish = resolve));
            const { unmount } = mount({}, true);

            unmount();
            expect(loaderMock.signals[0].aborted).toBe(true);
            finish(new FakeLookClass({}));
            await settle();

            expect(looks).toHaveLength(1);
            expect(looks[0].dispose).toHaveBeenCalledTimes(1);
        });

        it('unmounting with a look frees it', async () => {
            const { unmount } = mount({}, true);
            await settle();

            unmount();

            expect(looks[0].dispose).toHaveBeenCalledTimes(1);
        });

        it('a failed load reports error and the basic render continues', async () => {
            loaderMock.load = () => Promise.resolve(null);
            const { onEnhancedStatus, renderer, view } = mount({}, true);
            await settle();

            expect(onEnhancedStatus).toHaveBeenLastCalledWith('error');
            renderer.renderFrame(0);
            expect(view.render).toHaveBeenCalledTimes(1);
        });

        it('toggling off during the load does not show the late look: the next frame is basic', async () => {
            let finish!: (result: unknown) => void;
            loaderMock.load = () => new Promise((resolve) => (finish = resolve));
            const { rerender, renderer, view } = mount({}, true);

            rerender({ on: false });
            finish(new FakeLookClass({}));
            await settle();
            renderer.renderFrame(0);

            expect(view.render).toHaveBeenCalledTimes(1);
            expect(view.renderHdr).not.toHaveBeenCalled();
        });

        it('turning on and off many times frees every look and leaves nothing running', async () => {
            const { rerender, renderer, view, unmount } = mount();
            for (let i = 0; i < 5; i++) {
                rerender({ on: true });
                await settle();
                rerender({ on: false });
            }
            // One more cycle is interrupted before its load finishes.
            let finish!: (result: unknown) => void;
            loaderMock.load = () => new Promise((resolve) => (finish = resolve));
            rerender({ on: true });
            rerender({ on: false });
            finish(new FakeLookClass({}));
            await settle();
            renderer.renderFrame(0);
            unmount();

            expect(looks).toHaveLength(6);
            for (const look of looks) expect(look.dispose).toHaveBeenCalledTimes(1);
            expect(view.render).toHaveBeenCalledTimes(1);
            expect(view.renderHdr).not.toHaveBeenCalled();
        });

        it('keeps the look in step with the march size after a tier change and on resize', async () => {
            const { renderer, view, resizes } = mount({}, true);
            await settle();
            renderer.renderFrame(0);
            expect(looks[0].resize).not.toHaveBeenCalled();

            view.targetSize = { width: 200, height: 150 };
            renderer.renderFrame(16);
            expect(looks[0].resize).toHaveBeenCalledWith(200, 150);
            renderer.renderFrame(32);
            expect(looks[0].resize).toHaveBeenCalledTimes(1);

            view.targetSize = { width: 100, height: 80 };
            resizes.resize(500, 300);
            expect(looks[0].resize).toHaveBeenLastCalledWith(100, 80);
        });

        it('passes reduced motion to the look', async () => {
            vi.stubGlobal('matchMedia', () => ({ matches: true }));
            mount({}, true);
            await settle();

            expect(loaderMock.options[0]).toMatchObject({ reducedMotion: true });
        });

        it.each([true, false])('reads reduced motion (%s) once, for the view and the look alike', async (matches) => {
            const matchMedia = vi.fn(() => ({ matches }));
            vi.stubGlobal('matchMedia', matchMedia);
            const { view } = mount({}, true);
            await settle();

            expect(view.options.reducedMotion).toBe(matches);
            expect(loaderMock.options[0]).toMatchObject({ reducedMotion: matches });
            expect(matchMedia).toHaveBeenCalledTimes(1);
        });

        it('tells the page when the enhanced look runs slowly, never in standard mode', async () => {
            const { renderer, onSlowFrames } = mount({}, true);
            await settle();

            let time = 0;
            for (let i = 0; i < 600; i++) renderer.renderFrame((time += 100));

            expect(onSlowFrames).toHaveBeenCalled();

            const standard = mount();
            time = 0;
            for (let i = 0; i < 600; i++) standard.renderer.renderFrame((time += 100));
            expect(standard.onSlowFrames).not.toHaveBeenCalled();
        });

        describe('slow-frame step-down', () => {
            // Slow frames long enough to pass the monitor's warm-up and window.
            const runSlow = (renderer: { renderFrame: (t: number) => void }) => {
                let time = 0;
                for (let i = 0; i < 600; i++) renderer.renderFrame((time += 100));
            };

            it('keeps the resolved tier until the signal', async () => {
                const { renderer, view } = mount({}, true);
                await settle();
                renderer.renderFrame(0);
                renderer.renderFrame(16);

                expect(view.setTier).toHaveBeenLastCalledWith('full');
                expect(looks[0].setTier).toHaveBeenLastCalledWith('full');
            });

            it('steps the view and the look from full to medium after the signal', async () => {
                const { renderer, view } = mount({}, true);
                await settle();
                runSlow(renderer);

                expect(view.setTier).toHaveBeenLastCalledWith('medium');
                expect(looks[0].setTier).toHaveBeenLastCalledWith('medium');
            });

            it('restarts the monitor warm-up on the step, so the recompile hitch is not measured as the new tier', async () => {
                const { renderer } = mount({}, true);
                await settle();
                const restart = vi.spyOn(FrameRateMonitor.prototype, 'restartWarmup');
                const sample = vi.spyOn(FrameRateMonitor.prototype, 'sample');
                runSlow(renderer);

                const fired = sample.mock.results.findIndex((r) => r.value === true);
                expect(fired).toBeGreaterThanOrEqual(0);
                expect(restart).toHaveBeenCalled();
                expect(restart.mock.invocationCallOrder[0]).toBeGreaterThan(sample.mock.invocationCallOrder[fired]);
                restart.mockRestore();
                sample.mockRestore();
            });

            it('records the tier in the dev telemetry probe: 2 full, then 1 after the step', async () => {
                const { renderer } = mount({}, true);
                await settle();
                const [, columns, read] = telemetry.register.mock.calls.at(-1) as [
                    string,
                    string[],
                    (out: number[]) => void,
                ];
                const out = new Array<number>(columns.length).fill(-1);
                renderer.renderFrame(0);
                read(out);
                expect(out[columns.indexOf('tier')]).toBe(2);

                runSlow(renderer);
                read(out);
                expect(out[columns.indexOf('tier')]).toBe(1);
            });

            it('leaves a forced low quality at low', async () => {
                const { renderer, view } = mount({ quality: 'low' }, true);
                await settle();
                runSlow(renderer);

                expect(view.setTier).toHaveBeenLastCalledWith('low');
                expect(looks[0].setTier).toHaveBeenLastCalledWith('low');
            });

            it('steps down even when the notice was dismissed, without calling onSlowFrames', async () => {
                dismissSlowNotice();
                const { renderer, view, onSlowFrames } = mount({}, true);
                await settle();
                runSlow(renderer);

                expect(onSlowFrames).not.toHaveBeenCalled();
                expect(view.setTier).toHaveBeenLastCalledWith('medium');
                expect(looks[0].setTier).toHaveBeenLastCalledWith('medium');
            });

            it('clears when enhanced graphics are turned off, so the next look starts at full', async () => {
                const { renderer, view, rerender } = mount({}, true);
                await settle();
                runSlow(renderer);
                expect(view.setTier).toHaveBeenLastCalledWith('medium');

                rerender({ on: false });
                renderer.renderFrame(100_000);
                expect(view.setTier).toHaveBeenLastCalledWith('full');

                rerender({ on: true });
                await settle();
                renderer.renderFrame(100_016);
                expect(view.setTier).toHaveBeenLastCalledWith('full');
                expect(looks[1].setTier).toHaveBeenLastCalledWith('full');
            });
        });
    });
});
