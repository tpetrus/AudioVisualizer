import { type RefObject, useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { EnhancedGraphicsStatus } from '~/components/EnhancedGraphicsToggle/EnhancedGraphicsToggle';
import { registerTelemetryProbe, tickTelemetry } from '~/features/audio/devTelemetry';
import { createBassFrame, type BassSourceReader } from '~/features/audio/hub/bassTypes';
import type { AudioHubLayersReader } from '~/features/audio/hub/layers/types';
import type { AudioHubReader } from '~/features/audio/hub/types';
import { HubSignalReader } from '~/features/visualizers/hub-signals/hubSignals';
import { SIGNAL_MAX_DT } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { FrameRateMonitor, isSlowNoticeDismissed, SLOW_FRAME_OPTIONS } from '~/features/settings/frameRateMonitor';
import { useLatestRef } from '~/hooks/useLatestRef';
import { useThreeScene } from '~/hooks/useThreeScene';
import { isSoftwareRenderer } from '~/lib/three/renderBudget';
import type { RhythmTracker } from '~/features/rhythm/rhythmTracker';
import { loadPinWallEnhanced } from './enhanced/loadPinWallEnhanced';
import { createPinWallHitInput } from './pinWallHits';
import { resolvePinWallTier } from './pinWallBudget';
import { cameraPose, createPinWallPose } from './pinWallCamera';
import { BACKGROUND_COLOR, CAMERA_DISTANCE, CAMERA_FAR, CAMERA_FOV, CAMERA_NEAR } from './pinWallConfig';
import {
    createPinWallDriveFrame,
    createPinWallDriveInput,
    createPinWallDriveState,
    resetPinWallDrive,
    stepPinWallDrive,
} from './pinWallDrive';
import { PinWallLevelReader } from './pinWallLevels';
import { PinWall } from './pinWallScene';
import type { PinWallEnhancedApi, PinWallEnhancedSettings, PinWallSettings } from './pinWallTypes';

// The same cap useThreeScene puts on the renderer's pixel ratio.
const MAX_PIXEL_RATIO = 2;

// How long an enhanced load may stay at "loading" before it is given up as an error. It has to cover the lazy chunk, the
// environment map and the shader compile, which on software WebGL (SwiftShader in the e2e run) takes a long time, so a
// healthy load never trips it; only one that is stuck (a fetch that never settles) does.
export const ENHANCED_LOAD_TIMEOUT_MS = 120_000;

// The toggle's setter before the scene exists and after it is gone.
const noop = () => {};

// The control values the scene reads every frame. The page's control values (with the Enhanced section) satisfy it.
export interface PinWallSceneValues {
    depth: number;
    relief: number;
    stiffness: number;
    // 0..1: how much the wall follows the music's intensity, and how far the camera moves.
    intensity: number;
    cameraMotion: number;
    quality: string;
    // Only read while the enhanced look is active.
    glow: number;
    ripples: number;
}

interface PinWallSceneOptions {
    // The app-wide audio hub: a stable instance, so the scene reads its snapshot without a ref.
    hub: AudioHubReader;
    // The layer reader the hub signals read; updating it also updates the hub.
    layersReader: AudioHubLayersReader;
    // The bass source (contract C5), read once per frame for the gate input and the bass's presence.
    bassSource: BassSourceReader;
    // The wall's own analyser node (PIN_WALL_ANALYSER), undefined until the engine has a source. Only its byte spectrum is
    // read, for the absolute levels the drive needs. A change never rebuilds the scene.
    analyser: AnalyserNode | undefined;
    // The app-wide rhythm tracker: a stable instance, so the scene reads its state without a ref.
    rhythm: RhythmTracker;
    // Read every frame, so a control change never rebuilds the scene.
    valuesRef: { readonly current: PinWallSceneValues };
    // The visitor's enhanced-graphics choice. Changing it never rebuilds the scene: the look is added or removed.
    enhanced: boolean;
    // The enhanced look's progress, undefined in standard mode. It changes a few times per toggle, never per frame.
    onEnhancedStatus?: (status: EnhancedGraphicsStatus | undefined) => void;
    // Called once per warm-up cycle when the enhanced look has been running slowly; never in standard mode.
    onSlowFrames?: () => void;
}

// The narrowest and widest aspect the wall is laid out for. The lattice's size grows with the aspect before the pin cap
// widens the pitch, so a pathological canvas (a 4000 x 10 strip) would otherwise allocate megabytes and walk millions of
// cells in one relayout. Past these the wall simply stops short of the canvas's far edges.
export const MIN_LAYOUT_ASPECT = 0.2;
export const MAX_LAYOUT_ASPECT = 6;

// A canvas with no size yet has no aspect; any positive one keeps the lattice sane until the first real resize.
export function aspectOf(width: number, height: number): number {
    if (!(width > 0 && height > 0)) return 1;
    return Math.min(MAX_LAYOUT_ASPECT, Math.max(MIN_LAYOUT_ASPECT, width / height));
}

// The Pin Wall rendered into `containerRef`. There is no orbit view: the camera only drifts and pushes in
// by itself (pinWallCamera.ts), so the page has no camera lock and the canvas ignores the pointer and the wheel.
export function usePinWallScene(
    containerRef: RefObject<HTMLElement | null>,
    {
        hub,
        layersReader,
        bassSource,
        analyser,
        rhythm,
        valuesRef,
        enhanced,
        onEnhancedStatus,
        onSlowFrames,
    }: PinWallSceneOptions,
): void {
    // The scene is built once; it reads these through refs so it always sees the current values.
    const analyserRef = useLatestRef(analyser);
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

    useThreeScene(containerRef, ({ renderer, scene, size, signal }) => {
        const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
        const isSoftware = isSoftwareRenderer(renderer);
        // Read once: the scene has no live reduced-motion switch, so a change applies on the next mount.
        const reducedMotion =
            typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        // Filled in place each frame from the control values.
        const settings: PinWallSettings = {
            depth: valuesRef.current.depth,
            relief: valuesRef.current.relief,
            stiffness: valuesRef.current.stiffness,
        };
        const fxSettings: PinWallEnhancedSettings = { glow: 0, ripples: 0 };
        let tier = resolvePinWallTier(valuesRef.current.quality, isSoftware);
        // The aspect the wall is laid out for, and the latest one a resize reported. Resizes only record theirs; the next
        // frame applies one relayout however many arrived.
        let layoutAspect = aspectOf(size.width, size.height);
        let pendingAspect = layoutAspect;
        let width = size.width;
        let height = size.height;

        const wall = new PinWall({ tier, aspect: layoutAspect, settings, reducedMotion });
        scene.background = new THREE.Color(BACKGROUND_COLOR);
        scene.add(wall.root);

        // Straight in front of the wall at rest; cameraPose moves it from there each frame.
        const camera = new THREE.PerspectiveCamera(CAMERA_FOV, layoutAspect, CAMERA_NEAR, CAMERA_FAR);
        camera.position.set(0, 0, CAMERA_DISTANCE);
        camera.lookAt(0, 0, 0);

        const reader = new HubSignalReader();
        // What the wall's bass and snare hits are found in.
        const bassFrame = createBassFrame();
        const hitInput = createPinWallHitInput();

        // The drive that conducts everything: how intense the music is, the shared pace and the big moments.
        const levelReader = new PinWallLevelReader();
        const driveState = createPinWallDriveState();
        const driveInput = createPinWallDriveInput(reducedMotion);
        const drive = createPinWallDriveFrame();
        let boundAnalyser: AnalyserNode | undefined;
        const pose = createPinWallPose();

        // The enhanced look. It exists only between a successful load and the next toggle-off (or teardown); until then
        // the basic look keeps rendering.
        let look: PinWallEnhancedApi | undefined;
        let wanted = false;
        let loadController: AbortController | undefined;
        let loadTimer: ReturnType<typeof setTimeout> | undefined;
        // DEV telemetry: how long the latest enhanced load took to settle (ready, failed or timed out), 0 before any.
        let loadMs = 0;
        const monitor = new FrameRateMonitor(SLOW_FRAME_OPTIONS);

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

        // A live look that throws (a lost context, a shader the GPU rejects) is dropped for the basic look, which keeps
        // rendering. The preference stays on, so toggling it off and on again retries.
        const failEnhanced = (error: unknown) => {
            console.warn('The enhanced pin wall failed, using the basic look.', error);
            const failed = look;
            look = undefined;
            try {
                failed?.dispose();
            } catch (disposeError) {
                console.warn('The failed enhanced pin wall could not be disposed.', disposeError);
            }
            reportStatus('error');
        };

        const startEnhanced = () => {
            const controller = new AbortController();
            loadController = controller;
            // The scene's teardown cancels a pending load too.
            const abortWithScene = () => controller.abort();
            signal.addEventListener('abort', abortWithScene, { once: true });
            reportStatus('loading');
            const startedAt = performance.now();
            // A stalled load must not leave the status at loading forever. Aborting makes the loader drop a look that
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
            void loadPinWallEnhanced(controller.signal).then((result) => {
                signal.removeEventListener('abort', abortWithScene);
                // Only this load's own timer: an aborted load can settle after a newer one has started, and must not
                // clear the newer load's timeout.
                clearTimeout(timer);
                if (loadTimer === timer) loadTimer = undefined;
                // Turned off (or the scene went away) while loading: the result is not wanted any more.
                if (controller.signal.aborted) return;
                loadController = undefined;
                loadMs = performance.now() - startedAt;
                if (!result.ok) {
                    // The basic look keeps rendering; the stored preference is the visitor's to change.
                    reportStatus('error');
                    return;
                }
                try {
                    look = result.create({
                        renderer,
                        scene,
                        camera,
                        wall,
                        lights: wall.lights,
                        tier,
                        width,
                        height,
                        pixelRatio,
                        reducedMotion,
                    });
                } catch (error) {
                    console.warn('The enhanced pin wall could not be created, using the basic look.', error);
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
            unregisterProbe = registerTelemetryProbe(
                'pin-wall',
                [
                    'meanHeight',
                    'lowZone',
                    'midZone',
                    'highZone',
                    'bassLight',
                    'count',
                    'enhancedLoadMs',
                    'snareOut',
                    'bassOut',
                    'intensity',
                    'phase',
                    'pace',
                    'moment',
                    'shapeWeight',
                    'cameraX',
                    'cameraY',
                    'cameraZ',
                    'meanShown',
                    'meanHeat',
                ],
                (out) => {
                    const count = wall.layout.count;
                    let sum = 0;
                    let shown = 0;
                    let heat = 0;
                    for (let i = 0; i < count; i++) {
                        sum += wall.heights[i];
                        shown += wall.shown[i];
                        heat += wall.heat[i];
                    }
                    out[0] = count > 0 ? sum / count : 0;
                    out[1] = wall.zones.drives[0];
                    out[2] = wall.zones.drives[1];
                    out[3] = wall.zones.drives[2];
                    out[4] = wall.hits.bass.light;
                    out[5] = count;
                    out[6] = loadMs;
                    out[7] = wall.hits.snare.out;
                    out[8] = wall.hits.bass.out;
                    out[9] = drive.intensity;
                    out[10] = drive.phase ?? -1;
                    out[11] = drive.pace;
                    out[12] = drive.momentStrength;
                    out[13] = drive.shapeWeight;
                    out[14] = camera.position.x;
                    out[15] = camera.position.y;
                    out[16] = camera.position.z;
                    out[17] = count > 0 ? shown / count : 0;
                    out[18] = count > 0 ? heat / count : 0;
                },
            );
        }

        return {
            camera,
            update: (_time, deltaMs) => {
                const dt = Math.min(SIGNAL_MAX_DT, Math.max(0, deltaMs / 1000));
                layersReader.update();
                reader.read(hub.snapshot, layersReader.layers, dt);
                // Every bass field describes the render time (the sync offset included); read once, after the hub update.
                bassSource.read(bassFrame);
                const { kick, snare } = hub.snapshot.onsets;
                hitInput.gateInput = bassFrame.gateInput;
                hitInput.presence = bassFrame.presence;
                hitInput.kickCount = kick.count;
                hitInput.kickStrength = kick.strength;
                hitInput.snareCount = snare.count;
                hitInput.snareStrength = snare.strength;
                const values = valuesRef.current;
                settings.depth = values.depth;
                settings.relief = values.relief;
                settings.stiffness = values.stiffness;

                // A different node is a different source: its levels must not be judged against the old one's history.
                const source = analyserRef.current;
                if (source !== boundAnalyser) {
                    boundAnalyser = source;
                    resetPinWallDrive(driveState);
                }
                driveInput.levels = levelReader.read(source);
                driveInput.bassPresence = bassFrame.presence;
                driveInput.bandOnsets = rhythm.state.bandOnsets;
                driveInput.songChangeCount = rhythm.state.songChangeCount;
                driveInput.bpm = rhythm.state.bpm;
                driveInput.tempoConfidence = rhythm.state.tempoConfidence;
                driveInput.follow = values.intensity;
                stepPinWallDrive(driveState, driveInput, dt, drive);

                // One relayout per frame at most, for a tier change from the control or any number of resizes.
                const nextTier = resolvePinWallTier(values.quality, isSoftware);
                if (nextTier !== tier || pendingAspect !== layoutAspect) {
                    const tierChanged = nextTier !== tier;
                    tier = nextTier;
                    layoutAspect = pendingAspect;
                    wall.relayout(layoutAspect, tier);
                    if (tierChanged && look) {
                        try {
                            look.setTier(tier);
                        } catch (error) {
                            failEnhanced(error);
                        }
                    }
                }

                // After the relayout, so the pose is fitted to the wall this frame draws.
                cameraPose(
                    drive.pace,
                    drive.push,
                    reducedMotion ? 0 : values.cameraMotion,
                    layoutAspect,
                    wall.layout.extent,
                    pose,
                );
                camera.position.set(pose.x, pose.y, pose.z);
                camera.lookAt(pose.targetX, pose.targetY, pose.targetZ);

                try {
                    wall.update(reader.signals, dt, settings, drive, look, hub.snapshot.bands, hitInput);
                } catch (error) {
                    // Only the look's addTargets can throw in here; without it the step is plain arithmetic. The pins
                    // skip this one frame's step and carry on from the next.
                    if (!look) throw error;
                    failEnhanced(error);
                }
                if (look) {
                    fxSettings.glow = values.glow;
                    fxSettings.ripples = values.ripples;
                    try {
                        look.update(dt, fxSettings, drive);
                    } catch (error) {
                        failEnhanced(error);
                    }
                }
                if (look && monitor.sample(deltaMs, document.hidden) && !isSlowNoticeDismissed()) {
                    onSlowFramesRef.current?.();
                }
                if (import.meta.env.DEV) {
                    tickTelemetry(dt);
                }
            },
            render: () => {
                if (look) {
                    try {
                        look.render();
                        return;
                    } catch (error) {
                        failEnhanced(error);
                    }
                }
                renderer.render(scene, camera);
            },
            resize: (next) => {
                width = next.width;
                height = next.height;
                pendingAspect = aspectOf(width, height);
                look?.resize(width, height);
            },
            dispose: () => {
                setEnhancedRef.current = noop;
                stopEnhanced();
                unregisterProbe?.();
                wall.dispose();
            },
        };
    });
}
