// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { createRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioProvider } from '~/features/audio/AudioProvider';
import { RhythmProvider } from '~/features/rhythm/RhythmProvider';
import { asEngine, asTracker, FakeAudioEngine, FakeRhythmTracker } from '~/test/fakeEngines';
import { AudioHubContext } from '~/features/audio/hub/useAudioHub';
import { AudioHubLayersContext } from '~/features/audio/hub/layers/useAudioHubLayers';
import { BassSourceContext } from '~/features/audio/hub/useBassSource';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { FakeBassSource } from '~/test/fakeBassSource';
import { installFakeResizeObserver, type InstalledResizeObservers } from '~/test/fakeResizeObserver';
import { FakeRenderer } from '~/test/fakeThree';
import { asWebAudio, FakeAnalyserNode } from '~/test/fakeWebAudio';
import type { RangeControl } from '~/components/ControlPanel/controls';
import { LabCanvas } from './LabCanvas';
import { LAB_SETTING_DEFAULTS } from './core/labSettings';
import { type LabInstance, type LabPrototype, type LabSettings } from './core/labTypes';
import { LAB_TELEMETRY_COLUMNS } from './labTelemetry';
import { ReactionRig } from '~/features/visualizers/shared/reactions/rig/reactionRig';
import type { ReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import { SIGNAL_MAX_DT, SIGNAL_NEVER, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';

vi.mock('three', async (importOriginal) => {
    const { threeFakes } = await import('~/test/fakeThree');
    return { ...(await importOriginal<typeof import('three')>()), ...threeFakes };
});

// The recorder has its own spec; here only what the canvas registers and when it ticks matters.
const telemetry = vi.hoisted(() => ({ register: vi.fn(), unregister: vi.fn(), tick: vi.fn() }));
vi.mock('~/features/audio/devTelemetry', () => ({
    registerTelemetryProbe: (...args: unknown[]) => {
        telemetry.register(...args);
        return telemetry.unregister;
    },
    tickTelemetry: telemetry.tick,
}));

const SAG: RangeControl = {
    type: 'range',
    key: 'sag',
    label: 'Sag',
    section: 'Cat',
    min: 0,
    max: 2,
    step: 0.1,
    default: 0.5,
};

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
    let engine: FakeAudioEngine;
    let tracker: FakeRhythmTracker;
    let bass: FakeBassSource;

    beforeEach(() => {
        layers = new FakeAudioHubLayers(new FakeAudioHub());
        resizes = installFakeResizeObserver();
        engine = new FakeAudioEngine();
        tracker = new FakeRhythmTracker();
        bass = new FakeBassSource();
        telemetry.register.mockClear();
        telemetry.unregister.mockClear();
        telemetry.tick.mockClear();
    });

    function wrapper({ children }: { children: ReactNode }) {
        return (
            <AudioProvider engine={asEngine(engine)}>
                <RhythmProvider tracker={asTracker(tracker)}>
                    <AudioHubContext.Provider value={layers.hub}>
                        <AudioHubLayersContext.Provider value={layers}>
                            <BassSourceContext.Provider value={bass}>{children}</BassSourceContext.Provider>
                        </AudioHubLayersContext.Provider>
                    </AudioHubContext.Provider>
                </RhythmProvider>
            </AudioProvider>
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

    it('passes one reused frame with the latest slider values, without rebuilding the scene', () => {
        const instance = fakeInstance();
        const prototype: LabPrototype = { ...fakePrototype(instance), controls: [SAG] };
        const paramsRef = { current: { sag: 1 } };
        render(<LabCanvas prototype={prototype} paramsRef={paramsRef} />, { wrapper });

        FakeRenderer.last.renderFrame(0);
        const frames = vi.mocked(instance.update).mock.calls;
        expect(frames[0][2]?.params).toBe(paramsRef.current);
        paramsRef.current = { sag: 1.5 };
        FakeRenderer.last.renderFrame(16);

        expect(frames[1][2]?.params).toEqual({ sag: 1.5 });
        expect(frames[1][2]).toBe(frames[0][2]);
        expect(prototype.create).toHaveBeenCalledTimes(1);
    });

    it('passes the defaults of the controls without a paramsRef', () => {
        const instance = fakeInstance();
        render(<LabCanvas prototype={{ ...fakePrototype(instance), controls: [SAG] }} />, { wrapper });

        FakeRenderer.last.renderFrame(0);

        expect(vi.mocked(instance.update).mock.calls[0][2]?.params).toEqual({ sag: 0.5 });
    });

    it.each([60, 20])('starts a shape change when the bass drops out and returns, on real time at %d fps', (fps) => {
        engine.setAnalyser(asWebAudio<AnalyserNode>(new FakeAnalyserNode()));
        const instance = fakeInstance();
        render(<LabCanvas prototype={fakePrototype(instance)} />, { wrapper });
        const [owned] = engine.ownedEntries;
        let level = 0;
        owned.node!.getByteFrequencyData.mockImplementation((out: Uint8Array) => out.fill(level));
        const shape = () => vi.mocked(instance.update).mock.lastCall![2]!.shape;

        for (let frame = 0; frame < 45 * fps; frame++) {
            const cut = frame >= 24 * fps && frame < 32 * fps;
            level = cut ? 25 : 140;
            tracker.state.bandOnsets[0] = cut ? 0 : 1;
            FakeRenderer.last.renderFrame((frame * 1000) / fps);
            if (frame === 24 * fps) expect(shape().transitionAge).toBe(SIGNAL_NEVER);
        }

        expect(shape().cue.transitionCount).toBe(1);
        // The bass came back at 32 s and the music stopped at 45 s.
        expect(shape().transitionAge).toBeGreaterThan(11.5);
        expect(shape().transitionAge).toBeLessThan(13);
    });

    it('forgets the loudness of the old source when another one is captured', () => {
        const instance = fakeInstance();
        render(<LabCanvas prototype={fakePrototype(instance)} />, { wrapper });
        const [owned] = engine.ownedEntries;
        const capture = (level: number) => {
            act(() => engine.setAnalyser(asWebAudio<AnalyserNode>(new FakeAnalyserNode())));
            owned.node!.getByteFrequencyData.mockImplementation((out: Uint8Array) => out.fill(level));
        };
        tracker.state.bandOnsets[0] = 1;
        capture(200);
        let frame = 0;
        for (; frame < 24 * 60; frame++) FakeRenderer.last.renderFrame((frame * 1000) / 60);
        // Much quieter music: against the old loudness this would read as a breakdown.
        capture(40);
        for (; frame < 30 * 60; frame++) FakeRenderer.last.renderFrame((frame * 1000) / 60);

        expect(vi.mocked(instance.update).mock.lastCall![2]!.shape.cue.phase).toBe('groove');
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

    describe('the shared reactions', () => {
        // Mounts a concept with settings a spec can change, and plays music on it.
        function mount(settings: Partial<LabSettings> = {}) {
            const instance = fakeInstance();
            const prototype = fakePrototype(instance);
            const settingsRef = { current: { ...LAB_SETTING_DEFAULTS, ...settings } as LabSettings };
            const reactionsRef = createRef<ReactionSignals | null>() as { current: ReactionSignals | null };
            act(() => engine.setAnalyser(asWebAudio<AnalyserNode>(new FakeAnalyserNode())));
            const view = render(
                <LabCanvas prototype={prototype} settingsRef={settingsRef} reactionsRef={reactionsRef} />,
                { wrapper },
            );
            const owned = () => [...engine.ownedEntries].at(-1)!.node!;
            const last = () => {
                const [signals, dt, frame] = vi.mocked(instance.update).mock.lastCall!;
                return { signals, dt, frame: frame! };
            };
            return { instance, prototype, settingsRef, reactionsRef, owned, last, ...view };
        }
        let frame: number;
        let kicks: number;
        beforeEach(() => {
            frame = 0;
            kicks = 0;
        });

        function music(): void {
            const beat = (frame % 30) / 30;
            const hit = Math.exp(-beat * 6);
            bass.set({ kickStrength: hit, bassEnv: 0.6, presence: 0.8, gateInput: 0.02 + 0.2 * hit });
            layers.set({ kick: hit, snare: 0.5, hats: 1 - beat, high: 0.5, mid: 0.4, lead: 0.3 });
            tracker.state.bandOnsets.set([hit, 0.4, 1 - beat]);
            if (beat === 0) {
                layers.hub.fireOnset('kick');
                kicks++;
            }
        }
        function play(frames: number, node: FakeAnalyserNode): void {
            for (let i = 0; i < frames; i++) {
                music();
                node.setByteFrequencyData(Array.from({ length: 1024 }, (_, bin) => 80 + ((frame * 7 + bin) % 90)));
                FakeRenderer.last.renderFrame((frame++ * 1000) / 60);
            }
        }

        it.each([true, false])('are what a rig of its own gives for the same input (focused %s)', (focused) => {
            const { owned, last } = mount({ focused });
            const node = owned();
            const twin = new ReactionRig({
                hub: layers.hub,
                layers,
                bassSource: bass.reader('bass-ink'),
                rhythm: asTracker(tracker),
            });
            for (let i = 0; i < 240; i++) {
                const delta = frame === 0 ? 0 : 1 / 60;
                play(1, node);
                twin.step({
                    analyser: asWebAudio<AnalyserNode>(node),
                    rawDeltaSeconds: delta,
                    focused,
                    reducedMotion: false,
                    layersWanted: true,
                });
                const { reactions, shape } = last().frame;
                for (const key of [
                    'swell',
                    'shellSwell',
                    'glow',
                    'corePulse',
                    'high',
                    'mid',
                    'kickStrength',
                ] as const) {
                    expect(reactions[key], `${key} at ${i}`).toBeCloseTo(twin.signals[key], 6);
                }
                expect(reactions.kickCount).toBe(twin.signals.kickCount);
                expect(shape).toBe(reactions.shape);
            }
            expect(last().frame.reactions.swell).toBeGreaterThan(0);
            if (focused) expect(last().frame.reactions.kickCount).toBeGreaterThan(5);
        });

        it('step before the hub signals are read, once a frame', () => {
            const { owned, last } = mount();
            const order: string[] = [];
            bass.read.mockImplementation(() => void order.push('bass'));
            layers.update.mockImplementation(() => void order.push('layers'));
            layers.hub.update.mockImplementation(() => {
                order.push('hub');
                // What the last update brings is what both readers must see.
                layers.set({ lead: 0.9 });
            });
            layers.set({ lead: 0 });
            void owned();
            FakeRenderer.last.renderFrame(0);
            expect(order).toEqual(['bass', 'layers', 'hub']);
            expect(last().signals.lead).toBe(0.9);
        });

        it('follow a change of the settings on the next frame, without rebuilding the scene', () => {
            const { owned, last, prototype, settingsRef } = mount();
            play(60, owned());
            expect(last().frame.settings).toBe(settingsRef.current);
            expect(last().frame.reactions.detail[0]).toBeGreaterThan(0);
            settingsRef.current = { focused: false, intensity: 0.5 };
            play(60, owned());
            const { reactions, glint } = last().frame;
            expect(reactions.detail[0]).toBe(0);
            expect(Math.max(...Array.from(reactions.spectrum))).toBeGreaterThan(0);
            expect(glint).toBeCloseTo(0.5 * reactions.high, 9);
            expect(prototype.create).toHaveBeenCalledTimes(1);
        });

        it('scale the flash by the intensity on a copy, so it never compounds, and to nothing at 0', () => {
            const flashes = (intensity: number) => {
                frame = 0;
                layers = new FakeAudioHubLayers(new FakeAudioHub());
                const view = mount({ intensity });
                const seen: number[] = [];
                for (let i = 0; i < 90; i++) {
                    play(1, view.owned());
                    seen.push(view.last().signals.flash);
                }
                view.unmount();
                return seen;
            };
            const full = flashes(1);
            const half = flashes(0.5);
            expect(Math.max(...full)).toBeGreaterThan(0.5);
            half.forEach((value, i) => expect(value).toBeCloseTo(0.5 * full[i], 9));
            expect(Math.max(...flashes(0))).toBe(0);
        });

        it.each(['removed', 'replaced'] as const)('forget the old source when it is %s, and keep the clock', (how) => {
            const { owned, last } = mount();
            play(300, owned());
            const before = { ...last().signals };
            expect(before.kickStrength + before.bass + before.lead).toBeGreaterThan(0);
            const { kickCount } = last().frame.reactions;
            expect(kickCount).toBeGreaterThan(0);

            act(() =>
                engine.setAnalyser(how === 'removed' ? undefined : asWebAudio<AnalyserNode>(new FakeAnalyserNode())),
            );
            bass.set({ kickStrength: 0, bassEnv: 0, presence: 0, gateInput: 0 });
            layers.rest();
            tracker.state.bandOnsets.fill(0);
            FakeRenderer.last.renderFrame((frame++ * 1000) / 60);

            const { signals, frame: shown } = last();
            const { reactions } = shown;
            expect([reactions.swell, reactions.shellSwell, reactions.glow, reactions.corePulse]).toEqual([0, 0, 0, 0]);
            expect([reactions.mid, reactions.high, reactions.kickStrength, reactions.section.level]).toEqual([
                0, 0, 0, 0,
            ]);
            expect(reactions.kickCount).toBe(kickCount);
            expect(signals.sub).toBe(0);
            expect(signals.flash).toBe(0);
            expect(signals.time).toBeCloseTo(before.time + 1 / 60, 5);
            expect(signals.beatPosition).toBeGreaterThan(before.beatPosition);
            expect(kicks).toBeGreaterThan(0);
        });

        it('follow the reduced-motion preference live', () => {
            const query = { matches: false };
            vi.stubGlobal('matchMedia', () => query);
            const { owned, last } = mount();
            play(30, owned());
            expect(last().frame.reducedMotion).toBe(false);
            expect(last().frame.reactions.detail[1]).toBeGreaterThan(0);
            query.matches = true;
            play(1, owned());
            expect(last().frame.reducedMotion).toBe(true);
            expect(Array.from(last().frame.reactions.detail)).toEqual([0, 0, 0, 0]);
            vi.unstubAllGlobals();
        });

        it('are recorded by one probe while the concept is mounted, ticked after it moved', () => {
            const { owned, last, instance, reactionsRef, unmount } = mount({ intensity: 0.5 });
            telemetry.tick.mockImplementation(() => expect(instance.update).toHaveBeenCalled());
            play(100, owned());
            expect(telemetry.register).toHaveBeenCalledTimes(1);
            const [name, columns, read] = telemetry.register.mock.calls[0] as [
                string,
                readonly string[],
                (out: Float32Array) => void,
            ];
            expect(name).toBe('lab');
            expect(columns).toBe(LAB_TELEMETRY_COLUMNS);
            const out = new Float32Array(columns.length).fill(Number.NaN);
            read(out);
            const row = Object.fromEntries(columns.map((column, i) => [column, out[i]]));
            const { reactions } = last().frame;
            expect(reactionsRef.current).toBe(reactions);
            expect(row.swell).toBeCloseTo(reactions.swell, 6);
            expect(row.kicks).toBe(reactions.kickCount);
            expect(row.high).toBeCloseTo(reactions.high, 6);
            expect(row.ratio).toBeCloseTo(reactions.energy.ratio, 6);
            expect(row.focused).toBe(1);
            expect(row.flash).toBeCloseTo(last().signals.flash, 6);
            expect(out.every(Number.isFinite)).toBe(true);
            expect(telemetry.tick).toHaveBeenCalledTimes(100);
            unmount();
            expect(telemetry.unregister).toHaveBeenCalledTimes(1);
            expect(reactionsRef.current).toBeNull();
        });
    });
});
