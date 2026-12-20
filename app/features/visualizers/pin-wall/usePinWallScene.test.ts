// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { asTracker, FakeRhythmTracker } from '~/test/fakeEngines';
import { FakeBassSource } from '~/test/fakeBassSource';
import { installFakeResizeObserver } from '~/test/fakeResizeObserver';
import { FakeRenderer } from '~/test/fakeThree';
import { pinWallBudgetFor } from './pinWallBudget';
import { BACKGROUND_COLOR, CAMERA_DISTANCE, CAMERA_FOV, DEPTH_DEFAULT, STIFFNESS_DEFAULT } from './pinWallConfig';
import { PinWall } from './pinWallScene';
import {
    aspectOf,
    ENHANCED_LOAD_TIMEOUT_MS,
    MAX_LAYOUT_ASPECT,
    MIN_LAYOUT_ASPECT,
    usePinWallScene,
    type PinWallSceneValues,
} from './usePinWallScene';

vi.mock('three', async (importOriginal) => {
    const { threeFakes } = await import('~/test/fakeThree');
    return { ...(await importOriginal<typeof import('three')>()), ...threeFakes };
});

// The loader is replaced so a test decides when, and whether, the enhanced chunk "arrives".
const loaderMock = vi.hoisted(() => ({
    load: undefined as unknown as (signal: AbortSignal) => Promise<unknown>,
    signals: [] as AbortSignal[],
}));
vi.mock('./enhanced/loadPinWallEnhanced', () => ({
    loadPinWallEnhanced: (signal: AbortSignal) => {
        loaderMock.signals.push(signal);
        return loaderMock.load(signal);
    },
}));
const softwareMock = vi.hoisted(() => ({ software: false }));
vi.mock('~/lib/three/renderBudget', () => ({ isSoftwareRenderer: () => softwareMock.software }));

const telemetry = vi.hoisted(() => ({ register: vi.fn(), unregister: vi.fn(), tick: vi.fn() }));
vi.mock('~/features/audio/devTelemetry', () => ({
    registerTelemetryProbe: (...args: unknown[]) => {
        telemetry.register(...args);
        return telemetry.unregister;
    },
    tickTelemetry: telemetry.tick,
}));

interface FakeLook {
    context: Record<string, unknown>;
    addTargets: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    setTier: ReturnType<typeof vi.fn>;
    resize: ReturnType<typeof vi.fn>;
    render: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
}

const looks: FakeLook[] = [];
function makeLook(context: Record<string, unknown> = {}): FakeLook {
    const look: FakeLook = {
        context,
        addTargets: vi.fn(),
        update: vi.fn(),
        setTier: vi.fn(),
        resize: vi.fn(),
        render: vi.fn(),
        dispose: vi.fn(),
    };
    looks.push(look);
    return look;
}
// What the loader resolves for a look that is ready; `create` records its context like the real factory would receive.
const ready = () => ({ ok: true, create: (context: Record<string, unknown>) => makeLook(context) });

const settle = () => act(async () => {});

const defaults: PinWallSceneValues = {
    depth: DEPTH_DEFAULT,
    relief: 1,
    stiffness: STIFFNESS_DEFAULT,
    intensity: 1,
    cameraMotion: 1,
    quality: 'auto',
    glow: 0.6,
    ripples: 0.7,
};

// An analyser whose byte spectrum is `level` (0..255) in every bin.
function fakeAnalyser(level: number) {
    const node = {
        level,
        fftSize: 2048,
        frequencyBinCount: 1024,
        context: { sampleRate: 48_000 },
        getByteFrequencyData: vi.fn((out: Uint8Array) => out.fill(node.level)),
    };
    return node;
}

function mount(
    overrides: Partial<PinWallSceneValues> = {},
    enhanced = false,
    strict = false,
    analyser: ReturnType<typeof fakeAnalyser> | undefined = undefined,
) {
    const tracker = new FakeRhythmTracker();
    const resizes = installFakeResizeObserver();
    const hub = new FakeAudioHub();
    const layers = new FakeAudioHubLayers(hub);
    const bass = new FakeBassSource();
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 800 });
    Object.defineProperty(container, 'clientHeight', { value: 600 });
    const valuesRef: { current: PinWallSceneValues } = { current: { ...defaults, ...overrides } };
    const containerRef = { current: container };
    const onEnhancedStatus = vi.fn();
    const onSlowFrames = vi.fn();
    const hook = renderHook(
        ({ on, node }) =>
            usePinWallScene(containerRef, {
                hub,
                layersReader: layers,
                bassSource: bass.reader('pin-wall'),
                analyser: node as unknown as AnalyserNode | undefined,
                rhythm: asTracker(tracker),
                valuesRef,
                enhanced: on,
                onEnhancedStatus,
                onSlowFrames,
            }),
        {
            initialProps: { on: enhanced, node: analyser } as {
                on: boolean;
                node?: ReturnType<typeof fakeAnalyser>;
            },
            reactStrictMode: strict,
        },
    );
    return {
        ...hook,
        renderer: FakeRenderer.last,
        hub,
        layers,
        bass,
        tracker,
        valuesRef,
        resizes,
        container,
        onEnhancedStatus,
        onSlowFrames,
    };
}

describe('usePinWallScene', () => {
    beforeEach(() => {
        softwareMock.software = false;
        looks.length = 0;
        loaderMock.signals.length = 0;
        loaderMock.load = () => Promise.resolve(ready());
        telemetry.register.mockClear();
        telemetry.unregister.mockClear();
        telemetry.tick.mockClear();
    });
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('mounts one canvas and renders the wall through the plain renderer', () => {
        const { renderer, container } = mount();

        expect(container.querySelectorAll('canvas')).toHaveLength(1);
        renderer.renderFrame(0);
        renderer.renderFrame(16);
        expect(renderer.render).toHaveBeenCalledTimes(2);
        const [scene, camera] = renderer.render.mock.calls[0] as [
            import('three').Scene,
            import('three').PerspectiveCamera,
        ];
        expect((scene.background as import('three').Color).getHex()).toBe(BACKGROUND_COLOR);
        expect(scene.children.length).toBeGreaterThan(0);
        expect(camera.fov).toBe(CAMERA_FOV);
        expect(camera.position.z).toBe(CAMERA_DISTANCE);
        expect(camera.aspect).toBeCloseTo(800 / 600, 6);
    });

    it('picks the low tier on a software renderer on auto and honors an explicit quality', () => {
        softwareMock.software = true;
        const auto = mount();
        expect(auto.renderer.render).not.toHaveBeenCalled();
        auto.renderer.renderFrame(0);
        const scene = auto.renderer.render.mock.calls[0][0] as import('three').Scene;
        const mesh = scene.getObjectByProperty('isInstancedMesh', true) as import('three').InstancedMesh;
        expect(mesh.count).toBeLessThanOrEqual(pinWallBudgetFor('low').cap);

        const high = mount({ quality: 'high' });
        high.renderer.renderFrame(0);
        const highMesh = (high.renderer.render.mock.calls[0][0] as import('three').Scene).getObjectByProperty(
            'isInstancedMesh',
            true,
        ) as import('three').InstancedMesh;
        expect(highMesh.count).toBeGreaterThan(pinWallBudgetFor('low').cap);
    });

    it('a burst of resizes gives exactly one relayout on the next frame', () => {
        const relayout = vi.spyOn(PinWall.prototype, 'relayout');
        const { renderer, resizes } = mount();
        renderer.renderFrame(0);
        expect(relayout).not.toHaveBeenCalled();

        for (let i = 1; i <= 20; i++) resizes.resize(800 + i * 10, 600);
        expect(relayout).not.toHaveBeenCalled();
        renderer.renderFrame(16);
        renderer.renderFrame(32);

        expect(relayout).toHaveBeenCalledTimes(1);
        expect(relayout.mock.calls[0][0]).toBeCloseTo(1000 / 600, 6);
    });

    it('a quality change relayouts once, and a repeated quality does not', () => {
        const relayout = vi.spyOn(PinWall.prototype, 'relayout');
        const { renderer, valuesRef } = mount();
        renderer.renderFrame(0);

        valuesRef.current = { ...valuesRef.current, quality: 'low' };
        renderer.renderFrame(16);
        renderer.renderFrame(32);

        expect(relayout).toHaveBeenCalledTimes(1);
        expect(relayout).toHaveBeenCalledWith(800 / 600, 'low');
    });

    it('applies a Depth change live without a relayout or a rebuilt scene', () => {
        const relayout = vi.spyOn(PinWall.prototype, 'relayout');
        const { renderer, valuesRef } = mount();
        renderer.renderFrame(0);
        const scene = renderer.render.mock.calls[0][0] as import('three').Scene;
        let backing!: import('three').Mesh;
        scene.traverse((object) => {
            if ((object as import('three').Mesh).isMesh && !(object as import('three').InstancedMesh).isInstancedMesh)
                backing = object as import('three').Mesh;
        });
        const before = (backing.geometry.getAttribute('position') as import('three').BufferAttribute).version;

        valuesRef.current = { ...valuesRef.current, depth: 9 };
        renderer.renderFrame(16);

        expect(relayout).not.toHaveBeenCalled();
        expect(FakeRenderer.instances).toHaveLength(1);
        expect((backing.geometry.getAttribute('position') as import('three').BufferAttribute).version).toBeGreaterThan(
            before,
        );
    });

    it('ignores the pointer and the wheel: without music the camera rests', () => {
        const { renderer, container } = mount();
        renderer.renderFrame(0);
        const camera = renderer.render.mock.calls[0][1] as import('three').PerspectiveCamera;
        const position = camera.position.clone();
        const quaternion = camera.quaternion.clone();
        const canvas = container.querySelector('canvas')!;

        canvas.dispatchEvent(new MouseEvent('pointerdown', { clientX: 10, clientY: 10, bubbles: true }));
        canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 300, clientY: 200, bubbles: true }));
        canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 400, bubbles: true }));
        canvas.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
        renderer.renderFrame(16);

        expect(camera.position.equals(position)).toBe(true);
        expect(camera.quaternion.equals(quaternion)).toBe(true);
    });

    it('updates the layers each frame, clamps a long frame and ticks the telemetry in dev', () => {
        const { renderer, layers } = mount();
        renderer.renderFrame(0);
        renderer.renderFrame(16);
        renderer.renderFrame(5000);

        expect(layers.update).toHaveBeenCalledTimes(3);
        expect(telemetry.tick).toHaveBeenCalledTimes(3);
        expect(telemetry.tick.mock.calls[2][0]).toBeCloseTo(1 / 30, 6);
        expect(telemetry.register).toHaveBeenCalledWith(
            'pin-wall',
            expect.arrayContaining([
                'meanHeight',
                'lowZone',
                'midZone',
                'highZone',
                'bassOut',
                'snareOut',
                'count',
                'enhancedLoadMs',
                'intensity',
                'phase',
                'pace',
                'moment',
                'shapeWeight',
                'cameraX',
            ]),
            expect.any(Function),
        );
        const read = telemetry.register.mock.calls.at(-1)![2] as (out: Float32Array) => void;
        const out = new Float32Array(telemetry.register.mock.calls.at(-1)![1].length);
        read(out);
        expect(Array.from(out).every(Number.isFinite)).toBe(true);
        // The pin count.
        expect(out[5]).toBeGreaterThan(0);
    });

    it('registers no probe and ticks nothing outside dev, and falls back to a pixel ratio of 1', () => {
        vi.stubEnv('DEV', false);
        vi.stubGlobal('devicePixelRatio', 0);
        const { renderer } = mount();
        renderer.renderFrame(0);
        renderer.renderFrame(16);

        expect(telemetry.register).not.toHaveBeenCalled();
        expect(telemetry.tick).not.toHaveBeenCalled();
        vi.unstubAllEnvs();
    });

    it('feeds the wall its bass, kicks and snares, and throws nothing for mids alone', () => {
        const update = vi.spyOn(PinWall.prototype, 'update');
        const play = (presence: number) => {
            update.mockClear();
            const { renderer, bass, hub } = mount();
            const { onsets } = hub.snapshot;
            let time = 0;
            bass.set({ gateInput: 0.02, presence });
            for (let i = 0; i < 90; i++) renderer.renderFrame((time += 16));
            bass.set({ gateInput: 0.08, presence });
            Object.assign(onsets.snare, { count: onsets.snare.count + 1, strength: 0.9 });
            for (let i = 0; i < 6; i++) renderer.renderFrame((time += 16));
            expect(bass.read).toHaveBeenCalled();
            const wall = update.mock.contexts.at(-1) as PinWall;
            return { bass: wall.hits.bass.out, snare: wall.hits.snare.out, input: update.mock.calls.at(-1)![6] };
        };
        const loud = play(0.5);
        expect(loud.bass).toBeGreaterThan(0.3);
        expect(loud.snare).toBeGreaterThan(0.3);
        expect(loud.input).toMatchObject({ gateInput: 0.08, presence: 0.5, snareStrength: 0.9 });
        expect(play(0).bass).toBe(0);
    });

    describe('the drive', () => {
        type Camera = import('three').PerspectiveCamera;
        // Plays `seconds` of frames at 60 Hz and returns where the camera ended up.
        const run = (scene: ReturnType<typeof mount>, seconds: number, from = 0) => {
            for (let k = 0; k < seconds * 60; k++) scene.renderer.renderFrame((from + k / 60) * 1000);
            return (scene.renderer.render.mock.calls.at(-1)![1] as Camera).position.clone();
        };
        const driveOf = (update: { mock: { calls: Parameters<PinWall['update']>[] } }) => update.mock.calls.at(-1)![3];

        it('reads the analyser and the tracker into the frame the wall and the look are handed', async () => {
            const update = vi.spyOn(PinWall.prototype, 'update');
            const scene = mount({}, true, false, fakeAnalyser(200));
            scene.bass.set({ gateInput: 0.1, presence: 0.9 });
            scene.tracker.state.bandOnsets.fill(1);
            await settle();
            for (let k = 0; k < 300; k++) scene.renderer.renderFrame((k / 60) * 1000);
            const drive = driveOf(update);
            expect(drive.intensity).toBeGreaterThan(0.3);
            expect(drive.pace).toBeGreaterThan(0);
            expect(looks[0].update.mock.calls.at(-1)![2]).toBe(drive);
        });

        it('drifts the camera with the music, pointer and wheel or not, and fits it to the wall (AC4)', () => {
            const scene = mount({}, false, false, fakeAnalyser(200));
            const before = run(scene, 4);
            expect(Math.hypot(before.x, before.y)).toBeGreaterThan(0.05);
            const quiet = mount({}, false, false, fakeAnalyser(200));
            const canvas = quiet.container.querySelector('canvas')!;
            canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 400, bubbles: true }));
            canvas.dispatchEvent(new MouseEvent('pointerdown', { clientX: 10, clientY: 10, bubbles: true }));
            expect(run(quiet, 4)).toEqual(before);
        });

        it('keeps the camera still at Camera motion 0 and under reduced motion (AC4, AC8)', () => {
            const still = run(mount({ cameraMotion: 0 }, false, false, fakeAnalyser(200)), 4);
            expect(still.toArray()).toEqual([0, 0, CAMERA_DISTANCE]);
            vi.stubGlobal('matchMedia', () => ({ matches: true }));
            const reduced = run(mount({}, false, false, fakeAnalyser(200)), 4);
            expect(reduced.toArray()).toEqual([0, 0, CAMERA_DISTANCE]);
        });

        it('settles when the analyser goes away and starts cold on another one (AC9)', () => {
            const update = vi.spyOn(PinWall.prototype, 'update');
            const first = fakeAnalyser(200);
            const scene = mount({}, false, false, first);
            run(scene, 5);
            expect(driveOf(update).phase).toBeDefined();

            scene.rerender({ on: false, node: undefined });
            run(scene, 5, 5);
            expect(driveOf(update).phase).toBeUndefined();
            expect(driveOf(update).intensity).toBe(0);

            const second = fakeAnalyser(180);
            scene.rerender({ on: false, node: second });
            const reads = first.getByteFrequencyData.mock.calls.length;
            run(scene, 1, 10);
            expect(second.getByteFrequencyData).toHaveBeenCalledTimes(60);
            expect(first.getByteFrequencyData).toHaveBeenCalledTimes(reads);
            expect(FakeRenderer.instances.at(-1)).toBe(scene.renderer);
        });
    });

    it('clamps the layout aspect to a sane range and leaves normal aspects alone', () => {
        expect(aspectOf(1600, 900)).toBeCloseTo(16 / 9, 9);
        expect(aspectOf(900, 1600)).toBeCloseTo(9 / 16, 9);
        expect(aspectOf(4000, 10)).toBe(MAX_LAYOUT_ASPECT);
        expect(aspectOf(10, 4000)).toBe(MIN_LAYOUT_ASPECT);
        expect(aspectOf(0, 600)).toBe(1);
        expect(aspectOf(800, Number.NaN)).toBe(1);
    });

    it('keeps a relayout for a 400:1 canvas bounded by the clamped aspect and the pin cap', () => {
        const relayout = vi.spyOn(PinWall.prototype, 'relayout');
        const { renderer, resizes } = mount();
        renderer.renderFrame(0);

        resizes.resize(4000, 10);
        renderer.renderFrame(16);

        expect(relayout).toHaveBeenCalledTimes(1);
        expect(relayout.mock.calls[0][0]).toBe(MAX_LAYOUT_ASPECT);
        const wall = relayout.mock.contexts[0] as PinWall;
        expect(wall.layout.count).toBeLessThanOrEqual(pinWallBudgetFor('full').cap);
        expect(wall.layout.cols * wall.layout.rows).toBeLessThan(100_000);
    });

    it('lays out for an aspect of 1 while the container has no size', () => {
        const hub = new FakeAudioHub();
        const layers = new FakeAudioHubLayers(hub);
        installFakeResizeObserver();
        const container = document.createElement('div');
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const valuesRef = { current: defaults };
        renderHook(() =>
            usePinWallScene(
                { current: container },
                {
                    hub,
                    layersReader: layers,
                    bassSource: new FakeBassSource().reader('pin-wall'),
                    analyser: undefined,
                    rhythm: asTracker(new FakeRhythmTracker()),
                    valuesRef,
                    enhanced: false,
                },
            ),
        );
        FakeRenderer.last.renderFrame(0);
        expect(FakeRenderer.last.render).toHaveBeenCalledTimes(1);
    });

    it('disposes the wall and the probe on unmount, and nothing before', () => {
        const dispose = vi.spyOn(PinWall.prototype, 'dispose');
        const { unmount, renderer } = mount();
        expect(dispose).not.toHaveBeenCalled();

        unmount();

        expect(dispose).toHaveBeenCalledTimes(1);
        expect(telemetry.unregister).toHaveBeenCalledTimes(1);
        expect(renderer.dispose).toHaveBeenCalledTimes(1);
        expect(renderer.animationLoop).toBeNull();
    });

    it('frees what it built under StrictMode, whose double mount leaves one live scene', () => {
        const dispose = vi.spyOn(PinWall.prototype, 'dispose');
        const { unmount } = mount({}, false, true);
        const built = FakeRenderer.instances.length;
        expect(built).toBeGreaterThanOrEqual(2);
        expect(dispose).toHaveBeenCalledTimes(built - 1);

        unmount();

        expect(dispose).toHaveBeenCalledTimes(built);
        expect(telemetry.unregister).toHaveBeenCalledTimes(built);
        for (const renderer of FakeRenderer.instances) expect(renderer.animationLoop).toBeNull();
    });

    describe('enhanced look', () => {
        it('reports no status and loads nothing in standard mode', async () => {
            const { onEnhancedStatus, renderer } = mount();
            await settle();
            renderer.renderFrame(0);

            expect(onEnhancedStatus).toHaveBeenCalledWith(undefined);
            expect(loaderMock.signals).toHaveLength(0);
            expect(renderer.render).toHaveBeenCalledTimes(1);
        });

        it('goes loading then ready, hands the look its context and renders through it, then off frees it', async () => {
            const { rerender, onEnhancedStatus, renderer, valuesRef } = mount({ glow: 0.2, ripples: 0.9 });
            rerender({ on: true });
            expect(onEnhancedStatus).toHaveBeenLastCalledWith('loading');
            renderer.renderFrame(0);
            expect(renderer.render).toHaveBeenCalledTimes(1);

            await settle();
            expect(onEnhancedStatus).toHaveBeenLastCalledWith('ready');
            expect(looks).toHaveLength(1);
            expect(looks[0].context).toMatchObject({
                renderer,
                tier: 'full',
                width: 800,
                height: 600,
                pixelRatio: 1,
                reducedMotion: false,
            });
            expect(looks[0].context.wall).toBeInstanceOf(PinWall);
            expect((looks[0].context.wall as PinWall).lights).toBe(looks[0].context.lights);

            const addTargets = vi.spyOn(PinWall.prototype, 'update');
            valuesRef.current = { ...valuesRef.current, glow: 0.5 };
            renderer.renderFrame(16);
            expect(addTargets.mock.calls[0][4]).toBe(looks[0]);
            expect(looks[0].update).toHaveBeenLastCalledWith(
                expect.any(Number),
                {
                    glow: 0.5,
                    ripples: 0.9,
                },
                expect.anything(),
            );
            expect(looks[0].render).toHaveBeenCalledTimes(1);
            expect(renderer.render).toHaveBeenCalledTimes(1);

            rerender({ on: false });
            expect(looks[0].dispose).toHaveBeenCalledTimes(1);
            expect(onEnhancedStatus).toHaveBeenLastCalledWith(undefined);
            renderer.renderFrame(32);
            expect(renderer.render).toHaveBeenCalledTimes(2);
        });

        it('starts loading at once when the scene is built with enhanced on, and forwards resizes to the look', async () => {
            const { onEnhancedStatus, resizes } = mount({}, true);
            expect(onEnhancedStatus).toHaveBeenLastCalledWith('loading');
            await settle();
            expect(onEnhancedStatus).toHaveBeenLastCalledWith('ready');

            resizes.resize(500, 300);
            expect(looks[0].resize).toHaveBeenCalledWith(500, 300);
        });

        it('a failed load reports error and the basic render continues', async () => {
            loaderMock.load = () => Promise.resolve({ ok: false });
            const { onEnhancedStatus, renderer } = mount({}, true);
            await settle();

            expect(onEnhancedStatus).toHaveBeenLastCalledWith('error');
            renderer.renderFrame(0);
            expect(renderer.render).toHaveBeenCalledTimes(1);
        });

        it('a look that throws on creation reports error and the basic render continues', async () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            loaderMock.load = () =>
                Promise.resolve({
                    ok: true,
                    create: () => {
                        throw new Error('no shader');
                    },
                });
            const { onEnhancedStatus, renderer } = mount({}, true);
            await settle();

            expect(onEnhancedStatus).toHaveBeenLastCalledWith('error');
            expect(warn).toHaveBeenCalled();
            renderer.renderFrame(0);
            expect(renderer.render).toHaveBeenCalledTimes(1);
        });

        it('tells a live look about a Quality change, and only a change', async () => {
            const { renderer, valuesRef } = mount({}, true);
            await settle();
            renderer.renderFrame(0);
            expect(looks[0].setTier).not.toHaveBeenCalled();

            valuesRef.current = { ...valuesRef.current, quality: 'low' };
            renderer.renderFrame(16);
            renderer.renderFrame(32);
            expect(looks[0].setTier).toHaveBeenCalledTimes(1);
            expect(looks[0].setTier).toHaveBeenLastCalledWith('low');

            valuesRef.current = { ...valuesRef.current, quality: 'high' };
            renderer.renderFrame(48);
            expect(looks[0].setTier).toHaveBeenLastCalledWith('full');
        });

        it.each(['setTier', 'addTargets', 'update', 'render'] as const)(
            'a live look that throws in %s is disposed, reports error and the basic look carries on',
            async (method) => {
                const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
                const { renderer, valuesRef, onEnhancedStatus } = mount({}, true);
                await settle();
                renderer.renderFrame(0);
                expect(renderer.render).not.toHaveBeenCalled();
                const look = looks[0];
                look[method].mockImplementation(() => {
                    throw new Error(`${method} failed`);
                });
                // setTier only runs on a tier change; addTargets only from the wall's step with live ripples.
                if (method === 'setTier') valuesRef.current = { ...valuesRef.current, quality: 'low' };
                if (method === 'addTargets')
                    vi.spyOn(PinWall.prototype, 'update').mockImplementation((_s, _d, _o, _drive, fx) => {
                        fx?.addTargets(new Float32Array(1), {} as never, 0, 0);
                    });

                renderer.renderFrame(16);

                expect(look.dispose).toHaveBeenCalledTimes(1);
                expect(onEnhancedStatus).toHaveBeenLastCalledWith('error');
                expect(warn).toHaveBeenCalled();
                // The frame that failed still draws, through the plain renderer, and so do the next ones.
                expect(renderer.render).toHaveBeenCalledTimes(1);
                renderer.renderFrame(32);
                expect(renderer.render).toHaveBeenCalledTimes(2);
                expect(look.render.mock.calls.length).toBeLessThanOrEqual(2);
                expect(look.dispose).toHaveBeenCalledTimes(1);
            },
        );

        it('a look that also throws on dispose after failing still falls back', async () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const { renderer, onEnhancedStatus, rerender } = mount({}, true);
            await settle();
            looks[0].render.mockImplementation(() => {
                throw new Error('lost context');
            });
            looks[0].dispose.mockImplementation(() => {
                throw new Error('lost context');
            });

            renderer.renderFrame(0);

            expect(onEnhancedStatus).toHaveBeenLastCalledWith('error');
            expect(warn).toHaveBeenCalledTimes(2);
            expect(renderer.render).toHaveBeenCalledTimes(1);
            // Off and on again retries with a fresh look.
            rerender({ on: false });
            rerender({ on: true });
            await settle();
            expect(looks).toHaveLength(2);
            expect(onEnhancedStatus).toHaveBeenLastCalledWith('ready');
        });

        it('a wall step that throws without a look is not swallowed', () => {
            const { renderer } = mount();
            vi.spyOn(PinWall.prototype, 'update').mockImplementation(() => {
                throw new Error('bug');
            });
            expect(() => renderer.renderFrame(0)).toThrow('bug');
        });

        it('toggling off during the load aborts it and nothing arrives late', async () => {
            let finish!: (result: unknown) => void;
            loaderMock.load = () => new Promise((resolve) => (finish = resolve));
            const { rerender, onEnhancedStatus, renderer } = mount({}, true);
            expect(loaderMock.signals[0].aborted).toBe(false);

            rerender({ on: false });
            expect(loaderMock.signals[0].aborted).toBe(true);
            finish(ready());
            await settle();

            expect(looks).toHaveLength(0);
            expect(onEnhancedStatus).toHaveBeenLastCalledWith(undefined);
            renderer.renderFrame(0);
            expect(renderer.render).toHaveBeenCalledTimes(1);
        });

        it('unmounting during the load aborts it, and unmounting with a look frees the look', async () => {
            loaderMock.load = () => new Promise(() => {});
            const pending = mount({}, true);
            pending.unmount();
            expect(loaderMock.signals[0].aborted).toBe(true);

            loaderMock.load = () => Promise.resolve(ready());
            const done = mount({}, true);
            await settle();
            done.unmount();
            expect(looks[0].dispose).toHaveBeenCalledTimes(1);
        });

        it('turning on and off many times frees every look', async () => {
            const { rerender, unmount } = mount();
            for (let i = 0; i < 4; i++) {
                rerender({ on: true });
                await settle();
                rerender({ on: false });
            }
            unmount();

            expect(looks).toHaveLength(4);
            for (const look of looks) expect(look.dispose).toHaveBeenCalledTimes(1);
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

        it('passes reduced motion to the look and dims the light of the hits', async () => {
            vi.stubGlobal('matchMedia', () => ({ matches: true }));
            const update = vi.spyOn(PinWall.prototype, 'update');
            const scene = mount({}, true);
            const { renderer, hub } = scene;
            await settle();
            expect(looks[0].context).toMatchObject({ reducedMotion: true });

            hub.snapshot.time = 1;
            renderer.renderFrame(0);
            renderer.renderFrame(16);
            const wall = looks[0].context.wall as PinWall;
            expect(update).toHaveBeenCalled();
            scene.bass.set({ gateInput: 0.3, presence: 1 });
            for (let i = 2; i < 8; i++) renderer.renderFrame(16 * i);
            expect(wall.hits.bass.light).toBeGreaterThan(0.5);
            expect(Math.max(...wall.bassLit)).toBeLessThanOrEqual(0.35);
            expect(Math.max(...wall.bassLit)).toBeGreaterThan(0.05);
        });

        describe('load timeout', () => {
            beforeEach(() => vi.useFakeTimers());
            afterEach(() => vi.useRealTimers());

            it('a stalled load reports error after the timeout and aborts the load', () => {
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
                finish(ready());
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
                    return calls === 1 ? Promise.resolve({ ok: false }) : new Promise(() => {});
                };
                const { rerender, onEnhancedStatus } = mount({}, true);
                rerender({ on: false });
                rerender({ on: true });
                await settle();

                vi.advanceTimersByTime(ENHANCED_LOAD_TIMEOUT_MS);

                expect(onEnhancedStatus).toHaveBeenLastCalledWith('error');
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
                finish(ready());
                await settle();
                read(out);

                expect(out[columns.indexOf('enhancedLoadMs')]).toBeGreaterThanOrEqual(1500);
            });
        });
    });
});
