import { type RefObject, useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { type BinRange, createBandBins, updateBandLevels } from './bands';
import { CubeGrid, gridSizeForView } from './cubeGrid';
import { createCubesBassEnvelope, stepCubesBassInput } from './cubesBass';
import type { CubesEnhancedControlValues } from './cubesControls';
import {
    CUBES_ACCENT_TINTS,
    createAccentTintState,
    createCubesFocusedState,
    resetCubesFocusedState,
    focusedSpin,
    newestKickAge,
    stepAccentTint,
    stepCubesFocused,
} from './cubesFocused';
import { CubesFocusedReactions, type CubesReactionInput } from './cubesFocusedReactions';
import { CubesGlints, ENHANCED_GLINT_SCALE, type GlintLayers } from './cubesGlints';
import { levelAt } from './cubesPatterns';
import type {
    CubesEnhancedLookApi,
    CubesEnhancedSettings,
    CubesFxFrame,
    CubesLights,
} from './enhanced/cubesEnhancedTypes';
import { loadCubesEnhanced } from './enhanced/loadCubesEnhanced';
import { useLatestRef } from '~/hooks/useLatestRef';
import { useThreeScene } from '~/hooks/useThreeScene';
import type { EnhancedGraphicsStatus } from '~/components/EnhancedGraphicsToggle/EnhancedGraphicsToggle';
import { FrameRateMonitor, isSlowNoticeDismissed, SLOW_FRAME_OPTIONS } from '~/features/settings/frameRateMonitor';
import { createBassFrame, type BassSourceReader } from '~/features/audio/hub/bassTypes';
import type { AudioHubReader } from '~/features/audio/hub/types';
import type { AudioHubLayersReader } from '~/features/audio/hub/layers/types';
import type { RhythmTracker } from '~/features/rhythm/rhythmTracker';
import { createBandLevelState, readBandLevels, type BandLevels } from '~/features/visualizers/shared/bandLevels';
import { bassBinCount, bassLevel } from '~/features/visualizers/shared/reactions/energyEnvelope';
import { reactionConfig } from '~/features/visualizers/shared/reactions/reactionConfig';
import { registerTelemetryProbe, tickTelemetry } from '~/features/audio/devTelemetry';
import { createOrbitView } from '~/lib/three/orbitView';
import { disposeScene } from '~/lib/three/disposeScene';

const CAMERA_FOV = 50;
const CAMERA_DISTANCE = 32;
// Frequency data: 2048 samples gives ~23 Hz bins, enough to separate bass notes.
// The background flash is capped below full brightness so the cubes stay readable against it.
const MAX_BACKGROUND_FLASH = 0.6;
// Linear colors are encoded to sRGB for display, so a flash scaled linearly would look far brighter than its factor.
// Raising the factor to this power keeps the on-screen brightness proportional to it.
const DISPLAY_GAMMA = 2.2;
// The environment map is shown at this strength. The sRGB output brightens its grey reflections, so at full strength
// they wash the colors out. (Scene.environmentIntensity is what applies here; a material's envMapIntensity is
// ignored for a scene environment.)
const ENVIRONMENT_INTENSITY = 0.3;
// Light intensities are in physical units. A factor of PI converts the old per-light values (the migration guide's
// rule), and the rest compensates for sRGB output darkening lit surfaces compared with the old output of raw values.
// Tuned by rendering fixed levels and matching the on-screen colors of the old (three 0.141) look.
const LIGHT_SCALE = 5 * Math.PI;
// How far resting cubes rise toward the viewer on a full-strength bass hit.
const MAX_BACKDROP_LIFT = 2;
// A confident downbeat adds this fraction of a full bass hit to the backdrop lift, then fades by this factor per
// frame (about a third of a second at 60 fps). Kept small so it accents the bar without hiding the bass.
const DOWNBEAT_ACCENT_LIFT = 0.35;
const DOWNBEAT_ACCENT_DECAY = 0.9;
// Focused mode's slow breath lifts the resting cubes by up to this much (a full bass hit is MAX_BACKDROP_LIFT), so a quiet
// grid is alive but the bass still stands out. Back in full mode what is left of it fades within this time.
const BREATH_LIFT = 0.5;
const BREATH_FADE_SECONDS = 0.6;
// What the glints follow while Focused is off: nothing, so they fade out.
const NO_GLINT_LAYERS: Readonly<GlintLayers> = { hats: 0, high: 0, mid: 0, lead: 0 };

interface CubesSceneOptions {
    analyser: AnalyserNode | undefined;
    // The spectrum of the focused reactions (REACTION_ANALYSER), read only while the Focused switch is on.
    reactionAnalyser: AnalyserNode | undefined;
    // Read only while the Focused switch is on, for the onsets, novelty, chroma and song changes it hears.
    rhythm: RhythmTracker;
    // The app-wide audio hub: a stable instance, so the scene reads its snapshot without a ref.
    hub: AudioHubReader;
    // The opt-in layer reader: read only while the Focused switch is on.
    layersReader: AudioHubLayersReader;
    // The bass source, read once per frame for the kick, the bassline and the gate-input bass (contract C5).
    bassSource: BassSourceReader;
    // The superset of the standard values: the Enhanced controls are only read while the enhanced look is active.
    valuesRef: { readonly current: CubesEnhancedControlValues };
    // Locked means the picture can't be dragged, rotated or zoomed.
    cameraLocked: boolean;
    onViewChanged: (changed: boolean) => void;
    // The visitor's enhanced-graphics choice. Changing it never rebuilds the scene: the look is added or removed.
    enhanced: boolean;
    // The enhanced look's progress, undefined in standard mode. It changes a few times per toggle, never per frame.
    onEnhancedStatus?: (status: EnhancedGraphicsStatus | undefined) => void;
    // Called once per warm-up cycle when the enhanced look has been running slowly; never in standard mode.
    onSlowFrames?: () => void;
}

// Audio-reactive grid of glass cubes rendered into `containerRef`.
export function useCubesScene(
    containerRef: RefObject<HTMLElement | null>,
    {
        analyser,
        reactionAnalyser,
        rhythm,
        hub,
        layersReader,
        bassSource,
        valuesRef,
        cameraLocked,
        onViewChanged,
        enhanced,
        onEnhancedStatus,
        onSlowFrames,
    }: CubesSceneOptions,
): { resetView: () => void } {
    // The scene is built once; it reads these through refs so it always sees the current values.
    const analyserRef = useLatestRef(analyser);
    const reactionAnalyserRef = useLatestRef(reactionAnalyser);
    const cameraLockedRef = useLatestRef(cameraLocked);
    const onViewChangedRef = useLatestRef(onViewChanged);
    const enhancedRef = useLatestRef(enhanced);
    const onEnhancedStatusRef = useLatestRef(onEnhancedStatus);
    const onSlowFramesRef = useLatestRef(onSlowFrames);
    const resetViewRef = useRef<() => void>(() => {});
    // Set by the scene: adds or removes the enhanced look without rebuilding anything.
    const setEnhancedRef = useRef<(on: boolean) => void>(() => {});

    // On mount this runs before the scene exists (a no-op), and the scene applies the current value itself when it is
    // built; afterwards this follows the toggle.
    useEffect(() => {
        setEnhancedRef.current(enhanced);
    }, [enhanced]);

    useThreeScene(containerRef, ({ scene, renderer, size, signal }) => {
        const camera = new THREE.PerspectiveCamera(CAMERA_FOV, size.width / size.height, 1, 500);
        camera.position.set(0, 0, CAMERA_DISTANCE);

        // The background flashes a tint of the resting-cube color on bass hits.
        const backgroundColor = new THREE.Color(0x000000);
        scene.background = backgroundColor;
        scene.environment = createEnvironment(renderer);
        scene.environmentIntensity = ENVIRONMENT_INTENSITY;
        const lights = addLights(scene);

        const orbit = createOrbitView(camera, renderer.domElement, {
            locked: cameraLockedRef.current,
            onViewChanged: (changed) => onViewChangedRef.current(changed),
        });
        resetViewRef.current = orbit.reset;

        let grid = new CubeGrid(gridSizeForView(CAMERA_FOV, CAMERA_DISTANCE, camera.aspect));
        scene.add(grid.mesh);

        // Audio state, rebuilt whenever the analyser changes.
        let boundAnalyser: AnalyserNode | undefined;
        let spectrum = new Uint8Array(0);
        let bins: BinRange[] = [];
        let levels = new Float32Array(grid.bandCount);
        // One frame, filled in place each animation frame; the envelope reads its presence from it.
        const bassFrame = createBassFrame();
        const bass = createCubesBassEnvelope(bassFrame);
        // What the focused grid reads: the swell, pulse and tension from the reactions, the kick from the bass frame and
        // the snare from the layers. Filled in place each frame, as is the reactions' own input.
        const focusedInput = { swell: 0, pulse: 0, tension: 0, kick: 0, snare: 0 };
        const reactions = new CubesFocusedReactions();
        const reactionInput: CubesReactionInput = {
            gateInput: 0,
            presence: 0,
            bassLevel: 0,
            mids: 0,
            highs: 0,
            rhythm: rhythm.state,
            hasSource: false,
            reducedMotion: false,
        };
        let boundReactionAnalyser: AnalyserNode | undefined;
        let reactionSpectrum = new Uint8Array(0);
        let reactionBassBins = 0;
        const reactionBandState = createBandLevelState(reactionConfig.bands.columns);
        const reactionBands: BandLevels = { bass: 0, mids: 0, highs: 0, combined: 0 };
        let glints = new CubesGlints(grid.mesh.count);
        // The source the glints' levels were learned from. The columns' analyser tells it: unlike the reactions' one, it is
        // there whether Focused is on or not, and it is replaced only with the source.
        let glintSource: AnalyserNode | undefined;
        // The breath shown now, 0..1. It outlives the switch for a moment, so Focused off does not drop the grid at once.
        let shownBreath = 0;
        const restingColor = new THREE.Color();
        const raisedColor = new THREE.Color();
        // Focused mode: the dominant layer's accent tint, mixed into the raised color. Colors only, never heights.
        const accentTint = createAccentTintState();
        // The focused grid's ripples, kept across frames. They only age while focused, so they are cleared each time
        // Focused comes on: a ring frozen when it went off would otherwise come back with no hit behind it.
        const focusedState = createCubesFocusedState();
        const accentColors = CUBES_ACCENT_TINTS.map((hex) => new THREE.Color(hex));
        const shownRaisedColor = new THREE.Color();
        let focusedNow = false;

        const { snapshot } = hub;
        // The snapshot is only refreshed by update(), so it may be stale (the hub started, or this page was left and
        // revisited). Catch up first, or the first frame would see the gap as a new downbeat and accent it.
        hub.update();
        // Compared with the snapshot's counter each frame to notice a downbeat without events or allocation.
        let seenDownbeats = snapshot.beat.downbeatCount;
        let downbeatAccent = 0;

        const bandBinsFor = (source: AnalyserNode) =>
            createBandBins(grid.bandCount, source.context.sampleRate, source.fftSize);

        // DEV only: reports the bass envelope's latest values to the telemetry recorder (zeros until the hub has data).
        let unregisterProbe: (() => void) | undefined;
        if (import.meta.env.DEV) {
            unregisterProbe = registerTelemetryProbe(
                'cubes',
                [
                    ...['in', 'fast', 'slow', 'ratio', 'out', 'focused', 'grid', 'kicks'],
                    ...['swell', 'pulse', 'phase', 'tension', 'pattern', 'shown'],
                ],
                (out) => {
                    out[0] = bass.input;
                    out[1] = bass.fast;
                    out[2] = bass.slow;
                    out[3] = bass.ratio;
                    out[4] = bass.pulse;
                    out[5] = focusedNow ? 1 : 0;
                    let sum = 0;
                    for (let column = 0; column < levels.length; column++) sum += levels[column];
                    out[6] = levels.length > 0 ? sum / levels.length : 0;
                    out[7] = focusedState.kicks.count;
                    const { frame } = reactions;
                    out[8] = focusedNow ? frame.swell : 0;
                    out[9] = focusedNow ? frame.centerPulse : 0;
                    out[10] = focusedNow ? frame.phase : 0;
                    out[11] = focusedNow ? frame.tension : 0;
                    out[12] = reactions.leadingPattern;
                    out[13] = grid.meanActivation;
                },
            );
        }

        const bindAudio = (source: AnalyserNode) => {
            spectrum = new Uint8Array(source.frequencyBinCount);
            bins = bandBinsFor(source);
            boundAnalyser = source;
        };

        // The reactions' spectrum: binds a changed source and reads its levels. A changed or lost source is other music, so
        // everything learned from the old one, rings included, is forgotten.
        const readReactionLevels = () => {
            const source = reactionAnalyserRef.current;
            if (source !== boundReactionAnalyser) {
                boundReactionAnalyser = source;
                reactions.resetSource();
                resetCubesFocusedState(focusedState);
                if (source) {
                    reactionSpectrum = new Uint8Array(source.frequencyBinCount);
                    reactionBassBins = bassBinCount(
                        source.context.sampleRate,
                        source.fftSize,
                        reactionConfig.energy.bassCutoffHz,
                    );
                }
            }
            reactionInput.hasSource = source !== undefined;
            if (!source) return;
            source.getByteFrequencyData(reactionSpectrum);
            reactionInput.bassLevel = bassLevel(reactionSpectrum, reactionBassBins);
            const binHz = source.context.sampleRate / source.fftSize;
            readBandLevels(reactionSpectrum, binHz, reactionConfig.bands.edges, reactionBandState, reactionBands);
            reactionInput.mids = reactionBands.mids;
            reactionInput.highs = reactionBands.highs;
        };

        // The enhanced look. It exists only between a successful load and the next toggle-off (or teardown); until then
        // the basic look keeps rendering. Everything below is preallocated, so the per-frame path allocates nothing.
        let look: CubesEnhancedLookApi | undefined;
        // A look that is attached and compiling its programs: the basic render continues until it becomes `look`.
        let compiling: CubesEnhancedLookApi | undefined;
        let wanted = false;
        let loadController: AbortController | undefined;
        // The latest CSS size, for a look that is built after a resize.
        let viewSize = size;
        const monitor = new FrameRateMonitor(SLOW_FRAME_OPTIONS);
        const fxFrame: CubesFxFrame = {
            bands: null,
            bassFlash: 0,
            beatPhase: null,
            barPhase: null,
            barLocked: false,
            dt: 0,
        };
        const fxSettings: CubesEnhancedSettings = {
            glow: 0,
            particles: 0,
            cameraMotion: 0,
            restingColor,
            raisedColor: shownRaisedColor,
        };

        // Reduced motion is followed live, so the look calms down or comes back without a reload.
        const motionQuery =
            typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined;
        let reducedMotion = motionQuery?.matches ?? false;
        const onMotionChange = (event: MediaQueryListEvent) => {
            reducedMotion = event.matches;
            look?.setReducedMotion(reducedMotion);
        };
        motionQuery?.addEventListener('change', onMotionChange);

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
            compiling?.dispose();
            compiling = undefined;
        };

        const startEnhanced = () => {
            const controller = new AbortController();
            loadController = controller;
            // The scene's teardown cancels a pending load too.
            const abortWithScene = () => controller.abort();
            signal.addEventListener('abort', abortWithScene, { once: true });
            reportStatus('loading');
            void loadCubesEnhanced(controller.signal).then(async (result) => {
                signal.removeEventListener('abort', abortWithScene);
                // Turned off (or the scene went away) while loading: the result is not wanted any more.
                if (controller.signal.aborted) return;
                if (!result.ok) {
                    loadController = undefined;
                    // The basic look keeps rendering; the stored preference is the visitor's to change.
                    reportStatus('error');
                    return;
                }
                const candidate = (() => {
                    try {
                        const created = new result.Look({
                            renderer,
                            scene,
                            camera,
                            lights,
                            size: viewSize,
                            reducedMotion,
                        });
                        compiling = created;
                        created.attach(grid);
                        return created;
                    } catch (error) {
                        console.warn('Enhanced cubes could not be started, using the basic look.', error);
                        compiling?.dispose();
                        compiling = undefined;
                        return undefined;
                    }
                })();
                if (!candidate) {
                    loadController = undefined;
                    reportStatus('error');
                    return;
                }
                // Compile every program now, off the render path, so the first frame through the look is not a long one.
                // The basic look keeps rendering until this resolves.
                // Re-register the abort so a teardown while compiling is noticed by the check below.
                signal.addEventListener('abort', abortWithScene, { once: true });
                let failure: unknown;
                try {
                    await renderer.compileAsync(scene, camera);
                } catch (error) {
                    failure = error;
                }
                signal.removeEventListener('abort', abortWithScene);
                // Stopped meanwhile: stopEnhanced already disposed the compiling look, so report nothing stale.
                if (controller.signal.aborted || compiling !== candidate) return;
                loadController = undefined;
                compiling = undefined;
                if (failure !== undefined) {
                    console.warn('Enhanced cubes could not be started, using the basic look.', failure);
                    candidate.dispose();
                    reportStatus('error');
                    return;
                }
                look = candidate;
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

        return {
            camera,

            update: (_time, delta) => {
                const values = valuesRef.current;
                orbit.setLocked(cameraLockedRef.current);
                restingColor.set(values.restingColor);
                raisedColor.set(values.raisedColor);

                // Every bass field describes the render time (the sync offset included); read it once, first.
                bassSource.read(bassFrame);

                const source = analyserRef.current;
                const seconds = delta / 1000;
                // Other music starts with the glints dark.
                if (source !== glintSource) {
                    glintSource = source;
                    glints.reset();
                }
                if (values.focused && !focusedNow) {
                    resetCubesFocusedState(focusedState);
                    reactions.restart();
                }
                focusedNow = values.focused;
                let patternWeights: Float32Array | undefined;
                shownBreath = Math.max(0, shownBreath - Math.max(0, seconds) / BREATH_FADE_SECONDS);
                if (focusedNow) {
                    // The layer reader updates the hub first. The columns' own spectrum is not read at all: they follow the
                    // reactions, which are the ones focused bass-ink runs, and the layers. The levels carry over from the last frame, so switching modes eases instead of flashing.
                    layersReader.update();
                    readReactionLevels();
                    rhythm.updatePhase();
                    reactionInput.rhythm = rhythm.state;
                    reactionInput.gateInput = bassFrame.gateInput;
                    reactionInput.presence = bassFrame.presence;
                    reactionInput.reducedMotion = reducedMotion;
                    const reaction = reactions.step(reactionInput, seconds);
                    patternWeights = reaction.patternWeights;
                    shownBreath = Math.max(shownBreath, reaction.breath);
                    focusedInput.swell = reaction.swell;
                    focusedInput.pulse = reaction.centerPulse;
                    focusedInput.tension = reaction.tension;
                    focusedInput.kick = bassFrame.kickStrength;
                    focusedInput.snare = layersReader.layers.snare;
                    stepCubesFocused(
                        levels,
                        focusedInput,
                        { sensitivity: values.sensitivity, smoothing: values.smoothing },
                        focusedState,
                        seconds,
                    );
                    stepAccentTint(accentTint, layersReader.layers.dominant, seconds);
                } else if (source) {
                    // A new source: keep the scene and just rebind.
                    if (source !== boundAnalyser) {
                        bindAudio(source);
                    }
                    source.getByteFrequencyData(spectrum);
                    updateBandLevels(levels, spectrum, bins, {
                        sensitivity: values.sensitivity,
                        gate: values.threshold,
                        smoothing: values.smoothing,
                    });
                }

                if (!focusedNow) patternWeights = reactions.release(seconds);

                // Always update the hub here, also in focused mode: the layer reader updates the app's hub singleton,
                // but a provider may hand this scene another hub, and a second update at the same time changes nothing.
                hub.update();
                const { beat } = snapshot;
                if (beat.downbeatCount !== seenDownbeats) {
                    seenDownbeats = beat.downbeatCount;
                    // Only a meter the tracker is sure about gets an accent; a guessed bar would pulse on the wrong beat.
                    // Focused follows no tracked beat at all, so there an older accent only fades.
                    if (beat.barLocked && !focusedNow) {
                        downbeatAccent = 1;
                    }
                }
                downbeatAccent *= DOWNBEAT_ACCENT_DECAY;

                const pulse = stepCubesBassInput(bass, bassFrame.gateInput, delta / 1000, values);
                backgroundColor.copy(restingColor).multiplyScalar((pulse * MAX_BACKGROUND_FLASH) ** DISPLAY_GAMMA);

                // The dominant layer only tints the raised cubes; full mode shows the chosen color untouched.
                shownRaisedColor.copy(raisedColor);
                if (focusedNow && accentTint.mix > 0) {
                    shownRaisedColor.lerp(accentColors[accentTint.index], accentTint.mix);
                }

                // Reduced motion has no twinkling at all; otherwise the glints fade out with Focused.
                let light: Float32Array | undefined;
                if (reducedMotion) {
                    glints.reset();
                } else {
                    const glintLayers = focusedNow ? layersReader.layers : NO_GLINT_LAYERS;
                    light = glints.step(glintLayers, seconds, look ? ENHANCED_GLINT_SCALE : 1);
                }

                grid.update(levels, {
                    depth: values.depth,
                    spin: focusedNow ? focusedSpin(values.spin, layersReader.layers.hats) : values.spin,
                    restingColor,
                    raisedColor: shownRaisedColor,
                    backdropLift:
                        (pulse + downbeatAccent * DOWNBEAT_ACCENT_LIFT) * MAX_BACKDROP_LIFT + shownBreath * BREATH_LIFT,
                    patternWeights,
                    glints: light,
                });

                if (look) {
                    fxFrame.bands = source ? levels : null;
                    fxFrame.bassFlash = pulse;
                    fxFrame.beatPhase = beat.locked ? (beat.phase ?? null) : null;
                    fxFrame.barPhase = beat.barLocked ? (beat.barPhase ?? null) : null;
                    fxFrame.barLocked = beat.barLocked;
                    // Focused: the wave starts with the kick that starts the ring, never with a tracked beat.
                    fxFrame.kickAge = focusedNow ? newestKickAge(focusedState) : undefined;
                    fxFrame.dt = seconds;
                    fxSettings.glow = values.glow;
                    fxSettings.particles = values.particles;
                    fxSettings.cameraMotion = values.cameraMotion;
                    look.update(fxFrame, fxSettings);

                    if (monitor.sample(delta, document.hidden) && !isSlowNoticeDismissed()) {
                        onSlowFramesRef.current?.();
                    }
                }

                if (import.meta.env.DEV) {
                    tickTelemetry(seconds);
                }
            },

            // The look draws through its own composer (post-processing); without it this is the plain render.
            render: () => {
                if (look) {
                    look.render();
                } else {
                    renderer.render(scene, camera);
                }
            },

            resize: (next) => {
                viewSize = next;
                const gridSize = gridSizeForView(CAMERA_FOV, CAMERA_DISTANCE, camera.aspect);
                if (gridSize.columns !== grid.columns || gridSize.rows !== grid.rows) {
                    grid.dispose();
                    grid = new CubeGrid(gridSize);
                    scene.add(grid.mesh);
                    // The band layout depends on the column count.
                    const previous = levels;
                    levels = new Float32Array(grid.bandCount);
                    // Focused keeps its shape over a resize: the levels are places from the center to the edge, not bands.
                    if (focusedNow) {
                        const last = Math.max(1, levels.length - 1);
                        for (let i = 0; i < levels.length; i++) levels[i] = levelAt(previous, i / last);
                    }
                    const previousGlints = glints;
                    glints = new CubesGlints(grid.mesh.count);
                    glints.carryFrom(previousGlints);
                    if (boundAnalyser) {
                        bins = bandBinsFor(boundAnalyser);
                    }
                    // The new grid has the plain glass material until the look applies its own.
                    look?.attach(grid);
                    compiling?.attach(grid);
                }
                look?.resize(next.width, next.height);
                compiling?.resize(next.width, next.height);
            },

            dispose: () => {
                setEnhancedRef.current = () => {};
                motionQuery?.removeEventListener('change', onMotionChange);
                stopEnhanced();
                orbit.dispose();
                grid.dispose();
                unregisterProbe?.();
            },
        };
    });

    const resetView = useCallback(() => resetViewRef.current(), []);
    return { resetView };
}

// The reflections come from a studio-style environment map, not from the black background.
function createEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
    const room = new RoomEnvironment();
    // The room's light panel behind the camera mirrors off the cubes' front faces as a glare at the top of the
    // screen, so it is hidden. Hidden rather than removed, so disposeScene(room) below still frees it.
    room.children
        .filter((child) => child.position.z > 10)
        .forEach((child) => {
            child.visible = false;
        });

    const pmrem = new THREE.PMREMGenerator(renderer);
    const texture = pmrem.fromScene(room, 0.04).texture;
    pmrem.dispose();
    disposeScene(room); // the room is only needed to render the map
    return texture;
}

// A strong key light from the upper left and a dim fill from the right, so the faces of tilted cubes
// are shaded differently and read as solid shapes.
// The lights are returned so the enhanced look can retune them and put them back.
function addLights(scene: THREE.Scene): CubesLights {
    const key = new THREE.DirectionalLight(0xffffff, 1.6 * LIGHT_SCALE);
    key.position.set(-6, 8, 10);
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xaab4ff, 0.5 * LIGHT_SCALE);
    fill.position.set(8, -3, 6);
    scene.add(fill);

    const ambient = new THREE.AmbientLight(0xffffff, 0.25 * LIGHT_SCALE);
    scene.add(ambient);

    return { key, fill, ambient };
}
