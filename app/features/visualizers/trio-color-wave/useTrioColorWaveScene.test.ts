// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { ACESFilmicToneMapping, Color, type Mesh, type PerspectiveCamera, type Scene } from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultValues } from '~/components/ControlPanel/controls';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { FakeBassSource } from '~/test/fakeBassSource';
import { installFakeResizeObserver } from '~/test/fakeResizeObserver';
import { FakeRenderer } from '~/test/fakeThree';
import { asWebAudio, FakeAnalyserNode, FakeAudioContext } from '~/test/fakeWebAudio';
import { BANDS, BASE_HEIGHT, FLAG_DISTANCE, FLAG_WIDTH, SHEET_SPACING } from './trioColorWaveConfig';
import { TRIO_TIP_TINT_BASE } from './trioFocused';
import { trioAllControls, type TrioAllControlValues } from './trioLookControls';
import { useTrioColorWaveScene } from './useTrioColorWaveScene';

// vi.mock is hoisted, so the fakes are loaded with a dynamic import inside the factory (see fakeThree.ts).
vi.mock('three', async (importOriginal) => {
    const { threeFakes } = await import('~/test/fakeThree');
    return { ...(await importOriginal<typeof import('three')>()), ...threeFakes };
});

// The recorder has its own spec; here only what the scene registers and when it ticks matters.
const telemetry = vi.hoisted(() => ({ register: vi.fn(), unregister: vi.fn(), tick: vi.fn() }));
vi.mock('~/features/audio/devTelemetry', () => ({
    registerTelemetryProbe: (...args: unknown[]) => {
        telemetry.register(...args);
        return telemetry.unregister;
    },
    tickTelemetry: telemetry.tick,
}));

const probeRead = () => telemetry.register.mock.calls.at(-1)![2] as (out: Float32Array) => void;
function readProbe(width: number): Float32Array {
    const out = new Float32Array(width);
    probeRead()(out);
    return out;
}

function createAnalyser() {
    const context = new FakeAudioContext();
    const analyser = new FakeAnalyserNode(context);
    return { context, analyser, node: asWebAudio<AnalyserNode>(analyser) };
}

interface Props {
    analyser: AnalyserNode | undefined;
    cameraLocked: boolean;
}

// The specs outside "focused mode" drive the full-spectrum path; focused mode has its own block.
function mountScene(initial: Partial<Props> = {}, { focused = false }: { focused?: boolean } = {}) {
    installFakeResizeObserver();
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 800 });
    Object.defineProperty(container, 'clientHeight', { value: 600 });
    const containerRef = { current: container };
    const valuesRef: { current: TrioAllControlValues } = {
        current: { ...defaultValues(trioAllControls), focused },
    };
    const onViewChanged = vi.fn();
    const layers = new FakeAudioHubLayers();
    const bass = new FakeBassSource();

    const hook = renderHook(
        ({ analyser, cameraLocked }: Props) =>
            useTrioColorWaveScene(containerRef, {
                analyser,
                valuesRef,
                layersReader: layers,
                bassSource: bass.reader('trio-color-wave'),
                cameraLocked,
                onViewChanged,
            }),
        { initialProps: { analyser: undefined, cameraLocked: true, ...initial } as Props },
    );

    const renderer = FakeRenderer.last;
    const frame = (time = 16) => renderer.renderFrame(time);
    frame(0);
    const [scene, camera] = renderer.render.mock.calls[0] as unknown as [Scene, PerspectiveCamera];
    // Sheets in the order of BANDS: highs (front), mids, bass (back).
    const sheets = () => scene.children.filter((child): child is Mesh => (child as Mesh).isMesh);

    return { ...hook, renderer, scene, camera, sheets, frame, valuesRef, onViewChanged, container, layers, bass };
}

function heightsOf(sheet: Mesh): ArrayLike<number> {
    return sheet.geometry.getAttribute('instanceHeight').array;
}

// The front row is the one that follows the spectrum directly, so it is the first to rise.
function tallestBar(sheet: Mesh): number {
    return Math.max(...Array.from(heightsOf(sheet)));
}

function scroll(element: HTMLElement, deltaY: number): void {
    element.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
}

describe('useTrioColorWaveScene', () => {
    describe('building the scene', () => {
        it('sets up a black, tone-mapped scene with one sheet per band and a distant narrow camera', () => {
            const { renderer, scene, camera, sheets, container } = mountScene();

            expect(container.contains(renderer.domElement)).toBe(true);
            expect(renderer.toneMapping).toBe(ACESFilmicToneMapping);
            expect((scene.background as Color).getHex()).toBe(0x000000);
            expect(sheets()).toHaveLength(BANDS.length);
            expect(camera.fov).toBe(10);
            expect(camera.position.z).toBe(3800);
        });

        it('centers the sheets and stacks them back to front, shifted by the Move sliders', () => {
            const { sheets, frame, valuesRef } = mountScene();
            const centerX = (-(FLAG_WIDTH - 1) * FLAG_DISTANCE) / 2;
            sheets().forEach((sheet, index) => {
                expect(sheet.position.x).toBeCloseTo(centerX);
                expect(sheet.position.y).toBe(BASE_HEIGHT);
                expect(sheet.position.z).toBeCloseTo(-index * SHEET_SPACING);
            });

            valuesRef.current = { ...valuesRef.current, moveX: 100, moveY: -20 };
            frame(16);

            sheets().forEach((sheet) => {
                expect(sheet.position.x).toBeCloseTo(centerX + 100);
                expect(sheet.position.y).toBe(BASE_HEIGHT - 20);
            });
        });
    });

    describe('audio', () => {
        it('has no analysers and flat bars while no source is bound', () => {
            const { sheets, frame } = mountScene();

            frame(16);

            sheets().forEach((sheet) => expect(tallestBar(sheet)).toBe(0));
        });

        it("gives each sheet its own analyser tapped from the source, with that band's window", () => {
            const { context, analyser, node } = createAnalyser();
            mountScene({ analyser: node });

            expect(context.createdAnalysers).toHaveLength(BANDS.length);
            context.createdAnalysers.forEach((tap, index) => {
                expect(tap.fftSize).toBe(BANDS[index].fftSize);
                expect(tap.minDecibels).toBe(BANDS[index].minDecibels);
                expect(tap.maxDecibels).toBe(-20);
                expect(analyser.connect).toHaveBeenCalledWith(tap);
            });
        });

        it('binds once however many frames run', () => {
            const { context, node } = createAnalyser();
            const { frame } = mountScene({ analyser: node });

            frame(16);
            frame(32);

            expect(context.createdAnalysers).toHaveLength(BANDS.length);
        });

        it('raises the bars from the spectrum, never smoothing a band less than its minimum', () => {
            const { context, node } = createAnalyser();
            const { sheets, frame } = mountScene({ analyser: node });
            context.createdAnalysers.forEach((tap) => tap.setByteFrequencyData(255));

            frame(16);
            frame(32);

            sheets().forEach((sheet) => expect(tallestBar(sheet)).toBeGreaterThan(0));
            // Smoothing control defaults to 0.5: highs are held to 0.75, bass to 0.4 (below the control, so 0.5 wins).
            expect(context.createdAnalysers.map((tap) => tap.smoothingTimeConstant)).toEqual([0.75, 0.5, 0.5]);
        });

        it('rebinds when the analyser changes, releasing the previous taps', () => {
            const first = createAnalyser();
            const second = createAnalyser();
            const { rerender, frame } = mountScene({ analyser: first.node });

            rerender({ analyser: second.node, cameraLocked: true });
            frame(16);

            first.context.createdAnalysers.forEach((tap) => {
                expect(first.analyser.disconnect).toHaveBeenCalledWith(tap);
                expect(tap.disconnect).toHaveBeenCalled();
            });
            expect(second.context.createdAnalysers).toHaveLength(BANDS.length);
        });

        it('keeps drawing when the source goes away, without rebinding or releasing the taps', () => {
            const { context, analyser, node } = createAnalyser();
            const { rerender, frame, renderer } = mountScene({ analyser: node });

            rerender({ analyser: undefined, cameraLocked: true });
            frame(16);

            expect(renderer.render).toHaveBeenCalledTimes(2);
            expect(context.createdAnalysers).toHaveLength(BANDS.length);
            expect(analyser.disconnect).not.toHaveBeenCalled();
        });
    });

    describe('focused mode', () => {
        function loud() {
            const { context, node } = createAnalyser();
            const mounted = mountScene({ analyser: node }, { focused: true });
            context.createdAnalysers.forEach((tap) => tap.setByteFrequencyData(255));
            return mounted;
        }
        const tipTintOf = (sheet: Mesh) =>
            (sheet.material as unknown as { uniforms: { tipTint: { value: number } } }).uniforms.tipTint.value;

        it('is on by default', () => {
            expect(defaultValues(trioAllControls).focused).toBe(true);
        });

        it('keeps every bar flat with the layers at rest, however loud the spectrum', () => {
            const { sheets, frame, layers } = loud();
            for (let i = 1; i <= 10; i++) frame(16 * i);

            expect(layers.update).toHaveBeenCalled();
            sheets().forEach((sheet) => expect(tallestBar(sheet)).toBe(0));
        });

        it('raises only the sheet whose layer stands out: the bass sheet on the bassline', () => {
            const { sheets, frame, bass: bassSource } = loud();
            bassSource.set({ bassEnv: 1 });
            for (let i = 1; i <= 10; i++) frame(16 * i);

            const [highs, mids, bass] = sheets();
            expect(tallestBar(bass)).toBeGreaterThan(0);
            expect(tallestBar(mids)).toBe(0);
            expect(tallestBar(highs)).toBe(0);
        });

        it('raises the highs on the hats and the mids on the snare', () => {
            const { sheets, frame, layers } = loud();
            layers.set({ hats: 1, snare: 1 });
            for (let i = 1; i <= 10; i++) frame(16 * i);

            const [highs, mids, bass] = sheets();
            expect(tallestBar(highs)).toBeGreaterThan(0);
            expect(tallestBar(mids)).toBeGreaterThan(0);
            expect(tallestBar(bass)).toBe(0);
        });

        it('tints the tips with the brightness, and Focused off restores the plain tint and the full spectrum', () => {
            const { sheets, frame, layers, valuesRef } = loud();
            layers.set({ brightness: 1 });
            for (let i = 1; i <= 60; i++) frame(16 * i);
            sheets().forEach((sheet) => expect(tipTintOf(sheet)).toBeGreaterThan(TRIO_TIP_TINT_BASE + 0.2));

            valuesRef.current = { ...valuesRef.current, focused: false };
            layers.update.mockClear();
            frame(16 * 61);
            frame(16 * 62);
            expect(layers.update).not.toHaveBeenCalled();
            sheets().forEach((sheet) => {
                expect(tipTintOf(sheet)).toBe(TRIO_TIP_TINT_BASE);
                expect(tallestBar(sheet)).toBeGreaterThan(0);
            });
        });
    });

    describe('camera controls', () => {
        it('starts locked, unlocks on the next frame and reports a moved view', () => {
            const { renderer, camera, rerender, frame, onViewChanged } = mountScene();
            scroll(renderer.domElement, 1000);
            expect(camera.position.z).toBe(3800);

            rerender({ analyser: undefined, cameraLocked: false });
            frame(16);
            scroll(renderer.domElement, 1000);

            expect(camera.position.z).toBeGreaterThan(3800);
            expect(onViewChanged).toHaveBeenCalledWith(true);
        });

        it('resetView puts the camera back and reports an unchanged view', () => {
            const { renderer, camera, result, onViewChanged } = mountScene({ cameraLocked: false });
            scroll(renderer.domElement, 1000);
            expect(onViewChanged).toHaveBeenLastCalledWith(true);

            result.current.resetView();

            expect(camera.position.z).toBeCloseTo(3800);
            expect(onViewChanged).toHaveBeenLastCalledWith(false);
        });

        it('resetView does nothing while there is no container to build a scene in', () => {
            const { result } = renderHook(() =>
                useTrioColorWaveScene(
                    { current: null },
                    {
                        analyser: undefined,
                        valuesRef: { current: defaultValues(trioAllControls) },
                        layersReader: new FakeAudioHubLayers(),
                        bassSource: new FakeBassSource().reader('trio-color-wave'),
                        cameraLocked: true,
                        onViewChanged: vi.fn(),
                    },
                ),
            );

            expect(() => result.current.resetView()).not.toThrow();
        });

        it('returns the same resetView on every render', () => {
            const { result, rerender } = mountScene();
            const first = result.current.resetView;

            rerender({ analyser: undefined, cameraLocked: true });

            expect(result.current.resetView).toBe(first);
        });
    });

    describe('telemetry probe', () => {
        beforeEach(() => {
            telemetry.register.mockClear();
            telemetry.unregister.mockClear();
            telemetry.tick.mockClear();
        });

        it('registers the bass sheet columns and reads zeros before a source is bound', () => {
            mountScene();

            expect(telemetry.register).toHaveBeenCalledWith(
                'trio-color-wave',
                ['in', 'peak', 'out', 'focused', 'shown'],
                expect.any(Function),
            );
            expect(Array.from(readProbe(5))).toEqual([0, 0, 0, 0, 0]);
        });

        it('reads the bass sheet levels and ticks with the frame time in seconds', () => {
            const { context, node } = createAnalyser();
            const { frame } = mountScene({ analyser: node });
            // The sheets tap the source in band order, so the last analyser belongs to the bass sheet.
            context.createdAnalysers[2].setByteFrequencyData(200);

            frame(16);
            frame(40);

            const [level, peak, balanced, focused, shown] = readProbe(5);
            expect(level).toBeGreaterThan(0);
            expect(peak).toBeGreaterThanOrEqual(level);
            expect(balanced).toBeGreaterThan(0);
            // Not focused: what is shown is the balanced level itself.
            expect(focused).toBe(0);
            expect(shown).toBe(balanced);
            expect(telemetry.tick).toHaveBeenLastCalledWith(0.024);
        });

        it('reports the gated level while focused', () => {
            const { context, node } = createAnalyser();
            const { frame, bass } = mountScene({ analyser: node }, { focused: true });
            context.createdAnalysers[2].setByteFrequencyData(200);
            bass.set({ bassEnv: 0.5 });

            frame(16);
            frame(40);

            const [, , balanced, focused, shown] = readProbe(5);
            expect(focused).toBe(1);
            expect(shown).toBeCloseTo(balanced * 0.5, 5);
        });

        it('unregisters when the scene is torn down', () => {
            const { unmount } = mountScene();

            unmount();

            expect(telemetry.unregister).toHaveBeenCalledTimes(1);
        });
    });

    describe('unmount', () => {
        it('frees the renderer, the sheets, their taps and the controls', () => {
            const { context, analyser, node } = createAnalyser();
            const { unmount, renderer, scene, sheets, camera } = mountScene({ analyser: node, cameraLocked: false });
            const before = sheets();
            expect(before).toHaveLength(BANDS.length);

            unmount();

            expect(renderer.dispose).toHaveBeenCalledTimes(1);
            expect(renderer.forceContextLoss).toHaveBeenCalledTimes(1);
            expect(scene.children).toHaveLength(0);
            context.createdAnalysers.forEach((tap) => {
                expect(analyser.disconnect).toHaveBeenCalledWith(tap);
                expect(tap.disconnect).toHaveBeenCalled();
            });
            // The orbit controls stop listening, so late input cannot move the camera of a dead scene.
            scroll(renderer.domElement, 1000);
            expect(camera.position.z).toBe(3800);
        });

        it('unmounts cleanly when no analyser was ever bound', () => {
            const { unmount, renderer } = mountScene();

            expect(() => unmount()).not.toThrow();
            expect(renderer.dispose).toHaveBeenCalledTimes(1);
        });
    });
});
