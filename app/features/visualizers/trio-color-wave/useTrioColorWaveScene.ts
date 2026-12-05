import { type RefObject, useCallback, useRef } from 'react';
import * as THREE from 'three';
import { BANDS } from './trioColorWaveConfig';
import { TrioColorWaveSheet } from './trioColorWaveSheet';
import { stepTrioGates, stepTrioTipTint, TRIO_TIP_TINT_BASE } from './trioFocused';
import { createBassFrame, type BassSourceReader } from '~/features/audio/hub/bassTypes';
import type { AudioHubLayersReader } from '~/features/audio/hub/layers/types';
import type { TrioAllControlValues } from './trioLookControls';
import { isHardwareForced, resolveTrioLookMode } from './trioLookMode';
import type { CreateTrioEnhancedLook, ReducedMotionSource, TrioEnhancedLook } from './enhanced/trioEnhancedTypes';
import type { EnhancedGraphicsStatus } from '~/components/EnhancedGraphicsToggle/EnhancedGraphicsToggle';
import { getEnhancedGraphics, subscribeEnhancedGraphics } from '~/features/settings/enhancedGraphicsStore';
import type { RhythmTracker } from '~/features/rhythm/rhythmTracker';
import { isSoftwareRenderer } from '~/lib/three/renderBudget';
import { useLatestRef } from '~/hooks/useLatestRef';
import { useThreeScene } from '~/hooks/useThreeScene';
import { registerTelemetryProbe, tickTelemetry } from '~/features/audio/devTelemetry';
import { createOrbitView } from '~/lib/three/orbitView';

// A narrow field of view from far away flattens the perspective, so the sheets read like a 2D stack.
const CAMERA_FOV = 10;
const CAMERA_DISTANCE = 3800;

// How long the enhanced look takes to fade in over the standard one, and back out again.
const FADE_SECONDS = 0.25;
// The longest frame time one fade step may use. The first frames through the look compile its shaders and can take a
// few hundred milliseconds on a real GPU, which would otherwise finish the whole fade in one step.
const MAX_FADE_STEP_SECONDS = 0.1;

interface EnhancedLookModule {
    createTrioEnhancedLook: CreateTrioEnhancedLook;
}

// The only place that names the lazy chunk, so Vite splits it out and standard mode never fetches it.
const loadDefaultLook = (): Promise<EnhancedLookModule> => import('./enhanced/trioEnhancedLook');

// Standard: the plain sheets. Loading: the chunk is on its way. Enhanced: the look is live (mixing in, or fully on).
// Fading-out: the look is live but mixing out; turning the preference back on reuses it.
type LookState = 'standard' | 'loading' | 'enhanced' | 'fading-out';

interface TrioColorWaveSceneOptions {
    analyser: AnalyserNode | undefined;
    // The whole trio table (standard and Look keys); the standard path only reads its own keys.
    valuesRef: { readonly current: TrioAllControlValues };
    // The app-wide tracker. The standard path ignores it; the enhanced look reads beats and kick onsets from it.
    rhythm?: RhythmTracker;
    // The hub's focused layers (acquired by the page): what the bars' heights follow while the Focused control is on.
    layersReader: AudioHubLayersReader;
    // The bass source, read once per frame while Focused is on, for the bass sheet's bassline and kick.
    bassSource: BassSourceReader;
    // Called when the enhanced look's progress changes (never per frame): undefined while standard.
    onEnhancedStatus?: (status: EnhancedGraphicsStatus | undefined) => void;
    // A test seam for the lazy chunk; the page never passes it.
    loadEnhancedLook?: () => Promise<EnhancedLookModule>;
    // Locked means the picture can't be dragged, rotated or zoomed.
    cameraLocked: boolean;
    onViewChanged: (changed: boolean) => void;
}

// Three sheets of pencil bars, one per band: highs in front, then mids, then bass at the back.
export function useTrioColorWaveScene(
    containerRef: RefObject<HTMLElement | null>,
    {
        analyser,
        valuesRef,
        rhythm,
        layersReader,
        bassSource,
        onEnhancedStatus,
        loadEnhancedLook = loadDefaultLook,
        cameraLocked,
        onViewChanged,
    }: TrioColorWaveSceneOptions,
): { resetView: () => void } {
    // The scene is built once; it reads these through refs so it always sees the current values.
    const analyserRef = useLatestRef(analyser);
    const cameraLockedRef = useLatestRef(cameraLocked);
    const onViewChangedRef = useLatestRef(onViewChanged);
    const onEnhancedStatusRef = useLatestRef(onEnhancedStatus);
    const loadEnhancedLookRef = useLatestRef(loadEnhancedLook);
    const resetViewRef = useRef<() => void>(() => {});

    useThreeScene(containerRef, ({ scene, renderer, size }) => {
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        scene.background = new THREE.Color(0x000000);

        const sheets = BANDS.map((band, index) => new TrioColorWaveSheet(band, index, BANDS.length));
        sheets.forEach((sheet) => scene.add(sheet.flags.mesh));

        const camera = new THREE.PerspectiveCamera(CAMERA_FOV, size.width / size.height, 1, 5000);
        // Straight in front of the middle of the sheets, so the view is symmetrical and the bottom edge of the screen is
        // at the same height all the way across.
        camera.position.set(0, 0, CAMERA_DISTANCE);

        const orbit = createOrbitView(camera, renderer.domElement, {
            locked: cameraLockedRef.current,
            onViewChanged: (changed) => onViewChangedRef.current(changed),
        });
        resetViewRef.current = orbit.reset;

        let boundAnalyser: AnalyserNode | undefined;
        // Focused mode: each sheet's gate (BANDS order) and the tips' tint, preallocated.
        const gates = new Float32Array(BANDS.length);
        // One frame, filled in place each animation frame.
        const bassFrame = createBassFrame();
        let tipTint = TRIO_TIP_TINT_BASE;

        // DEV only: the bass sheet is the last one, at the back.
        let unregisterProbe: (() => void) | undefined;
        if (import.meta.env.DEV) {
            const bassSheet = sheets[sheets.length - 1];
            // `shown` is the level after the focused gate (the reaction column), `focused` 1 or 0.
            const columns = ['in', 'peak', 'out', 'focused', 'shown'];
            unregisterProbe = registerTelemetryProbe('trio-color-wave', columns, (out) => {
                out[0] = bassSheet.frameLevel;
                out[1] = bassSheet.peak;
                out[2] = bassSheet.balancedLevel;
                out[3] = valuesRef.current.focused ? 1 : 0;
                out[4] = bassSheet.shownLevel;
            });
        }

        // The enhanced look is switched on and off inside this one scene (no rebuild, so the camera and the sheets stay),
        // driven by the preference store. None of it lives in React state or in the useThreeScene deps.
        const software = isSoftwareRenderer(renderer) && !isHardwareForced();
        const reducedMotion: ReducedMotionSource =
            typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)')
                : { matches: false };
        let state: LookState = 'standard';
        let look: TrioEnhancedLook | undefined;
        let mix = 0;
        let mixTarget = 0;
        let currentSize = size;
        // After a failure the status stays 'error' until the preference is turned off, so the next toggle retries.
        let failed = false;
        let contextLost = false;
        let lastDeltaSeconds = 0;
        let reported: EnhancedGraphicsStatus | undefined;
        let load: { cancelled: boolean } | undefined;

        const report = (status: EnhancedGraphicsStatus | undefined) => {
            if (status === reported) return;
            reported = status;
            onEnhancedStatusRef.current?.(status);
        };

        // For reports made from a promise callback, where nobody could catch a throw: it is logged instead.
        const reportSafely = (status: EnhancedGraphicsStatus | undefined) => {
            try {
                report(status);
            } catch (error) {
                console.error('The enhanced graphics status callback threw.', error);
            }
        };

        const cancelLoad = () => {
            if (load) load.cancelled = true;
            load = undefined;
        };

        const releaseLook = () => {
            look?.dispose();
            look = undefined;
            mix = 0;
            mixTarget = 0;
        };

        const startLoad = () => {
            const token = { cancelled: false };
            load = token;
            state = 'loading';
            report('loading');
            const fail = (error: unknown) => {
                if (token.cancelled) return;
                console.warn('Trio enhanced look failed to load; using the standard look.', error);
                load = undefined;
                releaseLook();
                state = 'standard';
                failed = true;
                reportSafely('error');
            };
            // A loader that throws before returning a promise is a failed load like any other.
            let loading: Promise<EnhancedLookModule>;
            try {
                loading = loadEnhancedLookRef.current();
            } catch (error) {
                fail(error);
                return;
            }
            // Only loading the chunk and building the look can fail the load. Both the success and the failure are
            // handled in the same step as the one that observed them, and the status callback is called outside of
            // any failure path, so a callback that throws is never mistaken for a failed load.
            loading.then((module) => {
                // Switched off (or torn down) while the chunk was loading: it is never used.
                if (token.cancelled) return;
                load = undefined;
                try {
                    look = module.createTrioEnhancedLook({
                        renderer,
                        scene,
                        camera,
                        sheets: sheets.map((sheet) => sheet.flags),
                        size: currentSize,
                        valuesRef,
                        rhythm,
                        reducedMotion,
                    });
                    look.setMix(0);
                } catch (error) {
                    fail(error);
                    return;
                }
                mix = 0;
                mixTarget = 1;
                state = 'enhanced';
                reportSafely('ready');
            }, fail);
        };

        const reconcile = () => {
            if (contextLost) return;
            const mode = resolveTrioLookMode(getEnhancedGraphics(), software);
            if (mode === 'enhanced') {
                if (state === 'standard' && !failed) {
                    startLoad();
                } else if (state === 'fading-out') {
                    // Back on before the fade finished: ramp up again on the same look.
                    state = 'enhanced';
                    mixTarget = 1;
                    report('ready');
                }
                return;
            }
            failed = false;
            if (state === 'loading') {
                cancelLoad();
                state = 'standard';
            } else if (state === 'enhanced') {
                state = 'fading-out';
                mixTarget = 0;
            }
            report(undefined);
        };

        const onContextLost = () => {
            contextLost = true;
            cancelLoad();
            releaseLook();
            state = 'standard';
            report(undefined);
        };
        // The context coming back clears the flag and reconciles, so a preference that is still on loads a look again
        // instead of staying standard until the page is reloaded.
        const onContextRestored = () => {
            contextLost = false;
            reconcile();
        };
        renderer.domElement.addEventListener('webglcontextlost', onContextLost);
        renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);
        const unsubscribe = subscribeEnhancedGraphics(reconcile);
        reconcile();

        return {
            camera,

            update: (_time, delta) => {
                lastDeltaSeconds = delta / 1000;
                const values = valuesRef.current;
                orbit.setLocked(cameraLockedRef.current);

                // A new source: keep the scene and give each sheet a fresh analyser tapped from it.
                const source = analyserRef.current;
                if (source && source !== boundAnalyser) {
                    sheets.forEach((sheet) => sheet.connect(source));
                    boundAnalyser = source;
                }

                // Focused: the bars stand only as tall as their band's layer, and the tips drift with the brightness. Off:
                // the full spectrum as before, with the mesh's own tint.
                if (values.focused) {
                    layersReader.update();
                    // Filled in place; every field describes the render time (the sync offset included).
                    bassSource.read(bassFrame);
                    stepTrioGates(layersReader.layers, bassFrame, gates);
                    tipTint = stepTrioTipTint(tipTint, layersReader.layers.brightness, delta / 1000);
                } else {
                    gates.fill(1);
                    tipTint = TRIO_TIP_TINT_BASE;
                }
                // An indexed loop, not forEach: forEach would create a closure every frame.
                for (let index = 0; index < sheets.length; index++) {
                    const sheet = sheets[index];
                    sheet.place(values.moveX, values.moveY);
                    sheet.update(values, gates[index]);
                    sheet.setTipTint(tipTint);
                }

                if (look && mix !== mixTarget) {
                    const step = Math.min(lastDeltaSeconds, MAX_FADE_STEP_SECONDS) / FADE_SECONDS;
                    mix = mixTarget > mix ? Math.min(mixTarget, mix + step) : Math.max(mixTarget, mix - step);
                    look.setMix(mix);
                }
                // Checked outside the step above: a look turned off before its fade-in moved is already at 0, so no
                // step runs, and it must still be released rather than left drawing while standard is reported.
                if (state === 'fading-out' && mix === 0) {
                    releaseLook();
                    state = 'standard';
                }

                if (import.meta.env.DEV) {
                    tickTelemetry(delta / 1000);
                }
            },

            // The loop calls this with no arguments, so the frame time comes from the last update.
            render: () => {
                if (look) {
                    look.render(lastDeltaSeconds);
                } else {
                    renderer.render(scene, camera);
                }
            },

            resize: (next) => {
                currentSize = next;
                look?.setSize(next);
            },

            dispose: () => {
                unsubscribe();
                cancelLoad();
                renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
                renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
                // The look puts the standard meshes back, so it goes before the sheets are disposed.
                releaseLook();
                report(undefined);
                orbit.dispose();
                sheets.forEach((sheet) => sheet.dispose());
                unregisterProbe?.();
            },
        };
    });

    const resetView = useCallback(() => resetViewRef.current(), []);
    return { resetView };
}
