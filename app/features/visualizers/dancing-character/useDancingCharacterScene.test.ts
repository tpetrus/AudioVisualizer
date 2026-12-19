// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { Vector3, type Group, type PerspectiveCamera } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultValues } from '~/components/ControlPanel/controls';
import { asTracker, FakeRhythmTracker } from '~/test/fakeEngines';
import { installFakeResizeObserver } from '~/test/fakeResizeObserver';
import { FakeRenderer } from '~/test/fakeThree';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { FakeBassSource } from '~/test/fakeBassSource';
import { BassBump, hubLowEnd } from '~/features/audio/hub/bassBump';
import { BassSource, type BassTracker } from '~/features/audio/hub/bassSource';
import type { BassFrame } from '~/features/audio/hub/bassTypes';
import { AudioHubLayersContext } from '~/features/audio/hub/layers/useAudioHubLayers';
import { BassSourceContext } from '~/features/audio/hub/useBassSource';
import type { RhythmTracker } from '~/features/rhythm/rhythmTracker';
import { RhythmTrackerContext } from '~/features/rhythm/rhythmTrackerContext';
import type { TimingSettings } from '~/features/audio/timingModel';
import { DANCER_BUMP } from './dancingCharacterConfig';
import { createElement, type ReactNode } from 'react';
import { asWebAudio, FakeAnalyserNode, FakeAudioContext } from '~/test/fakeWebAudio';
import { getActivePlayback, type FilePlayback } from '~/features/audio/devFileSource';
import type { DancingCharacterAssets } from './dancingCharacterAssets';
import { loadDancingCharacterAssets, disposeDancingCharacterAssets } from './dancingCharacterAssets';
import { CHARACTER_REGISTRY, DEFAULT_CHARACTER_ID, type CharacterEntry } from './characterRegistry';
import { dancingCharacterControls, type DancingCharacterSettings } from './dancingCharacterControls';
import type { DancingCharacterFrame } from './dancingCharacterScene';
import { useDancingCharacterScene, type DancingCharacterLoadStatus } from './useDancingCharacterScene';
import type { EnhancedGraphicsStatus } from '~/components/EnhancedGraphicsToggle/EnhancedGraphicsToggle';
import { getEnhancedGraphics, setEnhancedGraphics } from '~/features/settings/enhancedGraphicsStore';

// vi.mock is hoisted, so the fakes are loaded with a dynamic import inside the factory (see fakeThree.ts).
vi.mock('three', async (importOriginal) => {
    const { threeFakes } = await import('~/test/fakeThree');
    return { ...(await importOriginal<typeof import('three')>()), ...threeFakes };
});

// The loader and the character scene have their own specs; here only the hook's wiring matters.
vi.mock('./dancingCharacterAssets', () => ({
    loadDancingCharacterAssets: vi.fn(),
    disposeDancingCharacterAssets: vi.fn(),
    isAbortError: (error: unknown) => (error as { name?: string }).name === 'AbortError',
}));

// The enhanced chunk has its own spec; here only how the hook drives it matters. `factoryRuns` counts how often the
// module was evaluated (never, in standard mode) and `failImport` makes the chunk unusable (a vi.mock factory runs only
// once per module, so the failure is a getter that throws when the hook reads the export).
const enhancedMock = vi.hoisted(() => ({
    factoryRuns: 0,
    failImport: false,
    look: { apply: vi.fn(), onModelChanged: vi.fn(), resize: vi.fn(), dispose: vi.fn() },
    createEnhancedLook: vi.fn(),
}));
vi.mock('./enhanced/dancingCharacterEnhanced', () => {
    enhancedMock.factoryRuns++;
    return {
        get createEnhancedLook() {
            if (enhancedMock.failImport) throw new Error('chunk failed to load');
            return enhancedMock.createEnhancedLook;
        },
    };
});

// The page-visit flag is a module value; a spec sets what it reads.
const slowFlag = vi.hoisted(() => ({ dismissed: false }));
vi.mock('~/features/settings/frameRateMonitor', async (importOriginal) => ({
    ...(await importOriginal<typeof import('~/features/settings/frameRateMonitor')>()),
    isSlowNoticeDismissed: () => slowFlag.dismissed,
}));

const { scenes } = vi.hoisted(() => ({ scenes: [] as unknown[] }));

vi.mock('./dancingCharacterScene', () => ({
    DancingCharacterScene: class {
        // Frames are copied on the way in: the hook reuses one object, so a spy would only ever see the last values.
        readonly frames: DancingCharacterFrame[] = [];
        readonly update = vi.fn((frame: DancingCharacterFrame) => {
            this.frames.push({ ...frame });
        });
        readonly setCharacter = vi.fn(() => ({ danced: true, missing: [] as string[] }));
        readonly resize = vi.fn();
        readonly resetOrbit = vi.fn();
        readonly restartDance = vi.fn();
        readonly dispose = vi.fn();
        // What the DEV probe reads from the real scene.
        readonly timing = { timeScale: 0, phaseNudge: 0 };
        readonly timingState = { meterLocked: false };
        // What the enhanced look fits its shadow camera to.
        readonly danceBounds = { min: {}, max: {} };
        clipPhase = 0;
        readonly show = { strobe: 0.5 };
        readonly showStage = { materials: [], setDetail: vi.fn() };
        readonly setReducedMotion = vi.fn();
        constructor(
            readonly scene: unknown,
            readonly camera: unknown,
            readonly settings: unknown,
            readonly options: unknown,
        ) {
            scenes.push(this as unknown as Record<string, unknown>);
        }
    },
}));

// Reads the picture back from the GPU, which the fake renderer does not have; it has its own spec.
vi.mock('./dancingCharacterFrameLuma', async (importOriginal) => ({
    ...(await importOriginal<typeof import('./dancingCharacterFrameLuma')>()),
    FrameLuma: class {
        readonly measure = vi.fn();
        readonly dispose = vi.fn();
    },
}));

// The file playback the recording's clock reads from; a spec sets what it returns.
vi.mock('~/features/audio/devFileSource', () => ({ getActivePlayback: vi.fn() }));

// The recorder has its own spec; here only what the scene registers and when it ticks matters.
const telemetry = vi.hoisted(() => ({ register: vi.fn(), unregister: vi.fn(), tick: vi.fn() }));
vi.mock('~/features/audio/devTelemetry', () => ({
    registerTelemetryProbe: (...args: unknown[]) => {
        telemetry.register(...args);
        return telemetry.unregister;
    },
    tickTelemetry: telemetry.tick,
}));

// The bass source's own probe registers with the hook too; the scene's is the one named after the visualizer.
const probeRead = () =>
    telemetry.register.mock.calls.filter((call) => call[0] === 'dancing-character').at(-1)![2] as (
        out: Float32Array,
    ) => void;
function readProbe(width: number): Float32Array {
    const out = new Float32Array(width);
    probeRead()(out);
    return out;
}

interface FakeCharacterScene {
    frames: DancingCharacterFrame[];
    update: ReturnType<typeof vi.fn>;
    options: { reducedMotion?: boolean };
    setCharacter: ReturnType<typeof vi.fn>;
    resize: ReturnType<typeof vi.fn>;
    resetOrbit: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
    camera: PerspectiveCamera;
    settings: DancingCharacterSettings;
}
const character = (index = scenes.length - 1) => scenes[index] as unknown as FakeCharacterScene;

interface Deferred {
    resolve: (assets: DancingCharacterAssets) => void;
    reject: (error: unknown) => void;
    signal: AbortSignal;
}
const loads: Deferred[] = [];

function makeAssets(): DancingCharacterAssets {
    return { model: { name: 'model' } as unknown as Group, dances: new Map() };
}

// The bass source as it was before S6c: the frame's low end and gate input are what the scene used to read from the hub
// itself, so the specs below keep driving the scene with `hub.setBands` and `hub.setGateBass`.
class HubBackedBassSource extends FakeBassSource {
    constructor(private readonly hub: FakeAudioHub) {
        super();
        this.read.mockImplementation((target: BassFrame) => {
            Object.assign(target, this.frame);
            target.lowEnd = hubLowEnd(this.hub.snapshot.bands);
            target.gateInput = this.hub.snapshot.gateBass.pulse;
        });
    }
}

// A bass tracker the real BassSource can read: a clock the spec moves and a timing it sets.
class ClockTracker implements BassTracker {
    now = 0;
    source: AnalyserNode | undefined;
    timing: TimingSettings = { displayDelayMs: 0, userSyncOffsetMs: 0 };
    audioNow = () => this.now;
    getSource = () => this.source;
    fillTiming = (out: TimingSettings) => {
        out.displayDelayMs = this.timing.displayDelayMs;
        out.userSyncOffsetMs = this.timing.userSyncOffsetMs;
    };
}

interface Props {
    analyser: AnalyserNode | undefined;
    levelsAnalyser?: AnalyserNode | undefined;
    cameraLocked: boolean;
    reducedMotion?: boolean;
    registry?: readonly CharacterEntry[];
}

interface MountOptions {
    // Reads the real BassSource over the fake hub instead of the stand-in, with this clock.
    real?: ClockTracker;
}

function mountScene(initial: Partial<Props> = {}, { real }: MountOptions = {}) {
    const resizes = installFakeResizeObserver();
    const tracker = new FakeRhythmTracker();
    const hub = new FakeAudioHub();
    const layers = new FakeAudioHubLayers(hub);
    const bass = real ? new BassSource(hub, layers) : new HubBackedBassSource(hub);
    const trackerValue = real ? (real as unknown as RhythmTracker) : null;
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(
            RhythmTrackerContext.Provider,
            { value: trackerValue },
            createElement(
                AudioHubLayersContext.Provider,
                { value: layers },
                createElement(BassSourceContext.Provider, { value: bass }, children),
            ),
        );
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 800 });
    Object.defineProperty(container, 'clientHeight', { value: 600 });
    const containerRef = { current: container };
    const valuesRef: { current: DancingCharacterSettings } = { current: defaultValues(dancingCharacterControls) };
    const onViewChanged = vi.fn();
    const statuses: DancingCharacterLoadStatus[] = [];
    const onCharacterProblem = vi.fn();
    const onStatus = vi.fn((status: DancingCharacterLoadStatus) => statuses.push(status));
    const enhancedStatuses: (EnhancedGraphicsStatus | undefined)[] = [];
    const onEnhancedStatus = vi.fn((status: EnhancedGraphicsStatus | undefined) => enhancedStatuses.push(status));
    const onSlowFrames = vi.fn();

    const hook = renderHook(
        ({ analyser, levelsAnalyser, cameraLocked, reducedMotion, registry }: Props) =>
            useDancingCharacterScene(containerRef, {
                analyser,
                levelsAnalyser,
                rhythm: asTracker(tracker),
                valuesRef,
                cameraLocked,
                reducedMotion: reducedMotion ?? false,
                onViewChanged,
                onStatus,
                onCharacterProblem,
                registry,
                onEnhancedStatus,
                onSlowFrames,
            }),
        {
            wrapper,
            initialProps: { analyser: undefined, cameraLocked: true, reducedMotion: false, ...initial } as Props,
        },
    );

    const renderer = FakeRenderer.last;
    return {
        ...hook,
        renderer,
        tracker,
        hub,
        layers,
        bass,
        valuesRef,
        onViewChanged,
        onStatus,
        onCharacterProblem,
        statuses,
        enhancedStatuses,
        onSlowFrames,
        resizes,
        container,
    };
}

// Lets the promise callbacks the hook attached run.
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const makeEntry = (id: string): CharacterEntry => ({
    id,
    title: `Character ${id}`,
    kind: 'sourced',
    author: '',
    license: 'CC0',
    licenseVersion: '1.0',
    sourceUrl: `https://example.test/${id}`,
    modifiedNote: 'Changed.',
    urls: { model: `${id}-model.glb`, dances: `${id}-dances.glb` },
    bodyMaterialNames: [`${id}-skin`],
});
const FAKE_REGISTRY = [makeEntry(DEFAULT_CHARACTER_ID), makeEntry('robot'), makeEntry('fox')];

describe('useDancingCharacterScene', () => {
    beforeEach(() => {
        scenes.length = 0;
        loads.length = 0;
        localStorage.clear();
        setEnhancedGraphics(false);
        slowFlag.dismissed = false;
        enhancedMock.factoryRuns = 0;
        enhancedMock.failImport = false;
        enhancedMock.createEnhancedLook.mockReset();
        enhancedMock.createEnhancedLook.mockReturnValue(enhancedMock.look);
        for (const spy of Object.values(enhancedMock.look)) spy.mockReset();
        vi.mocked(loadDancingCharacterAssets).mockReset();
        vi.mocked(disposeDancingCharacterAssets).mockReset();
        vi.mocked(loadDancingCharacterAssets).mockImplementation(
            (signal) =>
                new Promise<DancingCharacterAssets>((resolve, reject) => {
                    loads.push({ resolve, reject, signal });
                }),
        );
    });

    describe('loading', () => {
        it('reports loading at setup and starts a single load', () => {
            const { statuses } = mountScene();

            expect(statuses).toEqual(['loading']);
            expect(loadDancingCharacterAssets).toHaveBeenCalledTimes(1);
        });

        it('hands the model to the scene and reports ready', async () => {
            const { statuses } = mountScene();
            const assets = makeAssets();

            loads[0].resolve(assets);
            await flush();

            expect(character().setCharacter).toHaveBeenCalledWith(
                assets.model,
                assets.dances,
                CHARACTER_REGISTRY[0].bodyMaterialNames,
            );
            expect(statuses).toEqual(['loading', 'ready']);
        });

        it('tells the scene whether the visitor prefers reduced motion', () => {
            mountScene();
            expect(character().options).toEqual({ reducedMotion: false });

            mountScene({ reducedMotion: true });
            expect(character().options).toEqual({ reducedMotion: true });
        });

        it('reports modelFailed when the model cannot be loaded', async () => {
            const { statuses } = mountScene();

            loads[0].reject(new Error('404'));
            await flush();

            expect(statuses).toEqual(['loading', 'modelFailed']);
            expect(character().setCharacter).not.toHaveBeenCalled();
        });

        it('stays silent when the load rejects with an abort error', async () => {
            const { statuses } = mountScene();

            loads[0].reject(new DOMException('aborted', 'AbortError'));
            await flush();

            expect(statuses).toEqual(['loading']);
        });

        it('stays silent when unmounted mid-load and frees assets that arrive late', async () => {
            const { statuses, unmount } = mountScene();
            const assets = makeAssets();

            unmount();
            expect(loads[0].signal.aborted).toBe(true);
            loads[0].resolve(assets);
            await flush();

            expect(disposeDancingCharacterAssets).toHaveBeenCalledWith(assets);
            expect(character().setCharacter).not.toHaveBeenCalled();
            expect(statuses).toEqual(['loading']);
        });

        it('stays silent when a failure arrives after unmount', async () => {
            const { statuses, unmount } = mountScene();

            unmount();
            loads[0].reject(new Error('late failure'));
            await flush();

            expect(statuses).toEqual(['loading']);
        });
    });

    describe('switching characters', () => {
        // Mounts with the fake registry, loads the default, and returns helpers for choosing a character.
        async function mountLoaded() {
            const mounted = mountScene({ registry: FAKE_REGISTRY });
            const first = makeAssets();
            loads[0].resolve(first);
            await flush();
            const choose = (id: string) => {
                mounted.valuesRef.current = { ...mounted.valuesRef.current, character: id };
                mounted.renderer.renderFrame(0);
            };
            return { ...mounted, first, choose };
        }

        it('loads the default character from its registry urls at mount', () => {
            mountScene({ registry: FAKE_REGISTRY });

            expect(loadDancingCharacterAssets).toHaveBeenCalledWith(expect.any(AbortSignal), FAKE_REGISTRY[0].urls);
        });

        it('loads a newly chosen character once, keeps the old model until it arrives, and then swaps', async () => {
            const { choose, onStatus } = await mountLoaded();

            choose('robot');
            choose('robot');

            expect(loadDancingCharacterAssets).toHaveBeenCalledTimes(2);
            expect(loadDancingCharacterAssets).toHaveBeenLastCalledWith(expect.any(AbortSignal), FAKE_REGISTRY[1].urls);
            expect(character().setCharacter).toHaveBeenCalledTimes(1);

            const robot = makeAssets();
            loads[1].resolve(robot);
            await flush();

            // The scene disposes the model it replaces inside setCharacter; the hook only hands over the new one.
            expect(character().setCharacter).toHaveBeenLastCalledWith(robot.model, robot.dances, ['robot-skin']);
            expect(onStatus).toHaveBeenLastCalledWith('ready');
        });

        it('ignores a stale load that arrives after a newer request, and frees its assets', async () => {
            const { choose } = await mountLoaded();

            choose('robot');
            choose('fox');
            expect(loads[1].signal.aborted).toBe(true);

            const stale = makeAssets();
            const fresh = makeAssets();
            loads[2].resolve(fresh);
            await flush();
            loads[1].resolve(stale);
            await flush();

            expect(disposeDancingCharacterAssets).toHaveBeenCalledWith(stale);
            expect(character().setCharacter).toHaveBeenCalledTimes(2);
            expect(character().setCharacter).toHaveBeenLastCalledWith(fresh.model, fresh.dances, ['fox-skin']);
        });

        it('ignores the failure of a superseded load', async () => {
            const { choose, onCharacterProblem } = await mountLoaded();

            choose('robot');
            choose('fox');
            loads[1].reject(new Error('404'));
            await flush();

            expect(onCharacterProblem).not.toHaveBeenCalledWith(expect.stringContaining('robot'));
        });

        it('on a load error names the problem, logs it and asks for the default back without retrying', async () => {
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { choose, onCharacterProblem } = await mountLoaded();

            choose('robot');
            loads[1].reject(new Error('404'));
            await flush();
            // Until the page puts the default back the control still says robot; that is not retried.
            choose('robot');

            expect(onCharacterProblem).toHaveBeenLastCalledWith(expect.stringContaining('Character robot'));
            expect(error).toHaveBeenCalledWith(expect.stringContaining('Character robot'));
            expect(loadDancingCharacterAssets).toHaveBeenCalledTimes(2);
            error.mockRestore();
        });

        it('when the new model cannot dance logs its missing bones and loads the default again', async () => {
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { choose, onCharacterProblem } = await mountLoaded();
            character().setCharacter.mockReturnValueOnce({ danced: false, missing: ['spine01', 'root'] });

            choose('robot');
            loads[1].resolve(makeAssets());
            await flush();

            expect(error).toHaveBeenCalledWith(expect.stringContaining('missing bones: spine01, root'));
            expect(onCharacterProblem).toHaveBeenLastCalledWith(expect.stringContaining('Character robot'));

            // The page restored the default in the control; that is a normal choice and loads it again.
            onCharacterProblem.mockClear();
            choose(DEFAULT_CHARACTER_ID);
            expect(loadDancingCharacterAssets).toHaveBeenCalledTimes(3);
            expect(loadDancingCharacterAssets).toHaveBeenLastCalledWith(expect.any(AbortSignal), FAKE_REGISTRY[0].urls);
            // That restoring load must not clear the message.
            expect(onCharacterProblem).not.toHaveBeenCalledWith(null);
            error.mockRestore();
        });

        it('does not reload the default after a failed switch from the default itself', async () => {
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { choose } = await mountLoaded();

            choose('robot');
            loads[1].reject(new Error('404'));
            await flush();
            choose(DEFAULT_CHARACTER_ID);

            expect(loadDancingCharacterAssets).toHaveBeenCalledTimes(2);
            error.mockRestore();
        });

        it('clears the message when another character is chosen afterwards', async () => {
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { choose, onCharacterProblem } = await mountLoaded();

            choose('robot');
            loads[1].reject(new Error('404'));
            await flush();
            choose(DEFAULT_CHARACTER_ID);
            onCharacterProblem.mockClear();
            choose('fox');

            expect(onCharacterProblem).toHaveBeenCalledWith(null);
            error.mockRestore();
        });

        it('treats a character that is not in the registry as a failure', async () => {
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { choose, onCharacterProblem } = await mountLoaded();

            choose('ghost');

            expect(onCharacterProblem).toHaveBeenLastCalledWith(expect.stringContaining('ghost'));
            expect(loadDancingCharacterAssets).toHaveBeenCalledTimes(1);
            error.mockRestore();
        });

        it('reports modelFailed when the default fails and nothing is on screen, without asking for a restore', async () => {
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { statuses, onCharacterProblem } = mountScene({ registry: FAKE_REGISTRY });

            loads[0].reject(new Error('404'));
            await flush();

            expect(statuses).toEqual(['loading', 'modelFailed']);
            expect(onCharacterProblem).not.toHaveBeenCalledWith(expect.any(String));
            error.mockRestore();
        });

        it('stays quiet when the default fails while another character is on screen', async () => {
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { choose, statuses, onCharacterProblem } = await mountLoaded();
            choose('robot');
            loads[1].resolve(makeAssets());
            await flush();

            choose(DEFAULT_CHARACTER_ID);
            loads[2].reject(new Error('404'));
            await flush();

            expect(statuses).not.toContain('modelFailed');
            expect(onCharacterProblem).not.toHaveBeenCalledWith(expect.any(String));
            expect(error).toHaveBeenCalled();
            error.mockRestore();
        });

        it('logs, but keeps the default, when it loads with no dances', async () => {
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { onCharacterProblem, statuses } = mountScene({ registry: FAKE_REGISTRY });
            character().setCharacter.mockReturnValueOnce({ danced: false, missing: [] });

            loads[0].resolve(makeAssets());
            await flush();

            expect(error).toHaveBeenCalled();
            expect(onCharacterProblem).not.toHaveBeenCalledWith(expect.any(String));
            expect(statuses).toEqual(['loading', 'ready']);
            error.mockRestore();
        });

        it('aborts the load in flight on unmount', async () => {
            const { choose, unmount } = await mountLoaded();
            choose('robot');

            unmount();

            expect(loads[1].signal.aborted).toBe(true);
        });

        it('uses the real registry by default', () => {
            mountScene();

            expect(loadDancingCharacterAssets).toHaveBeenCalledWith(
                expect.any(AbortSignal),
                CHARACTER_REGISTRY[0].urls,
            );
        });
    });

    describe('frames', () => {
        it('builds the camera and the character once, and the camera starts from the container aspect', () => {
            mountScene();

            expect(scenes).toHaveLength(1);
            expect(character().camera.fov).toBe(40);
            expect(character().camera.aspect).toBeCloseTo(800 / 600);
        });

        it('advances the rhythm phase and passes the current settings to the character each frame', () => {
            const { renderer, tracker, valuesRef } = mountScene();
            const first = character();

            renderer.renderFrame(0);
            valuesRef.current = { ...valuesRef.current, danceSpeed: 2 };
            renderer.renderFrame(16);

            expect(tracker.updatePhase).toHaveBeenCalledTimes(2);
            expect(character()).toBe(first);
            expect(scenes).toHaveLength(1);
            expect(FakeRenderer.instances).toHaveLength(1);
            expect(first.frames[0].settings.danceSpeed).toBe(1);
            expect(first.frames[1].settings.danceSpeed).toBe(2);
            expect(first.frames[1].rhythm).toBe(tracker.state);
            expect(first.frames[1].dt).toBeCloseTo(0.016);
        });

        it('passes the Dance selection to the frames and follows a change on the next frame', () => {
            const { renderer, valuesRef } = mountScene();

            renderer.renderFrame(0);
            valuesRef.current = { ...valuesRef.current, dance: 'salsa' };
            renderer.renderFrame(16);

            expect(character().frames.map((frame) => frame.danceSelection)).toEqual(['auto', 'salsa']);
        });

        it('reuses one frame object and clamps long gaps between frames', () => {
            const { renderer } = mountScene();

            renderer.renderFrame(0);
            renderer.renderFrame(5000);

            const [frame] = character().update.mock.calls[0] as [DancingCharacterFrame];
            expect(character().update.mock.calls[1][0]).toBe(frame);
            expect(character().frames[0].dt).toBe(0);
            expect(character().frames[1].dt).toBe(0.1);
            // The gate gets the gap as measured: the cap is for the animation, sync and envelopes only.
            expect(character().frames[0].gateDt).toBe(0);
            expect(character().frames[1].gateDt).toBe(5);
        });

        it('passes the camera lock to the frames as it changes', () => {
            const { renderer, rerender } = mountScene({ cameraLocked: true });

            renderer.renderFrame(0);
            rerender({ analyser: undefined, cameraLocked: false });
            renderer.renderFrame(16);

            expect(character().frames.map((frame) => frame.cameraLocked)).toEqual([true, false]);
            expect(scenes).toHaveLength(1);
        });

        it('sends zero bass without an analyser', () => {
            const { renderer } = mountScene();

            renderer.renderFrame(0);

            expect(character().frames[0].bass).toBe(0);
        });
    });

    describe('bass from the hub', () => {
        const createAnalyser = () => asWebAudio<AnalyserNode>(new FakeAnalyserNode(new FakeAudioContext()));

        it('reads the bass source once per frame and leaves the hub update to it', () => {
            const { renderer, hub, bass } = mountScene({ analyser: createAnalyser() });
            renderer.renderFrame(0);
            renderer.renderFrame(16);

            expect((bass as HubBackedBassSource).read).toHaveBeenCalledTimes(2);
            expect(hub.update).not.toHaveBeenCalled();
        });

        // AC19: at sync offset 0 the dancer hears exactly what it heard before BassSource, frame by frame.
        it('feeds the bump the same values the hub gave it before, at sync offset 0', () => {
            const clock = new ClockTracker();
            const analyser = createAnalyser();
            clock.source = analyser;
            const { renderer, hub, layers } = mountScene({ analyser }, { real: clock });
            const old = new BassBump(DANCER_BUMP);
            const kick = [0.05, 0.05, 0.3, 0.1, 0.05, 0.4, 0.05];
            for (let i = 0; i < 700; i++) {
                clock.now = 10 + i * 0.016;
                hub.setGateBass(i < 600 ? 0.05 : kick[i % kick.length], 0.5);
                hub.setBands([0.2 + (i % 5) * 0.1, 0.4, 0, 0, 0, 0]);
                renderer.renderFrame(i * 16);
                const frame = character().frames[i];
                expect(frame.bass).toBe(old.step(hub.snapshot.gateBass.pulse, frame.dt));
            }
            expect(Math.max(...character().frames.map((f) => f.bass))).toBeGreaterThan(0);
            expect(layers.update).toHaveBeenCalledTimes(700);
        });

        // AC17: the gate input follows the render time, not the newest audio.
        it('reads the gate input at the render time when a sync offset is set', () => {
            const clock = new ClockTracker();
            const analyser = createAnalyser();
            clock.source = analyser;
            clock.timing = { displayDelayMs: 0, userSyncOffsetMs: 100 };
            const { renderer, hub } = mountScene({ analyser }, { real: clock });
            const live = () => scenes[scenes.length - 1] as unknown as Record<string, unknown>;
            for (let i = 0; i <= 20; i++) {
                clock.now = 10 + i * 0.016;
                // The audio of each moment carries its own level, so a late read shows which moment it came from.
                hub.setGateBass(i * 0.01);
                renderer.renderFrame(i * 16);
            }
            live().bassGate = { open: false, score: 0, weight: 0 };
            // The render time of the last frame is 10.32 - 0.1 = 10.22: the newest level at or before it was heard at
            // 10.208 (frame 13), not the 0.2 of the newest audio.
            expect(readProbe(30)[29]).toBeCloseTo(0.13, 6);
        });

        it('rises above 0 when the gate-input bass jumps from a settled level', () => {
            const { renderer, hub } = mountScene({ analyser: createAnalyser() });
            // The followers start at 0, as BassPulse's do, so a steady level needs a few seconds to settle.
            hub.setGateBass(0.05);
            for (let t = 0; t < 600; t++) renderer.renderFrame(t * 16);
            hub.setGateBass(0.2);
            renderer.renderFrame(600 * 16);
            renderer.renderFrame(601 * 16);

            const bass = character().frames.map((frame) => frame.bass);
            expect(Math.max(...bass.slice(560, 600))).toBeLessThan(0.01);
            expect(bass[601]).toBeGreaterThan(0);
        });

        it('ignores the bands, the low end included: only the gate-input bass feeds the gate', () => {
            const { renderer, hub } = mountScene({ analyser: createAnalyser() });
            // A silent gate-input bass under a loud low end and loud bands, which jump: the gate hears silence.
            hub.setGateBass(0, 5);
            hub.setBands([0.3, 0.3, 0.3, 0.3, 0.3, 0.3]);
            for (let t = 0; t < 20; t++) renderer.renderFrame(t * 16);
            hub.setBands([1, 1, 1, 1, 1, 1]);
            renderer.renderFrame(20 * 16);

            expect(character().frames[20].bass).toBe(0);
        });

        it('reads 0 for a silent hub', () => {
            const { renderer } = mountScene({ analyser: createAnalyser() });
            renderer.renderFrame(0);
            renderer.renderFrame(16);

            expect(character().frames.map((frame) => frame.bass)).toEqual([0, 0]);
        });

        it('stays 0 with no source even when the hub is loud', () => {
            const { renderer, hub } = mountScene();
            hub.setBands([1, 1, 1, 1, 1, 1]);
            hub.setGateBass(0.5);
            renderer.renderFrame(0);
            renderer.renderFrame(16);

            expect(character().frames.map((frame) => frame.bass)).toEqual([0, 0]);
        });

        it('starts the envelope afresh for a new source and drops to 0 when the source goes away', () => {
            const { renderer, hub, rerender } = mountScene({ analyser: createAnalyser() });
            hub.setGateBass(0.05);
            for (let t = 0; t < 10; t++) renderer.renderFrame(t * 16);
            hub.setGateBass(0.2);
            renderer.renderFrame(160);
            renderer.renderFrame(176);
            expect(character().frames[11].bass).toBeGreaterThan(0);

            // A fresh envelope seeds from the first audible level, so the loud bass is not a bump.
            rerender({ analyser: createAnalyser(), cameraLocked: true });
            renderer.renderFrame(192);
            expect(character().frames[12].bass).toBe(0);

            rerender({ analyser: undefined, cameraLocked: true });
            renderer.renderFrame(208);
            expect(character().frames[13].bass).toBe(0);
        });

        it('creates no filter and no analyser of its own', () => {
            const context = new FakeAudioContext();
            const filters = vi.spyOn(context, 'createBiquadFilter');
            const analysers = vi.spyOn(context, 'createAnalyser');
            const analyser = asWebAudio<AnalyserNode>(new FakeAnalyserNode(context));

            const { renderer } = mountScene({ analyser });
            renderer.renderFrame(0);
            renderer.renderFrame(16);

            expect(filters).not.toHaveBeenCalled();
            expect(analysers).not.toHaveBeenCalled();
        });

        it('restarts the dance for each new source, but not when the source goes away', () => {
            const first = createAnalyser();
            const { renderer, rerender } = mountScene({ analyser: first });
            renderer.renderFrame(0);
            renderer.renderFrame(16);
            const scene = scenes[scenes.length - 1] as unknown as { restartDance: ReturnType<typeof vi.fn> };
            expect(scene.restartDance).toHaveBeenCalledTimes(1);

            rerender({ analyser: createAnalyser(), cameraLocked: true });
            renderer.renderFrame(32);
            expect(scene.restartDance).toHaveBeenCalledTimes(2);

            rerender({ analyser: undefined, cameraLocked: true });
            renderer.renderFrame(48);
            expect(scene.restartDance).toHaveBeenCalledTimes(2);
        });
    });

    describe('intensity', () => {
        // A node whose spectrum is loud everywhere.
        const loudNode = (): AnalyserNode => {
            const node = new FakeAnalyserNode(new FakeAudioContext());
            node.getByteFrequencyData.mockImplementation((target: Uint8Array) => target.fill(220));
            return asWebAudio<AnalyserNode>(node);
        };
        // The frames hold the one live signal, so a spec reads it after the frames it is about.
        const signal = () => character().frames.at(-1)!.intensity!;
        const play = (renderer: FakeRenderer, from: number, seconds: number): number => {
            const end = from + seconds * 1000;
            for (let t = from; t < end; t += 20) renderer.renderFrame(t);
            return end;
        };

        it('reads its own analyser and the bass source, and counts a drop after a bass cut', () => {
            const levelsAnalyser = loudNode();
            const { renderer, bass } = mountScene({ analyser: loudNode(), levelsAnalyser });
            const fake = bass as FakeBassSource;
            fake.set({ presence: 1, kickOnset: 1 });
            let t = play(renderer, 0, 6);
            expect(signal().level).toBeGreaterThan(0.3);
            expect(levelsAnalyser.getByteFrequencyData).toHaveBeenCalled();

            fake.set({ presence: 0, kickOnset: 0 });
            t = play(renderer, t, 4);
            expect(signal().dropCount).toBe(0);
            fake.set({ presence: 1, kickOnset: 1 });
            play(renderer, t, 0.02);
            expect(signal().dropCount).toBe(1);
            expect(signal().dropAge).toBeLessThan(0.05);
        });

        it('forgets a bass cut and a running drop over a gap such as a hidden tab', () => {
            const { renderer, bass } = mountScene({ analyser: loudNode(), levelsAnalyser: loudNode() });
            const fake = bass as FakeBassSource;
            fake.set({ presence: 1, kickOnset: 1 });
            let t = play(renderer, 0, 6);
            fake.set({ presence: 0, kickOnset: 0 });
            t = play(renderer, t, 4);
            fake.set({ presence: 1, kickOnset: 1 });
            renderer.renderFrame(t + 60_000);
            expect(signal().dropCount).toBe(0);

            t = play(renderer, t + 60_020, 6);
            fake.set({ presence: 0, kickOnset: 0 });
            t = play(renderer, t, 4);
            fake.set({ presence: 1, kickOnset: 1 });
            t = play(renderer, t, 1);
            expect(signal().dropAge).toBeLessThan(2);
            renderer.renderFrame(t + 60_000);
            expect(signal().dropAge).toBe(Infinity);
        });

        it('starts afresh for a new source and eases to rest without one', () => {
            const { renderer, rerender, bass } = mountScene({ analyser: loudNode(), levelsAnalyser: loudNode() });
            const fake = bass as FakeBassSource;
            fake.set({ presence: 1 });
            let t = play(renderer, 0, 6);
            fake.set({ presence: 0 });
            t = play(renderer, t, 4);
            // The new source's first kick comes out of the old one's bass cut, and must not read as its drop.
            rerender({ analyser: loudNode(), levelsAnalyser: loudNode(), cameraLocked: true });
            fake.set({ presence: 1, kickOnset: 1 });
            t = play(renderer, t, 1);
            expect(signal().dropCount).toBe(0);

            rerender({ analyser: undefined, levelsAnalyser: undefined, cameraLocked: true });
            play(renderer, t, 4);
            expect(signal().level).toBe(0);
        });
    });

    describe('reduced motion while the page is open', () => {
        afterEach(() => {
            vi.unstubAllGlobals();
        });

        it('follows the preference live and stops listening on teardown', () => {
            const listeners = new Set<(event: { matches: boolean }) => void>();
            vi.stubGlobal('matchMedia', () => ({
                matches: false,
                addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) =>
                    listeners.add(listener),
                removeEventListener: (_type: string, listener: (event: { matches: boolean }) => void) =>
                    listeners.delete(listener),
            }));
            const { unmount } = mountScene({ reducedMotion: false });
            const scene = scenes.at(-1) as { setReducedMotion: ReturnType<typeof vi.fn> };
            for (const listener of listeners) listener({ matches: true });
            expect(scene.setReducedMotion).toHaveBeenLastCalledWith(true);
            for (const listener of listeners) listener({ matches: false });
            expect(scene.setReducedMotion).toHaveBeenLastCalledWith(false);
            unmount();
            expect(listeners.size).toBe(0);
        });
    });

    it("builds the show's hidden shaders once a character is in, before reporting ready", async () => {
        const { renderer, statuses } = mountScene();
        expect(renderer.compile).not.toHaveBeenCalled();
        loads[0].resolve(makeAssets());
        await flush();
        expect(renderer.compile).toHaveBeenCalledTimes(1);
        expect(statuses.at(-1)).toBe('ready');
    });

    describe('telemetry probe', () => {
        beforeEach(() => {
            telemetry.register.mockClear();
            telemetry.unregister.mockClear();
            telemetry.tick.mockClear();
        });

        it('registers the bass gate columns', () => {
            mountScene();

            expect(telemetry.register).toHaveBeenCalledWith(
                'dancing-character',
                expect.arrayContaining(['in', 'out', 'gateOpen', 'gateScore', 'gateWeight', 'tempoLocked']),
                expect.any(Function),
            );
        });

        it('registers the tempo columns after the gate columns, in the contract order', () => {
            mountScene();

            expect(telemetry.register.mock.calls.at(-1)![1]).toEqual([
                'in',
                'out',
                'gateOpen',
                'gateScore',
                'gateWeight',
                'tempoLocked',
                'bpm',
                'rawBeatBpm',
                'rawTempoBpm',
                'heldTempoBpm',
                'tempoConfidence',
                'meterConfidence',
                'beatsPerBar',
                'beatPhase',
                'barPhase',
                'beatCount',
                'songChanges',
                'gridEpoch',
                'timeScale',
                'phaseNudge',
                'meterLocked',
                'clipPhase',
                'bumpCount',
                'kickPhaseOffset',
                'rivalBpm',
                'gridMoves',
                'octaveHolds',
                'barVetoes',
                'lowEnd',
                'gateBass',
                'beatsPerLoop',
                'placedKicks',
                'phaseOnsets',
                'sceneBuiltAt',
                'modelParsedAt',
                'showLevel',
                'showPhase',
                'showDropCount',
                'showStrobe',
                'frameLuma',
                ...Array.from({ length: 12 }, (_, i) => `luma${i}`),
            ]);
        });

        describe('the placement, phase onset and load-time columns', () => {
            const NOW_SECONDS = 100;
            let position = 0;
            let playing = true;

            let clock: ReturnType<typeof vi.spyOn>;

            beforeEach(() => {
                position = 12;
                playing = true;
                vi.mocked(getActivePlayback).mockImplementation(() =>
                    playing ? ({ position: () => position } as unknown as FilePlayback) : undefined,
                );
                clock = vi.spyOn(performance, 'now').mockReturnValue(NOW_SECONDS * 1000);
            });

            afterEach(() => {
                vi.mocked(getActivePlayback).mockReset();
                clock.mockRestore();
            });

            it('reads the placed kicks from the gate and the phase onsets from the tracker', () => {
                const { renderer, tracker } = mountScene();
                renderer.renderFrame(0);
                const scene = scenes[scenes.length - 1] as unknown as Record<string, unknown>;
                scene.bassGate = { open: false, score: 0, weight: 0, placedKickCount: 3 };
                Object.assign(tracker, { phaseOnsets: 9 });

                const out = readProbe(35);

                expect(out[31]).toBe(3);
                expect(out[32]).toBe(9);
            });

            // The mocked scene has no gate; the probe needs one to read.
            const withGate = () => {
                (scenes[scenes.length - 1] as unknown as Record<string, unknown>).bassGate = {
                    open: false,
                    score: 0,
                    weight: 0,
                };
            };

            it('puts the scene build on the recording clock, before the track started when it was built earlier', () => {
                const { renderer } = mountScene();
                // Built at page time 100 s; this row is read 2.5 s later, 12 s into the track: built 9.5 s into it.
                clock.mockReturnValue((NOW_SECONDS + 2.5) * 1000);
                renderer.renderFrame(0);
                withGate();

                const out = readProbe(35);

                expect(out[33]).toBeCloseTo(12 - 2.5, 6);
                // No model has arrived yet.
                expect(out[34]).toBeNaN();
            });

            it('marks when the model finished parsing, on the same clock', async () => {
                const { renderer } = mountScene();
                clock.mockReturnValue((NOW_SECONDS + 1) * 1000);
                loads[0].resolve(makeAssets());
                await flush();
                clock.mockReturnValue((NOW_SECONDS + 4) * 1000);
                renderer.renderFrame(0);
                withGate();

                const out = readProbe(35);

                // Parsed 1 s after the scene was built and 3 s before this row, which is 12 s into the track.
                expect(out[34]).toBeCloseTo(12 - 3, 6);
                expect(out[33]).toBeCloseTo(12 - 4, 6);
            });

            it('uses the audio context clock when no file is playing, and NaN with no source at all', () => {
                const analyser = asWebAudio<AnalyserNode>(new FakeAnalyserNode(new FakeAudioContext()));
                const { renderer } = mountScene({ analyser });
                playing = false;
                renderer.renderFrame(0);
                withGate();
                (analyser.context as unknown as { currentTime: number }).currentTime = 30;

                expect(readProbe(35)[33]).toBeCloseTo(30, 6);

                const { renderer: bare } = mountScene();
                bare.renderFrame(0);
                withGate();
                expect(readProbe(35)[33]).toBeNaN();
            });
        });

        it('reads the beats one loop of the clip spans from the timing', () => {
            const { renderer } = mountScene();
            renderer.renderFrame(0);
            const scene = scenes[scenes.length - 1] as unknown as Record<string, unknown>;
            scene.timing = { timeScale: 1, phaseNudge: 0, beatsPerLoop: 16 };
            scene.timingState = { meterLocked: false };
            scene.bassGate = { open: false, score: 0, weight: 0, bumpCount: 0, kickOffset: 0 };
            expect(readProbe(31)[30]).toBe(16);
        });

        it('reads the tempo columns, with zeros for the analyzer values when there is no analyzer', () => {
            const { renderer, tracker } = mountScene();
            renderer.renderFrame(0);
            const scene = scenes[scenes.length - 1] as unknown as Record<string, unknown>;
            scene.timing = { timeScale: 1.25, phaseNudge: -0.01 };
            scene.timingState = { meterLocked: true };
            scene.clipPhase = 0.75;
            scene.bassGate = { open: false, score: 0, weight: 0, bumpCount: 7, kickOffset: -0.25 };
            Object.assign(tracker.state, {
                bpm: 120,
                tempoConfidence: 0.5,
                meterConfidence: 0.25,
                beatsPerBar: 4,
                beatPhase: 0.5,
                barPhase: 0.125,
                beatCount: 9,
                songChangeCount: 2,
            });

            const out = Array.from(readProbe(29));

            expect(out.slice(6)).toEqual(
                [120, 0, 0, 0, 0.5, 0.25, 4, 0.5, 0.125, 9, 2, 0, 1.25, -0.01, 1, 0.75, 7, -0.25, 0, 0, 0, 0, 0].map(
                    Math.fround,
                ),
            );
        });

        it('reads the analyzer values and writes NaN for undefined phases and an unmeasured kick', () => {
            const { renderer, tracker } = mountScene();
            renderer.renderFrame(0);
            Object.assign(tracker, {
                analysis: {
                    rawBeatBpm: 121,
                    rawTempoBpm: 60.5,
                    heldTempoBpm: 120,
                    gridEpoch: 3,
                    rivalBpm: 93.5,
                    beat: { phaseShiftCount: 4 },
                    tempo: { octaveHoldCount: 5, barVetoCount: 6 },
                },
            });
            const scene = scenes[scenes.length - 1] as unknown as Record<string, unknown>;
            scene.bassGate = { open: false, score: 0, weight: 0, bumpCount: 0, kickOffset: NaN };

            const out = readProbe(29);

            expect([out[7], out[8], out[9], out[17], out[24], out[25], out[26], out[27]]).toEqual([
                121, 60.5, 120, 3, 93.5, 4, 5, 6,
            ]);
            // beatsPerBar, beatPhase and barPhase are undefined in a fresh state.
            expect([out[12], out[13], out[14], out[23]].every(Number.isNaN)).toBe(true);
        });

        it('reads the gate input from the frame and the rest from the character, and ticks in seconds', () => {
            const analyser = asWebAudio<AnalyserNode>(new FakeAnalyserNode(new FakeAudioContext()));
            const { renderer, hub } = mountScene({ analyser });
            renderer.renderFrame(0);
            const scene = scenes[scenes.length - 1] as unknown as Record<string, unknown>;
            scene.gateOutput = 0.4;
            scene.gateTempoLocked = true;
            scene.bassGate = { open: true, score: 3, weight: 0.5 };
            hub.setBands([0.75, 0.5, 0, 0, 0, 0]);

            renderer.renderFrame(16);
            renderer.renderFrame(32);

            // The probe's `in` is the frame's bass, the gate's input, so recordings still replay through the gate.
            const frames = character().frames;
            expect(readProbe(6)[0]).toBe(Math.fround(frames[frames.length - 1].bass));
            expect(Array.from(readProbe(6)).slice(1)).toEqual([0.4, 1, 3, 0.5, 1].map(Math.fround));
            expect(telemetry.tick).toHaveBeenLastCalledWith(0.016);
        });

        it('records the hub low end, the louder of the two low bands, as the last column and 0 with no source', () => {
            const analyser = asWebAudio<AnalyserNode>(new FakeAnalyserNode(new FakeAudioContext()));
            const { renderer, hub } = mountScene({ analyser });
            renderer.renderFrame(0);
            const live = scenes[scenes.length - 1] as unknown as Record<string, unknown>;
            live.bassGate = { open: false, score: 0, weight: 0 };
            hub.setBands([0.25, 0.5, 0, 0, 0, 0]);
            renderer.renderFrame(16);

            expect(readProbe(29)[28]).toBe(0.5);

            hub.setBands([0.75, 0.5, 0, 0, 0, 0]);
            renderer.renderFrame(32);

            expect(readProbe(29)[28]).toBe(0.75);

            const silent = mountScene();
            silent.renderer.renderFrame(16);
            const quiet = scenes[scenes.length - 1] as unknown as Record<string, unknown>;
            quiet.bassGate = { open: false, score: 0, weight: 0 };

            expect(readProbe(29)[28]).toBe(0);
        });

        it('records the gate-input bass before the envelope as the column after it, and 0 with no source', () => {
            const analyser = asWebAudio<AnalyserNode>(new FakeAnalyserNode(new FakeAudioContext()));
            const { renderer, hub } = mountScene({ analyser });
            renderer.renderFrame(0);
            const live = scenes[scenes.length - 1] as unknown as Record<string, unknown>;
            live.bassGate = { open: false, score: 0, weight: 0 };
            hub.setGateBass(0.125);
            renderer.renderFrame(16);

            expect(readProbe(30)[29]).toBe(0.125);

            const silent = mountScene();
            silent.renderer.renderFrame(16);
            const quiet = scenes[scenes.length - 1] as unknown as Record<string, unknown>;
            quiet.bassGate = { open: false, score: 0, weight: 0 };

            expect(readProbe(30)[29]).toBe(0);
        });

        it('still gives bass above 0 after a jump in the gate-input bass', () => {
            const analyser = asWebAudio<AnalyserNode>(new FakeAnalyserNode(new FakeAudioContext()));
            const { renderer, hub } = mountScene({ analyser });
            hub.setGateBass(0.05);
            for (let i = 0; i < 30; i++) renderer.renderFrame(i * 16);
            hub.setGateBass(0.2);
            renderer.renderFrame(31 * 16);
            renderer.renderFrame(32 * 16);

            const frames = character().frames;
            expect(frames[frames.length - 1].bass).toBeGreaterThan(0);
        });

        it('reads closed and unlocked as zeros', () => {
            const { renderer } = mountScene();
            const scene = scenes[scenes.length - 1] as unknown as Record<string, unknown>;
            scene.gateOutput = 0;
            scene.gateTempoLocked = false;
            scene.bassGate = { open: false, score: 0, weight: 0 };

            renderer.renderFrame(16);

            expect(Array.from(readProbe(6))).toEqual([0, 0, 0, 0, 0, 0]);
        });

        it('unregisters when the scene is torn down', () => {
            const { unmount } = mountScene();

            unmount();

            // The scene's probe (useBassSource registers none since S10 retired the per-reader backing column).
            expect(telemetry.unregister).toHaveBeenCalledTimes(1);
        });
    });

    describe('view and lifecycle', () => {
        it('resets the orbit view and the character azimuth together', () => {
            const { result, renderer } = mountScene();
            renderer.renderFrame(0);
            const camera = character().camera;
            const start = camera.position.clone();
            camera.position.set(start.x + 5, start.y, start.z);

            result.current.resetView();

            expect(camera.position.distanceTo(start)).toBeLessThan(1e-9);
            expect(character().resetOrbit).toHaveBeenCalledTimes(1);
        });

        it('resets the camera to its starting pose and reports an unchanged view when the lock comes back', () => {
            const { renderer, rerender, onViewChanged } = mountScene({ cameraLocked: false });
            renderer.renderFrame(0);
            const camera = character().camera;
            // The orbit view remembered the camera where it was built; the mocked character scene never placed it.
            const start = camera.position.clone();
            // Zooming needs a distance to change, so move the camera away first, then zoom to report a moved view.
            camera.position.set(0, 0, 10);
            renderer.domElement.dispatchEvent(
                new WheelEvent('wheel', { deltaY: 1000, bubbles: true, cancelable: true }),
            );
            expect(onViewChanged).toHaveBeenLastCalledWith(true);

            rerender({ analyser: undefined, cameraLocked: true });
            renderer.renderFrame(16);

            expect(camera.position.distanceTo(start)).toBeLessThan(1e-9);
            expect(character().resetOrbit).toHaveBeenCalledTimes(1);
            expect(onViewChanged).toHaveBeenLastCalledWith(false);
        });

        it('does not reset the camera while it stays locked or when it is unlocked', () => {
            const { renderer, rerender } = mountScene({ cameraLocked: true });

            renderer.renderFrame(0);
            renderer.renderFrame(16);
            rerender({ analyser: undefined, cameraLocked: false });
            renderer.renderFrame(32);
            renderer.renderFrame(48);

            expect(character().resetOrbit).not.toHaveBeenCalled();
        });

        it('reports a moved view once the unlocked camera is scrolled', () => {
            const { renderer, onViewChanged } = mountScene({ cameraLocked: false });
            renderer.renderFrame(0);
            // The character scene is mocked, so nothing has placed the camera; zooming needs a distance to change.
            character().camera.position.set(0, 0, 10);

            renderer.domElement.dispatchEvent(
                new WheelEvent('wheel', { deltaY: 1000, bubbles: true, cancelable: true }),
            );

            expect(onViewChanged).toHaveBeenCalledWith(true);
        });

        it('resetView does nothing while there is no container to build a scene in', () => {
            const { result } = renderHook(() =>
                useDancingCharacterScene(
                    { current: null },
                    {
                        analyser: undefined,
                        levelsAnalyser: undefined,
                        rhythm: asTracker(new FakeRhythmTracker()),
                        valuesRef: { current: defaultValues(dancingCharacterControls) },
                        cameraLocked: true,
                        reducedMotion: false,
                        onViewChanged: vi.fn(),
                        onStatus: vi.fn(),
                        onCharacterProblem: vi.fn(),
                    },
                ),
            );

            expect(() => result.current.resetView()).not.toThrow();
        });

        it('forwards container resizes to the character', () => {
            const { resizes } = mountScene();

            resizes.resize(400, 300);

            expect(character().resize).toHaveBeenCalledTimes(1);
        });

        it('disposes the character and the renderer on unmount', () => {
            const { renderer, unmount, container } = mountScene();

            unmount();

            expect(character().dispose).toHaveBeenCalledTimes(1);
            expect(renderer.dispose).toHaveBeenCalledTimes(1);
            expect(renderer.forceContextLoss).toHaveBeenCalledTimes(1);
            expect(container.contains(renderer.domElement)).toBe(false);
        });
    });

    describe('enhanced graphics', () => {
        const enableEnhanced = () => act(() => setEnhancedGraphics(true));
        const lastContext = () => enhancedMock.createEnhancedLook.mock.calls.at(-1)![0];
        // Drives `count` frames of `dtMs` each on the fake loop after time `from`; returns the new time.
        const runFrames = (renderer: FakeRenderer, count: number, dtMs: number, from = 0) => {
            for (let i = 1; i <= count; i++) renderer.renderFrame(from + i * dtMs);
            return from + count * dtMs;
        };

        it('stays exactly standard when the preference is off: no import, no monitor, no antialiasing', () => {
            const { renderer, enhancedStatuses, onSlowFrames } = mountScene();
            runFrames(renderer, 200, 100);

            expect(renderer.parameters).toEqual({ antialias: false });
            expect(enhancedMock.factoryRuns).toBe(0);
            expect(enhancedMock.createEnhancedLook).not.toHaveBeenCalled();
            expect(enhancedStatuses).toEqual([undefined]);
            expect(onSlowFrames).not.toHaveBeenCalled();
        });

        it('rebuilds with antialiasing when the preference turns on, and keeps the camera pose', () => {
            mountScene();
            const first = character(0).camera;
            first.position.set(1, 2, 3);
            first.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), 0.5);
            const quaternion = first.quaternion.clone();

            enableEnhanced();

            expect(scenes).toHaveLength(2);
            expect(FakeRenderer.last.parameters).toEqual({ antialias: true });
            const second = character(1).camera;
            expect(second.position.toArray()).toEqual([1, 2, 3]);
            expect(second.quaternion.angleTo(quaternion)).toBeLessThan(1e-6);
        });

        it('does not move the camera on a first build', () => {
            mountScene();
            expect(character(0).camera.position.toArray()).toEqual([0, 0, 0]);
        });

        it('builds the look with the scene context, applies it, and reports loading first', async () => {
            setEnhancedGraphics(true);
            const { renderer, enhancedStatuses } = mountScene();
            expect(enhancedStatuses).toEqual(['loading']);
            await flush();

            expect(lastContext()).toMatchObject({ renderer, signal: expect.any(AbortSignal) });
            expect(lastContext().scene).toBeDefined();
            expect(enhancedMock.look.apply).toHaveBeenCalledTimes(1);
            expect(enhancedMock.look.onModelChanged).not.toHaveBeenCalled();
            lastContext().onStatus('ready');
            expect(enhancedStatuses).toEqual(['loading', 'ready']);
        });

        it('tells the look about a model loaded before it arrived', async () => {
            setEnhancedGraphics(true);
            mountScene();
            const first = makeAssets();
            loads[0].resolve(first);
            // The model's promise settles first; the chunk's follows.
            await flush();

            expect(enhancedMock.look.onModelChanged).toHaveBeenCalledTimes(1);
            expect(enhancedMock.look.onModelChanged).toHaveBeenCalledWith(
                first.model,
                expect.objectContaining({ min: {}, max: {} }),
            );
        });

        it('tells the look about a model that arrives after it, and about every later character', async () => {
            setEnhancedGraphics(true);
            const { valuesRef, renderer } = mountScene({ registry: FAKE_REGISTRY });
            await flush();
            const first = makeAssets();
            loads[0].resolve(first);
            await flush();
            expect(enhancedMock.look.onModelChanged).toHaveBeenCalledTimes(1);
            expect(enhancedMock.look.onModelChanged).toHaveBeenLastCalledWith(
                first.model,
                expect.objectContaining({ min: {}, max: {} }),
            );

            valuesRef.current = { ...valuesRef.current, character: 'robot' };
            renderer.renderFrame(0);
            const robot = makeAssets();
            loads[1].resolve(robot);
            await flush();

            expect(enhancedMock.look.onModelChanged).toHaveBeenCalledTimes(2);
            expect(enhancedMock.look.onModelChanged).toHaveBeenLastCalledWith(
                robot.model,
                expect.objectContaining({ min: {}, max: {} }),
            );
        });

        it('resizes the look with the scene and disposes it with the scene', async () => {
            setEnhancedGraphics(true);
            const { resizes, unmount } = mountScene();
            await flush();

            resizes.resize(400, 300);
            expect(enhancedMock.look.resize).toHaveBeenCalledTimes(1);

            unmount();
            expect(enhancedMock.look.dispose).toHaveBeenCalledTimes(1);
        });

        it('resizes and renders fine before the look has arrived', () => {
            setEnhancedGraphics(true);
            const { resizes, renderer } = mountScene();

            expect(() => {
                resizes.resize(400, 300);
                renderer.renderFrame(0);
            }).not.toThrow();
            expect(enhancedMock.look.resize).not.toHaveBeenCalled();
        });

        it('keeps the standard scene, warns once and reports error when the chunk fails to load', async () => {
            enhancedMock.failImport = true;
            setEnhancedGraphics(true);
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const { renderer, enhancedStatuses, unmount } = mountScene();
            await flush();

            expect(warn).toHaveBeenCalledTimes(1);
            expect(enhancedStatuses).toEqual(['loading', 'error']);
            expect(enhancedMock.createEnhancedLook).not.toHaveBeenCalled();
            expect(getEnhancedGraphics()).toBe(true);
            expect(localStorage.getItem('audioVisualizer.enhancedGraphics')).toBe('true');
            // The standard scene keeps rendering.
            expect(() => renderer.renderFrame(16)).not.toThrow();
            expect(character().update).toHaveBeenCalled();
            expect(() => unmount()).not.toThrow();
            warn.mockRestore();
        });

        it('falls back the same way when applying the look throws, freeing what it built', async () => {
            enhancedMock.look.apply.mockImplementation(() => {
                throw new Error('shader failed');
            });
            setEnhancedGraphics(true);
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const { enhancedStatuses } = mountScene();
            await flush();

            expect(warn).toHaveBeenCalledTimes(1);
            expect(enhancedStatuses).toEqual(['loading', 'error']);
            expect(enhancedMock.look.dispose).toHaveBeenCalledTimes(1);
            expect(getEnhancedGraphics()).toBe(true);
            warn.mockRestore();
        });

        it('does not apply a look whose chunk resolves after the scene was torn down', async () => {
            setEnhancedGraphics(true);
            const { unmount, enhancedStatuses } = mountScene();

            unmount();
            await flush();

            expect(enhancedMock.createEnhancedLook).not.toHaveBeenCalled();
            expect(enhancedStatuses).toEqual(['loading']);
        });

        it('says nothing when the chunk fails after the scene was torn down', async () => {
            enhancedMock.failImport = true;
            setEnhancedGraphics(true);
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const { unmount, enhancedStatuses } = mountScene();

            unmount();
            await flush();

            expect(warn).not.toHaveBeenCalled();
            expect(enhancedStatuses).toEqual(['loading']);
            warn.mockRestore();
        });

        it('reports slow frames once after the warm-up and a full window', () => {
            setEnhancedGraphics(true);
            const { renderer, onSlowFrames } = mountScene();

            // 10 fps: 4 s of warm-up, then 5 s of window.
            runFrames(renderer, 200, 100);

            expect(onSlowFrames).toHaveBeenCalledTimes(1);
        });

        it('does not report fast frames', () => {
            setEnhancedGraphics(true);
            const { renderer, onSlowFrames } = mountScene();

            runFrames(renderer, 2000, 16);

            expect(onSlowFrames).not.toHaveBeenCalled();
        });

        it('does not report once the notice was dismissed', () => {
            slowFlag.dismissed = true;
            setEnhancedGraphics(true);
            const { renderer, onSlowFrames } = mountScene();

            runFrames(renderer, 200, 100);

            expect(onSlowFrames).not.toHaveBeenCalled();
        });

        it('does not count hidden frames', () => {
            setEnhancedGraphics(true);
            const { renderer, onSlowFrames } = mountScene();
            const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

            runFrames(renderer, 200, 100);

            expect(onSlowFrames).not.toHaveBeenCalled();
            hidden.mockRestore();
        });

        it('starts the measurement over on every look status change', async () => {
            setEnhancedGraphics(true);
            const { renderer, onSlowFrames } = mountScene();
            await flush();

            // 8 s in, just short of the first report; a status change then restarts the warm-up.
            let time = runFrames(renderer, 80, 100);
            lastContext().onStatus('ready');
            time = runFrames(renderer, 60, 100, time);
            expect(onSlowFrames).not.toHaveBeenCalled();

            runFrames(renderer, 100, 100, time);
            expect(onSlowFrames).toHaveBeenCalledTimes(1);
        });

        it('starts a new monitor on a rebuild', () => {
            setEnhancedGraphics(true);
            const { renderer, onSlowFrames } = mountScene();
            runFrames(renderer, 80, 100);

            act(() => setEnhancedGraphics(false));
            act(() => setEnhancedGraphics(true));
            runFrames(FakeRenderer.last, 80, 100);

            expect(onSlowFrames).not.toHaveBeenCalled();
        });
    });
});
