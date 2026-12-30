import { type RefObject, useEffect, useRef } from 'react';
import { registerTelemetryProbe, tickTelemetry } from '~/features/audio/devTelemetry';
import type { AudioHubLayersReader } from '~/features/audio/hub/layers/types';
import type { AudioHubReader } from '~/features/audio/hub/types';
import type { RhythmTracker } from '~/features/rhythm/rhythmTracker';
import { createBandLevelState, readBandLevels, type BandLevels } from '~/features/visualizers/shared/bandLevels';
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
import { resolveTier, stepDownTier, type SpinningVortexTier } from './spinningVortexBudget';
import { createSpinningVortexValues, mapSpinningVortexSignals } from './spinningVortexSignals';
import { createTunnelTravel, type TunnelTravelInput } from './spinningVortexTravel';
import {
    createSpinningVortexIntensity,
    INTENSITY_BAND_COLUMNS,
    INTENSITY_BAND_EDGES,
    INTENSITY_BASS_CUTOFF_HZ,
    intensityBassBinCount,
    intensityBassLevel,
    type IntensityLevels,
    type SpinningVortexIntensityInput,
} from './spinningVortexIntensity';
import { SpinningVortexView, type SpinningVortexSettings } from './spinningVortexView';

// The tier as a number for the DEV telemetry columns.
const TIER_CODE: Record<SpinningVortexTier, number> = { full: 2, medium: 1, low: 0 };

// The same cap useThreeScene puts on the renderer's pixel ratio, so the march target is sized like the canvas.
const MAX_PIXEL_RATIO = 2;

// How long an enhanced load may stay at "loading" before it is given up as an error. It has to cover the whole load: the
// lazy chunk and about 0.5 MB of textures on a slow link, plus the shader compile, which on software WebGL (SwiftShader
// in the e2e run) takes up to about 90 s, the wait e2e/spinning-vortex-enhanced.spec.ts allows. So it is longer than
// that wait, and a healthy load never trips it; only one that is stuck (a fetch that never settles) does.
export const ENHANCED_LOAD_TIMEOUT_MS = 120_000;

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
    // The vortex's own analyser node (SPINNING_VORTEX_ANALYSER), undefined until the engine has a source. Only its byte
    // spectrum is read, for the music intensity; without it the intensity follows the hub's low end.
    analyser: AnalyserNode | undefined;
    // The app-wide rhythm tracker: a stable instance, so the scene reads its state without a ref.
    rhythm: RhythmTracker;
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
    {
        hub,
        layersReader,
        analyser,
        rhythm,
        valuesRef,
        enhanced,
        onEnhancedStatus,
        onSlowFrames,
    }: SpinningVortexSceneOptions,
): void {
    // The scene is built once; it reads these through refs so it always sees the current values.
    const enhancedRef = useLatestRef(enhanced);
    const analyserRef = useLatestRef(analyser);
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
        // Read once per scene and shared by the view (the rib strobe) and the enhanced look (its flash and fade), so they
        // never disagree. Neither has a live switch, so a change applies the next time the page is opened.
        const reducedMotion =
            typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const view = new SpinningVortexView(renderer, {
            width: size.width,
            height: size.height,
            pixelRatio,
            tier: resolveTier(valuesRef.current.quality, isSoftware),
            reducedMotion,
        });
        const reader = new HubSignalReader();
        // Filled in place each frame from the control values.
        const settings: SpinningVortexSettings = { speed: 1, brightness: 1, glow: 1, intensity: 0, travelRate: 0 };
        const travel = createTunnelTravel();
        const travelInput: TunnelTravelInput = { mid: 0, high: 0, bpm: 0, tempoConfidence: 0, phase: undefined };
        const fxFrame = { dt: 0, flash: 0, intensity: 0 };
        const fxSettings = { bloom: 0 };

        // The music intensity. The spectrum buffer is rebuilt only when the analyser (or its size) changes, never per frame.
        const intensity = createSpinningVortexIntensity();
        const bandState = createBandLevelState(INTENSITY_BAND_COLUMNS);
        const bandLevels: BandLevels = { bass: 0, mids: 0, highs: 0, combined: 0 };
        const levels: IntensityLevels = { bass: 0, mid: 0, high: 0 };
        const intensityInput: SpinningVortexIntensityInput = {
            levels: undefined,
            sub: 0,
            bass: 0,
            bandOnsets: rhythm.state.bandOnsets,
            songChangeCount: 0,
        };
        let spectrum = new Uint8Array(0);
        let boundAnalyser: AnalyserNode | undefined;
        let boundFftSize = 0;
        let bassBins = 1;

        // The enhanced look. It exists only between a successful load and the next toggle-off (or teardown); until then
        // the basic look keeps rendering.
        let look: SpinningVortexEnhancedLookApi | undefined;
        let wanted = false;
        let loadController: AbortController | undefined;
        let loadTimer: ReturnType<typeof setTimeout> | undefined;
        // DEV telemetry: how long the latest enhanced load took to settle (ready, failed or timed out), 0 before any.
        let loadMs = 0;
        const monitor = new FrameRateMonitor(SLOW_FRAME_OPTIONS);
        // Set when the enhanced look has run slowly: the effective tier is then one step below the resolved one. It lives
        // here, not in React state, because it is read every frame, and it is only ever set while the look runs because the
        // monitor only samples then. It does not depend on the notice: a visitor who dismissed it still gets the step.
        let steppedDown = false;
        // The tier the last frame used, for the DEV telemetry probe.
        let probedTier: SpinningVortexTier = 'full';
        // A new look phase is a new thing to measure, so every status change restarts the monitor's warm-up.
        const reportStatus = (status: EnhancedGraphicsStatus | undefined) => {
            monitor.restartWarmup();
            onEnhancedStatusRef.current?.(status);
        };

        const clearLoadTimer = () => {
            clearTimeout(loadTimer);
            loadTimer = undefined;
        };

        const stopEnhanced = () => {
            clearLoadTimer();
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
            const startedAt = performance.now();
            // A stalled load must not leave the status at loading forever. Aborting makes the loader free a look that
            // arrives later, and the basic look keeps rendering, as for any other failed load.
            const timer = setTimeout(() => {
                if (loadTimer === timer) loadTimer = undefined;
                signal.removeEventListener('abort', abortWithScene);
                loadMs = performance.now() - startedAt;
                loadController = undefined;
                controller.abort();
                reportStatus('error');
            }, ENHANCED_LOAD_TIMEOUT_MS);
            loadTimer = timer;
            void loadSpinningVortexEnhanced(controller.signal, { renderer, host: view, reducedMotion }).then(
                (result) => {
                    signal.removeEventListener('abort', abortWithScene);
                    // Only this load's own timer: an aborted load can settle after a newer one has started, and must not
                    // clear the newer load's timeout.
                    clearTimeout(timer);
                    if (loadTimer === timer) loadTimer = undefined;
                    // Turned off (or the scene went away) while loading: the result is not wanted any more, and a look that
                    // arrived anyway is freed here because nobody else owns it.
                    if (controller.signal.aborted) {
                        result?.dispose();
                        return;
                    }
                    loadController = undefined;
                    loadMs = performance.now() - startedAt;
                    if (!result) {
                        // The basic look keeps rendering; the stored preference is the visitor's to change.
                        reportStatus('error');
                        return;
                    }
                    look = result;
                    reportStatus('ready');
                },
            );
        };

        setEnhancedRef.current = (on) => {
            if (on === wanted) return;
            wanted = on;
            if (on) {
                startEnhanced();
            } else {
                stopEnhanced();
                // Standard mode renders at the resolved tier again, and a later enhanced look starts from full.
                steppedDown = false;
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
                [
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
                ],
                (out) => {
                    mapSpinningVortexSignals(reader.signals, probed);
                    out[0] = probed.travel;
                    out[1] = probed.wallHeave;
                    out[2] = probed.kickGlow;
                    out[3] = probed.strobe;
                    out[4] = probed.variant.mix;
                    out[5] = intensity.value;
                    out[6] = loadMs;
                    // 2 full, 1 medium, 0 low, so a recording shows when the slow-frame step-down happened.
                    out[7] = TIER_CODE[probedTier];
                    // The wrapped phases the shader got, so a recording shows the flight itself and a wrap or a stall.
                    const phases = view.phaseReadout;
                    out[8] = phases.ribTravel;
                    out[9] = phases.beamPhase;
                    out[10] = phases.glintTick;
                },
            );
        }

        return {
            camera: view.camera,
            update: (_time, deltaMs) => {
                const dt = Math.min(SIGNAL_MAX_DT, Math.max(0, deltaMs / 1000));
                layersReader.update();
                reader.read(hub.snapshot, layersReader.layers, dt);
                // The analyser's byte spectrum gives the absolute levels the section energy tracker needs; the rhythm
                // tracker's band onsets and song count come from its shared state.
                const source = analyserRef.current;
                if (source) {
                    if (source !== boundAnalyser || source.fftSize !== boundFftSize) {
                        boundAnalyser = source;
                        boundFftSize = source.fftSize;
                        spectrum = new Uint8Array(source.frequencyBinCount);
                        bassBins = intensityBassBinCount(
                            source.context.sampleRate,
                            source.fftSize,
                            INTENSITY_BASS_CUTOFF_HZ,
                        );
                    }
                    source.getByteFrequencyData(spectrum);
                    const binHz = source.context.sampleRate / source.fftSize;
                    readBandLevels(spectrum, binHz, INTENSITY_BAND_EDGES, bandState, bandLevels);
                    levels.bass = intensityBassLevel(spectrum, bassBins);
                    levels.mid = bandLevels.mids;
                    levels.high = bandLevels.highs;
                    intensityInput.levels = levels;
                } else {
                    boundAnalyser = undefined;
                    intensityInput.levels = undefined;
                }
                intensityInput.sub = reader.signals.sub;
                intensityInput.bass = reader.signals.bass;
                intensityInput.songChangeCount = rhythm.state.songChangeCount;
                intensity.step(intensityInput, dt);
                // The pace down the nave: bass ink's aurora drift from the same mid and high levels, tempo and section
                // phase. Without an analyser the levels read 0, as bass ink's silent bands do, so it eases to the idle crawl.
                travelInput.mid = source ? levels.mid : 0;
                travelInput.high = source ? levels.high : 0;
                travelInput.bpm = rhythm.state.bpm;
                travelInput.tempoConfidence = rhythm.state.tempoConfidence;
                travelInput.phase = intensity.phase;
                settings.travelRate = travel.step(travelInput, dt);
                const values = valuesRef.current;
                settings.intensity = intensity.value;
                settings.speed = values.speed;
                settings.brightness = values.brightness;
                settings.glow = values.glow;
                // A laptop iGPU that cannot hold 60 fps at the full tier drops to medium once the monitor says so. A
                // forced low quality (or software WebGL) is already below it and stays put.
                const resolved = resolveTier(values.quality, isSoftware);
                const tier = steppedDown ? stepDownTier(resolved) : resolved;
                probedTier = tier;
                view.setTier(tier);
                view.update(reader.signals, dt, settings);
                if (look) {
                    // A tier change or a resize moves the march size; the look follows it, with no allocation.
                    look.setTier(tier);
                    const { width, height } = view.targetSize;
                    if (look.target.width !== width || look.target.height !== height) look.resize(width, height);
                    fxFrame.dt = dt;
                    fxFrame.flash = reader.signals.flash;
                    fxFrame.intensity = intensity.value;
                    fxSettings.bloom = values.bloom;
                    look.update(fxFrame, fxSettings);
                    if (monitor.sample(deltaMs, document.hidden)) {
                        steppedDown = true;
                        // The lower tier recompiles the march on its next frame. That hitch belongs to the switch, not
                        // to the new tier, so the monitor measures the new tier from a fresh warm-up.
                        monitor.restartWarmup();
                        if (!isSlowNoticeDismissed()) onSlowFramesRef.current?.();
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
