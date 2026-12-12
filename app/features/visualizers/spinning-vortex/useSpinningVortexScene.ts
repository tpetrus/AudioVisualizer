import { type RefObject, useEffect, useRef } from 'react';
import { registerTelemetryProbe, tickTelemetry } from '~/features/audio/devTelemetry';
import type { AudioHubLayersReader } from '~/features/audio/hub/layers/types';
import type { AudioHubReader } from '~/features/audio/hub/types';
import { HubSignalReader } from '~/features/visualizers/hub-signals/hubSignals';
import { SIGNAL_MAX_DT } from '~/features/visualizers/hub-signals/hubSignalTypes';
import type { EnhancedGraphicsStatus } from '~/components/EnhancedGraphicsToggle/EnhancedGraphicsToggle';
import { FrameRateMonitor, isSlowNoticeDismissed, SLOW_FRAME_OPTIONS } from '~/features/settings/frameRateMonitor';
import { useLatestRef } from '~/hooks/useLatestRef';
import { useThreeScene } from '~/hooks/useThreeScene';
import { isSoftwareRenderer } from '~/lib/three/renderBudget';
import type { SpinningVortexEnhancedLookApi } from './enhanced/spinningVortexEnhancedTypes';
import { loadSpinningVortexEnhanced } from './enhanced/loadSpinningVortexEnhanced';
import type { SpinningVortexEnhancedControlValues } from './spinningVortexControls';
import { resolveTier } from './spinningVortexBudget';
import { createSpinningVortexValues, mapSpinningVortexSignals } from './spinningVortexSignals';
import { SpinningVortexView, type SpinningVortexSettings } from './spinningVortexView';

// The same cap useThreeScene puts on the renderer's pixel ratio, so the march target is sized like the canvas.
const MAX_PIXEL_RATIO = 2;

// The toggle's setter before the scene exists and after it is gone.
const noop = () => {};

interface SpinningVortexSceneOptions {
    // The app-wide audio hub: a stable instance, so the scene reads its snapshot without a ref.
    hub: AudioHubReader;
    // The layer reader the hub signals read; updating it also updates the hub.
    layersReader: AudioHubLayersReader;
    // Read every frame, so a control change never rebuilds the scene. The superset of the standard values: the Enhanced
    // controls are only read while the enhanced look is active.
    valuesRef: { readonly current: SpinningVortexEnhancedControlValues };
    // The visitor's enhanced-graphics choice. Changing it never rebuilds the scene: the look is added or removed.
    enhanced: boolean;
    // The enhanced look's progress, undefined in standard mode. It changes a few times per toggle, never per frame.
    onEnhancedStatus?: (status: EnhancedGraphicsStatus | undefined) => void;
    // Called once per warm-up cycle when the enhanced look has been running slowly; never in standard mode.
    onSlowFrames?: () => void;
}

// The Spinning Vortex rendered into `containerRef`. There is no orbit view: the camera is part of the picture (the
// shader flies it), so the page has no camera controls.
export function useSpinningVortexScene(
    containerRef: RefObject<HTMLElement | null>,
    { hub, layersReader, valuesRef, enhanced, onEnhancedStatus, onSlowFrames }: SpinningVortexSceneOptions,
): void {
    // The scene is built once; it reads these through refs so it always sees the current values.
    const enhancedRef = useLatestRef(enhanced);
    const onEnhancedStatusRef = useLatestRef(onEnhancedStatus);
    const onSlowFramesRef = useLatestRef(onSlowFrames);
    // Set by the scene: adds or removes the enhanced look without rebuilding anything.
    const setEnhancedRef = useRef<(on: boolean) => void>(noop);

    // On mount this runs before the scene exists (a no-op), and the scene applies the current value itself when it is
    // built; afterwards this follows the toggle.
    useEffect(() => {
        setEnhancedRef.current(enhanced);
    }, [enhanced]);

    useThreeScene(containerRef, ({ renderer, size, signal }) => {
        const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
        const isSoftware = isSoftwareRenderer(renderer);
        const view = new SpinningVortexView(renderer, {
            width: size.width,
            height: size.height,
            pixelRatio,
            tier: resolveTier(valuesRef.current.quality, isSoftware),
        });
        const reader = new HubSignalReader();
        // Filled in place each frame from the control values.
        const settings: SpinningVortexSettings = { speed: 1, brightness: 1, glow: 1 };
        const fxFrame = { dt: 0, flash: 0 };
        const fxSettings = { bloom: 0 };

        // The enhanced look. It exists only between a successful load and the next toggle-off (or teardown); until then
        // the basic look keeps rendering.
        let look: SpinningVortexEnhancedLookApi | undefined;
        let wanted = false;
        let loadController: AbortController | undefined;
        const monitor = new FrameRateMonitor(SLOW_FRAME_OPTIONS);
        // Read once per look: the look has no live reduced-motion switch, so a change applies on the next toggle.
        const reducedMotion =
            typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        // A new look phase is a new thing to measure, so every status change restarts the monitor's warm-up.
        const reportStatus = (status: EnhancedGraphicsStatus | undefined) => {
            monitor.restartWarmup();
            onEnhancedStatusRef.current?.(status);
        };

        const stopEnhanced = () => {
            loadController?.abort();
            loadController = undefined;
            look?.dispose();
            look = undefined;
        };

        const startEnhanced = () => {
            const controller = new AbortController();
            loadController = controller;
            // The scene's teardown cancels a pending load too.
            const abortWithScene = () => controller.abort();
            signal.addEventListener('abort', abortWithScene, { once: true });
            reportStatus('loading');
            void loadSpinningVortexEnhanced(controller.signal).then((result) => {
                signal.removeEventListener('abort', abortWithScene);
                // Turned off (or the scene went away) while loading: the result is not wanted any more.
                if (controller.signal.aborted) return;
                loadController = undefined;
                if (!result.ok) {
                    // The basic look keeps rendering; the stored preference is the visitor's to change.
                    reportStatus('error');
                    return;
                }
                try {
                    look = new result.Look({
                        renderer,
                        width: view.targetSize.width,
                        height: view.targetSize.height,
                        reducedMotion,
                    });
                } catch (error) {
                    console.warn('Enhanced Spinning Vortex could not be started, using the basic look.', error);
                    reportStatus('error');
                    return;
                }
                reportStatus('ready');
            });
        };

        setEnhancedRef.current = (on) => {
            if (on === wanted) return;
            wanted = on;
            if (on) {
                startEnhanced();
            } else {
                stopEnhanced();
                reportStatus(undefined);
            }
        };
        // The scene may be built with the look already wanted; basic mode reports no status.
        onEnhancedStatusRef.current?.(undefined);
        setEnhancedRef.current(enhancedRef.current);

        // DEV only: reports the reaction's latest values to the telemetry recorder.
        let unregisterProbe: (() => void) | undefined;
        if (import.meta.env.DEV) {
            const probed = createSpinningVortexValues();
            unregisterProbe = registerTelemetryProbe(
                'spinning-vortex',
                ['travel', 'wallHeave', 'kickGlow', 'strobe', 'mix'],
                (out) => {
                    mapSpinningVortexSignals(reader.signals, probed);
                    out[0] = probed.travel;
                    out[1] = probed.wallHeave;
                    out[2] = probed.kickGlow;
                    out[3] = probed.strobe;
                    out[4] = probed.variant.mix;
                },
            );
        }

        return {
            camera: view.camera,
            update: (_time, deltaMs) => {
                const dt = Math.min(SIGNAL_MAX_DT, Math.max(0, deltaMs / 1000));
                layersReader.update();
                reader.read(hub.snapshot, layersReader.layers, dt);
                const values = valuesRef.current;
                settings.speed = values.speed;
                settings.brightness = values.brightness;
                settings.glow = values.glow;
                view.setTier(resolveTier(values.quality, isSoftware));
                view.update(reader.signals, dt, settings);
                if (look) {
                    // A tier change or a resize moves the march size; the look follows it, with no allocation.
                    const { width, height } = view.targetSize;
                    if (look.target.width !== width || look.target.height !== height) look.resize(width, height);
                    fxFrame.dt = dt;
                    fxFrame.flash = reader.signals.flash;
                    fxSettings.bloom = values.bloom;
                    look.update(fxFrame, fxSettings);
                    if (monitor.sample(deltaMs, document.hidden) && !isSlowNoticeDismissed()) {
                        onSlowFramesRef.current?.();
                    }
                }
                if (import.meta.env.DEV) {
                    tickTelemetry(dt);
                }
            },
            render: () => {
                if (look) {
                    view.renderHdr(look.target);
                    look.render();
                } else {
                    view.render();
                }
            },
            resize: ({ width, height }) => {
                view.resize(width, height, pixelRatio);
                // The march size changed with the canvas; update() would catch it too, this keeps the frame in step.
                look?.resize(view.targetSize.width, view.targetSize.height);
            },
            dispose: () => {
                setEnhancedRef.current = noop;
                stopEnhanced();
                unregisterProbe?.();
                view.dispose();
            },
        };
    });
}
