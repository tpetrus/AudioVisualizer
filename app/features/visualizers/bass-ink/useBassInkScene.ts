import { type RefObject, useCallback, useRef, useState } from 'react';
import * as THREE from 'three';
import { bassInkConfig } from './bassInkConfig';
import { orbitAngularSpeed, smoothCombined, stepOrbitAngle, writeOrbitPose } from './bassInkOrbit';
import { parseAuroraStyle, type BassInkControlValues } from './bassInkControls';
import { BassInkPost, type PostSettings } from './bassInkPost';
import { bassInkSceneConfig } from './bassInkSceneConfig';
import type { PalettePair } from './bassInkTypes';
import { createSectionReadout, type SectionReadout } from './bassInkBounce';
import { BrightnessMix } from './brightnessMix';
import { advanceHuePhase, writeCustomPalette } from './bassInkColor';
import { formationOuterRadius, grownFitScale } from './framing';
import { createInertia, holdInertia, stepInertia } from './coreInertia';
import { DUST_SPARK_GROUPS, DustField } from './dustField';
import { AuroraCurtain } from './aurora/auroraCurtain';
import { createAuroraDriveState, stepAuroraDrive } from '~/features/visualizers/shared/auroraDrift';
import { auroraCap, createAuroraState, createAuroraUniforms, mapAurora, readAuroraBands } from './aurora/auroraMapping';
import type { AuroraCurtainApi, AuroraInput, AuroraStyle } from './aurora/auroraTypes';
import { AuroraTunnel } from './aurora/auroraTunnel';
import { auroraTunnelConfig } from './aurora/auroraTunnelConfig';
import { poseTunnel, turnTunnel } from './aurora/auroraTunnelPose';
import { TunnelTurn } from './aurora/tunnelTurn';
import { TunnelWarp } from './aurora/tunnelWarp';
import { richLevelFor } from './aurora/auroraCurtainConfig';
import { InkCloud } from './inkCloud';
import { isSoftwareRenderer, maxPointSize, pointCountFor } from './renderBudget';
import { SpectrumField } from './spectrumField';
import { SprayPool, SprayTrigger } from './sprayPool';
import { ViewSwing, type ViewAngles } from './viewSwing';
import { FORMATION_COUNT } from '~/features/visualizers/shared/reactions/reactionTypes';
import { ReactionRig, type ReactionRigInput } from '~/features/visualizers/shared/reactions/rig/reactionRig';
import { rigConfig } from '~/features/visualizers/shared/reactions/rig/rigConfig';
import type { BassSourceReader } from '~/features/audio/hub/bassTypes';
import type { AudioHubReader } from '~/features/audio/hub/types';
import type { AudioHubLayersReader } from '~/features/audio/hub/layers/types';
import { stepFocusedRipple } from './inkFocused';
import { registerTelemetryProbe, tickTelemetry } from '~/features/audio/devTelemetry';
import { onRecordingClock } from '~/features/audio/devRecordingClock';
import type { RhythmTracker } from '~/features/rhythm/rhythmTracker';
import { useLatestRef } from '~/hooks/useLatestRef';
import { type SceneSize, useThreeScene } from '~/hooks/useThreeScene';
import { createOrbitView } from '~/lib/three/orbitView';
import type { EnhancedGraphicsStatus } from '~/components/EnhancedGraphicsToggle/EnhancedGraphicsToggle';
import type { BassInkEnhancedHandle } from './enhanced/bassInkEnhanced';

// Frequency data: 2048 samples gives bins of about 23 Hz, so the bass below 120 Hz spans about five of them.
// useThreeScene renders at most at this pixel ratio, and gl_PointSize is in drawing-buffer pixels.
const MAX_PIXEL_RATIO = 2;
// The density slider must rest this long before the cloud is rebuilt.
const DENSITY_SETTLE_SECONDS = 0.25;
// The fit follows a change of target (a formation baked mid-fade) with this time constant, so the size never jumps.
const FIT_FOLLOW_SECONDS = 0.15;
interface BassInkSceneOptions {
    // Still owned for the spectrum field and the energy level; the gate's bass comes from the hub.
    analyser: AnalyserNode | undefined;
    // The app-wide audio hub: a stable instance, so the scene reads its snapshot without a ref.
    hub: AudioHubReader;
    // The hub's focused layers (acquired by the page): what the cloud reacts to while the Focused control is on.
    layers: AudioHubLayersReader;
    // The bass source, read once per frame for the gate-input bass, the kick and the bassline (contract C5).
    bassSource: BassSourceReader;
    // The app-wide rhythm tracker: a stable instance, so the scene reads its state without a ref.
    rhythm: RhythmTracker;
    valuesRef: { readonly current: BassInkControlValues };
    // Locked means the picture can't be dragged, rotated or zoomed.
    cameraLocked: boolean;
    onViewChanged: (changed: boolean) => void;
    // The shared enhanced-graphics preference. Read through a ref: flipping it switches the look in place, with no
    // rebuild (bass ink needs no antialias, the only constructor-time setting).
    enhanced?: boolean;
    // The enhanced look's progress, undefined while the standard look is wanted or on a software renderer. Called only
    // when it changes, never per frame.
    onEnhancedStatus?: (status: EnhancedGraphicsStatus | undefined) => void;
}

function createPalette(): PalettePair {
    return { core: new Float32Array(3), edge: new Float32Array(3) };
}

// A cloud of ink-like points that breathes with the tempo, ripples on every kick, tightens during a build and reforms
// into a new shape on the drop.
export function useBassInkScene(
    containerRef: RefObject<HTMLElement | null>,
    {
        analyser,
        hub,
        layers: layersReader,
        bassSource,
        rhythm,
        valuesRef,
        cameraLocked,
        onViewChanged,
        enhanced = false,
        onEnhancedStatus,
    }: BassInkSceneOptions,
): { resetView: () => void; section: SectionReadout } {
    // The scene is built once; it reads these through refs so it always sees the current values.
    const analyserRef = useLatestRef(analyser);
    const cameraLockedRef = useLatestRef(cameraLocked);
    const onViewChangedRef = useLatestRef(onViewChanged);
    const enhancedRef = useLatestRef(enhanced);
    const onEnhancedStatusRef = useLatestRef(onEnhancedStatus);
    const resetViewRef = useRef<() => void>(() => {});
    // One object the scene writes every frame and the page samples (never React state).
    const [section] = useState<SectionReadout>(createSectionReadout);

    useThreeScene(containerRef, ({ scene, renderer, size, signal }) => {
        const { camera: cameraConfig } = bassInkSceneConfig;
        const camera = new THREE.PerspectiveCamera(
            cameraConfig.fov,
            size.width / size.height,
            cameraConfig.near,
            cameraConfig.far,
        );
        camera.position.set(0, 0, cameraConfig.distance);
        scene.background = new THREE.Color(0x000000);

        // The aurora, in the style the settings ask for (contract C2: the scene holds exactly one at a time). The curtain
        // is one fullscreen quad that rides the camera, so it sits behind the orbiting cloud from every angle. The tunnel
        // is a cone in world space that is posed on the line from the camera to the ink every frame, so the bands stream
        // past the camera from any orbit angle. Neither is touched by the density rebuild, which only swaps the cloud's
        // objects; a style change disposes the one shown and builds the other (an allocation on a user action, never per
        // frame).
        const auroraCaps = { standard: auroraCap('standard'), enhanced: auroraCap('enhanced') };
        let auroraAspect = size.height > 0 ? size.width / size.height : 1;
        let auroraStyle: AuroraStyle = parseAuroraStyle(valuesRef.current.auroraStyle);
        // The tunnel while it is the aurora shown, so the frame can pose it; undefined while the curtain is shown.
        let tunnel: AuroraTunnel | undefined;
        const buildAurora = (style: AuroraStyle): AuroraCurtainApi => {
            const built = style === 'conical' ? new AuroraTunnel(auroraCaps) : new AuroraCurtain(auroraCaps);
            tunnel = built instanceof AuroraTunnel ? built : undefined;
            built.setAspect(auroraAspect);
            return built;
        };
        // The curtain hangs on the camera; the tunnel lives in the scene (added after the ink's objects, see below).
        const attachAurora = (shown: AuroraCurtainApi) => {
            if (shown === tunnel) scene.add(shown.object3d);
            else camera.add(shown.object3d);
        };
        let aurora = buildAurora(auroraStyle);
        // 0..1 fade-in of the aurora after a style switch or after it is switched back on, so it swells in rather than
        // popping. The aurora shown at mount starts at full strength.
        let auroraFade = 1;
        // How far the spray's specks orbit with the hyperspeed tunnel (0..1, SprayPool.setOrbit), eased in and out like the
        // style switch, and the scratch axis from the ink toward the camera it is given.
        let sprayOrbit = 0;
        // The tunnel's warp on a shape transition (contract C8), kept across style switches so a rebuilt tunnel picks it up.
        const tunnelWarp = new TunnelWarp();
        // The tunnel's intermittent turns at speed (contract C9), seeded like the formations so a run is repeatable.
        const tunnelTurn = new TunnelTurn(bassInkConfig.director.formationSeed);
        const sprayAxis = new THREE.Vector3();
        let auroraWasOn = valuesRef.current.aurora;
        // What the scene hands the mapper each frame, preallocated, and the hub's bands as zeros for a frame with no source.
        const auroraInput: AuroraInput = {
            midBand: 0,
            highBand: 0,
            brightness: 0.5,
            barPhase: undefined,
            sectionChangeCount: 0,
            cameraAzimuth: 0,
            dt: 0,
            reducedMotion: false,
            percussive: 0,
            energy: 0,
            tempoRate: 0.5,
            phaseTarget: 0,
            phaseWeight: 0,
        };
        // The aurora's own song-energy drive reads the rig's absolute mid and high levels (not the hub's peak-scaled bands).
        const auroraDrive = createAuroraDriveState();
        const sectionReadout = section;
        const auroraState = createAuroraState();
        const auroraUniforms = createAuroraUniforms();
        const silentBands = new Float32Array(hub.snapshot.bands.length);

        const orbit = createOrbitView(camera, renderer.domElement, {
            locked: cameraLockedRef.current,
            onViewChanged: (changed) => onViewChangedRef.current(changed),
        });

        // The camera's own slow circle around the cloud (bassInkOrbit). Its angle and speed live here; both are 0 at the
        // default pose, which is also where Reset view and locking again put the camera.
        const { orbit: orbitConfig } = bassInkSceneConfig;
        const orbitTarget = new THREE.Vector3();
        let orbitAngle = 0;
        let orbitSpeed = 0;
        let combinedLevel = 0;
        const placeCamera = () => {
            writeOrbitPose(camera.position, orbitAngle, orbitConfig.tilt, cameraConfig.distance);
            camera.lookAt(orbitTarget);
        };
        // Reset view and locking again share this: the orbit view goes back to its starting pose and the auto-orbit
        // starts over from there. The auto-orbit never calls into the orbit view, so it never marks the view as changed.
        const resetCamera = () => {
            orbit.reset();
            orbitAngle = 0;
            orbitSpeed = 0;
            placeCamera();
        };
        resetViewRef.current = resetCamera;
        let wasLocked = cameraLockedRef.current;

        // Reduced motion stops the orbit, live: the preference is read now and again whenever it changes. The listener is
        // added at the very end of the setup (see below), after everything that can throw.
        const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        let reducedMotion = motionQuery?.matches ?? false;
        const onMotionChange = (event: MediaQueryListEvent) => {
            reducedMotion = event.matches;
        };

        const software = isSoftwareRenderer(renderer);
        // Trails and a glow over the picture. One settings object is reused so applying them allocates nothing.
        const post = new BassInkPost(renderer, scene, camera, size, software);
        const postSettings: PostSettings = { trails: 0, glow: 0 };
        const pointSizeLimit = maxPointSize(renderer);
        const formationSeed = bassInkConfig.director.formationSeed;
        const pixelHeight = (height: number) => height * Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);

        // DEV only: when this scene was built, on the page clock (`performance.now()`, ms); the probe turns it into the
        // recording's own `t` clock.
        const sceneBuiltMs = import.meta.env.DEV ? performance.now() : NaN;

        // The steps from the audio to the reactions, shared with the lab: framework-free and preallocated. The field is the
        // rig's spectrum too, so the levels carry over a switch between the looks.
        const field = new SpectrumField();
        const rig = new ReactionRig({ hub, layers: layersReader, bassSource, rhythm, spectrum: field });
        const reactions = rig.signals;
        const { kickRing } = rig;
        const rigInput: ReactionRigInput = {
            analyser: undefined,
            rawDeltaSeconds: 0,
            focused: false,
            reducedMotion: false,
            layersWanted: false,
        };
        const brightnessMix = new BrightnessMix();
        // The focused look: the shell's ripple for the field, preallocated.
        const focusedTargets = new Float32Array(field.columns);
        // The core's weight in the focused look (coreInertia.ts): its own swell, followed as a heavy body.
        const coreSwellBody = createInertia();
        let coreSwell = 0;
        // The focused look's heavy body alone: it feeds the shell's kickwave divisor, so a pulse on the shown core
        // never moves the shell's ring. In the standard look it is the shown core swell.
        let coreBody = 0;
        // Seconds left in which the field still eases after a switch between the looks (see the switch below).
        let switchEaseSeconds = 0;
        let focusedMode = valuesRef.current.focused;
        // The oldest row a point reads, as a texture-coordinate distance back from the newest one.
        const spectrumSpan = (field.rows - 1) / field.rows;
        const { cue } = reactions.shape;

        const { core: coreConfig, dust: dustConfig, spray: sprayConfig } = bassInkSceneConfig;
        // The core takes its points out of the shell's, so the two together draw what the shell alone used to.
        const shellPointsFor = (total: number) => Math.round(total * (1 - coreConfig.pointShare));
        const dustPointsFor = (total: number) => {
            const wanted = Math.round(total * dustConfig.pointShare);
            return software ? Math.min(wanted, dustConfig.softwareCap) : wanted;
        };
        const sprayPoolSize = software ? sprayConfig.softwarePoolSize : sprayConfig.poolSize;
        const sprayPerBurst = software ? sprayConfig.softwarePerBurst : sprayConfig.perBurst;
        // Kept current by resize, for objects built later.
        let viewHeight = size.height;
        // The latest usable size, for the enhanced look when it is built after a resize.
        let lastSize: SceneSize = { width: size.width, height: size.height };
        // The core is always the core formation: only the shell is ever prepared or transitioned (the core's update
        // reads the cue's tension only, never its formation), so it keeps this shape for its life.
        const buildCore = (total: number) => {
            const built = new InkCloud(total - shellPointsFor(total), formationSeed, pointSizeLimit, {
                swellAmplitude: coreConfig.swellAmplitude,
                displacementScale: coreConfig.displacementScale,
                alphaScale: coreConfig.alphaScale,
            });
            built.showFormation(coreConfig.formation, formationSeed);
            built.setViewport(pixelHeight(viewHeight), cameraConfig.fov);
            return built;
        };
        const buildDust = (total: number) => {
            const built = new DustField(dustPointsFor(total), formationSeed, pointSizeLimit);
            built.setViewport(pixelHeight(viewHeight), cameraConfig.fov);
            return built;
        };
        const buildSpray = () => {
            const built = new SprayPool(sprayPoolSize, formationSeed, pointSizeLimit);
            built.setViewport(pixelHeight(viewHeight), cameraConfig.fov);
            return built;
        };

        // The density control's total; the shell, core, dust and spray sizes all derive from it.
        let builtTotal = pointCountFor(valuesRef.current.density, software);
        let cloud = new InkCloud(shellPointsFor(builtTotal), formationSeed, pointSizeLimit);
        let core = buildCore(builtTotal);
        let dust = buildDust(builtTotal);
        const spray = buildSpray();
        const sprayTrigger = new SprayTrigger();
        // The point count the slider asks for and how long it has held, for the rebuild's wait.
        let pendingPoints = builtTotal;
        let pendingSeconds = 0;
        cloud.setViewport(pixelHeight(viewHeight), cameraConfig.fov);
        cloud.object.rotation.x = bassInkSceneConfig.cloud.tilt;
        // The slow turn is its own accumulated angle; the section swing is added on top each frame and never
        // accumulates into it, so a rebuild carries only the drift and the swing keeps its own state.
        let drift = 0;
        const viewSwing = new ViewSwing(formationSeed);
        const viewAngles: ViewAngles = { tilt: 0, yaw: 0 };
        // The core and the spray turn with the shell; the dust has its own slow drift.
        const syncRotation = () => {
            core.object.rotation.copy(cloud.object.rotation);
            spray.object.rotation.copy(cloud.object.rotation);
        };
        syncRotation();
        scene.add(cloud.object, core.object, dust.object, spray.object);
        // The curtain is a child of the camera, and a camera's children render only while the camera is in the scene.
        // Added after the ink's objects so they keep the first child slots; the tunnel, when shown, comes after it.
        scene.add(camera);
        attachAurora(aurora);

        // Fit the cloud to the view: the camera stays put and the cloud's world radius is scaled instead. Each formation
        // has its own outermost point, so each has its own fit, solved so the cloud stays on screen at the peak of every
        // pulse, and the flat ones grow on a wide view (grownFitScale); the fits depend on the aspect, so they are redone
        // on resize.
        // The extents are measured once here (allocating is fine on mount) and never per frame.
        const extents = Array.from({ length: FORMATION_COUNT }, (_, index) =>
            formationOuterRadius(index, formationSeed),
        );
        const fits = new Float64Array(FORMATION_COUNT);
        const computeFits = (width: number, height: number) => {
            const aspect = height > 0 ? width / height : 1;
            for (let i = 0; i < FORMATION_COUNT; i++) {
                fits[i] = grownFitScale(
                    extents[i],
                    bassInkSceneConfig.cloud.formationGrowth[i],
                    cameraConfig.distance,
                    cameraConfig.fov,
                    aspect,
                    bassInkSceneConfig.cloud.fill,
                );
            }
        };
        // The fit for what the cloud shows now: a blend of the two formations while a fade runs, with the same smoothing
        // the shader applies. Right after a retarget froze a blend (no active formation) it aims at the prepared one.
        let fit = 1;
        // The shell's formation brightness (bassInkSceneConfig.cloud.formationAlpha), blended and followed like the fit,
        // so a transition between a dense formation and the sphere changes the light gradually, never in a step.
        const formationAlpha = bassInkSceneConfig.cloud.formationAlpha;
        let alpha = 1;
        // The shell's world radius as last given to setRadius, which spray bursts leave from.
        let shellRadius = bassInkSceneConfig.cloud.radius;
        const formationTarget = (values: ArrayLike<number>, current: number): number => {
            const from = cloud.activeIndex;
            const to = cloud.preparedIndex;
            if (from < 0) {
                return to >= 0 ? values[to] : current;
            }
            if (!cloud.transitioning || to < 0) {
                return values[from];
            }
            const t = cloud.blendProgress;
            return values[from] + (values[to] - values[from]) * t * t * (3 - 2 * t);
        };
        // Sets the radius and the brightness at once (mount, resize, a rebuilt cloud) or lets them follow over `dt`
        // seconds.
        const applyFit = (dt: number) => {
            const follow = dt > 0 ? 1 - Math.exp(-dt / FIT_FOLLOW_SECONDS) : 1;
            fit += (formationTarget(fits, fit) - fit) * follow;
            alpha += (formationTarget(formationAlpha, alpha) - alpha) * follow;
            cloud.setFormationAlpha(alpha);
            shellRadius = bassInkSceneConfig.cloud.radius * fit;
            cloud.setRadius(shellRadius);
            // The core is a share of the shell's world radius (framing.ts checks its envelope at that size), not of the fit
            // multiplier.
            core.setRadius(shellRadius * coreConfig.radiusScale);
        };
        computeFits(size.width, size.height);
        applyFit(0);

        // The palette the cloud is drawn with. It is written straight from the pickers every frame and never faded
        // across a formation transition, so a picker change shows at full strength on the next frame.
        const paletteShown = createPalette();
        // The three picked colors (linear) and the hex strings they were parsed from, so a string is parsed only when
        // the control changes. Empty strings never match a control value, so the first write parses all three.
        const pickedColors = [new THREE.Color(), new THREE.Color(), new THREE.Color()] as const;
        const pickedHex = ['', '', ''];
        let huePhase = 0;
        const parsePicked = (index: number, hex: string) => {
            if (hex === pickedHex[index]) return;
            pickedHex[index] = hex;
            // Color.set reads a CSS hex as sRGB and stores it in linear light, as the cubes visualizer does.
            pickedColors[index].set(hex);
        };
        const writePicked = (out: PalettePair) => {
            const picked = valuesRef.current;
            parsePicked(0, picked.colorA);
            parsePicked(1, picked.colorB);
            parsePicked(2, picked.colorC);
            writeCustomPalette(pickedColors, huePhase, out);
        };
        writePicked(paletteShown);

        // Compared with the cue's counter each frame to notice a new transition without events or allocation.
        let seenTransitions = cue.transitionCount;

        let lastBrightness = 0;
        let lastKickStrength = 0;

        // DEV only: reports the set logic's latest values to the telemetry recorder.
        let unregisterProbe: (() => void) | undefined;
        if (import.meta.env.DEV) {
            unregisterProbe = registerTelemetryProbe(
                'bass-ink',
                [
                    'in',
                    'out',
                    'fast',
                    'slow',
                    'ratio',
                    'novelty',
                    'phase',
                    'tension',
                    'grants',
                    'lockWeight',
                    'kicks',
                    'transitions',
                    'formation',
                    'tempoConf',
                    'beats',
                    'mid',
                    'gateOpen',
                    'gateIn',
                    'gateRaw',
                    'sceneBuiltAt',
                    'swell',
                    'glow',
                    'fit',
                    'huePhase',
                    'sprayBursts',
                    'sprayLive',
                    'postActive',
                    'viewTilt',
                    'viewYaw',
                    'orbitAngle',
                    'orbitSpeed',
                    'enhancedActive',
                    'renderScale',
                    'focused',
                    'field',
                    'detail',
                    'stars',
                    'coreSwell',
                    'aurora',
                    'auroraSway',
                    'auroraCalm',
                    'rawSwell',
                    'swellBump',
                    'songEnergy',
                    'tempoRate',
                    'drift',
                    'secLevel',
                    'secTrend',
                    'secPhase',
                    'coreGate',
                    'presenceSmooth',
                    'corePulse',
                ],
                (out) => {
                    out[0] = rig.bassLevel;
                    out[1] = lastBrightness;
                    out[2] = reactions.energy.fast;
                    out[3] = reactions.energy.slow;
                    out[4] = reactions.energy.ratio;
                    out[5] = rhythm.state.novelty;
                    out[6] = rig.director.phaseCode;
                    out[7] = cue.tension;
                    out[8] = brightnessMix.grantCount;
                    out[9] = rig.clock.beatLockWeight;
                    out[10] = kickRing.count;
                    out[11] = cue.transitionCount;
                    out[12] = cue.formationIndex;
                    out[13] = rhythm.state.tempoConfidence;
                    out[14] = rhythm.state.beatCount;
                    out[15] = reactions.mid;
                    out[16] = rig.gateOpen ? 1 : 0;
                    out[17] = rig.gateIn;
                    out[18] = rig.gateRaw;
                    out[19] = onRecordingClock(sceneBuiltMs, analyserRef.current?.context.currentTime);
                    out[20] = reactions.swell;
                    out[21] = reactions.glow;
                    // The applied radius over the base radius, and the color cycle's position.
                    out[22] = fit;
                    out[23] = huePhase;
                    out[24] = spray.burstCount;
                    out[25] = spray.liveCount;
                    out[26] = post.active ? 1 : 0;
                    out[27] = viewAngles.tilt;
                    out[28] = viewAngles.yaw;
                    out[29] = orbitAngle;
                    out[30] = orbitSpeed;
                    out[31] = enhancedLook?.enabled ? 1 : 0;
                    out[32] = enhancedLook ? enhancedLook.renderScale : 1;
                    out[33] = focusedMode ? 1 : 0;
                    out[34] = field.newestMean();
                    // How uneven the focused outline is: the columns' mean distance from their mean. 0 is a round shell
                    // that only grows and shrinks; the rest is shape the eye has to follow (0 in the standard look).
                    let mean = 0;
                    for (let column = 0; column < focusedTargets.length; column++) mean += focusedTargets[column];
                    mean /= focusedTargets.length;
                    let detail = 0;
                    for (let column = 0; column < focusedTargets.length; column++) {
                        detail += Math.abs(focusedTargets[column] - mean);
                    }
                    // Without a source the targets are not written and would report the last frame's shape.
                    out[35] = focusedMode && analyserRef.current ? detail / focusedTargets.length : 0;
                    // The stars' mean followed level: how much of the music's detail the background is showing.
                    const sparks = dust.sparkLevels;
                    let stars = 0;
                    for (let g = 0; g < DUST_SPARK_GROUPS; g++) stars += sparks[g];
                    out[36] = stars / DUST_SPARK_GROUPS;
                    // The swell the core shows (its heavy follower in the focused look), beside `swell`, the shell's.
                    out[37] = coreSwell;
                    // The aurora's overall brightness (0 while it is off) and the phase of its sideways sway.
                    out[38] = valuesRef.current.aurora ? auroraUniforms.intensity : 0;
                    out[39] = auroraUniforms.sway;
                    // How calm the music is for the aurora (1 no drum movement, 0 a busy groove; 0 while it is off).
                    out[40] = valuesRef.current.aurora ? auroraUniforms.calm : 0;
                    // The gate bump's unshaped value (what the glow, the ripple and the spray read) and the swell bump.
                    out[41] = reactions.rawSwell;
                    out[42] = rig.swellBump;
                    // The aurora's song energy, tempo rate and drift phase (0 while it is off).
                    const auroraShown = valuesRef.current.aurora;
                    out[43] = auroraShown ? auroraInput.energy : 0;
                    out[44] = auroraShown ? auroraInput.tempoRate : 0;
                    out[45] = auroraShown ? auroraUniforms.drift : 0;
                    out[46] = reactions.section.level;
                    out[47] = reactions.section.trend;
                    out[48] = reactions.section.phase;
                    out[49] = reactions.coreGate ? 1 : 0;
                    // The smoothed presence the standard shell is gated by, beside the hub's own (bass-source `presence`).
                    out[50] = rig.shapedPresence;
                    out[51] = reactions.corePulse;
                },
            );
        }

        // The enhanced look (C3): loaded with a dynamic import the first time it is wanted, so standard mode never fetches
        // it, then built once and switched with flags. A software renderer never loads it.
        let enhancedLook: BassInkEnhancedHandle | undefined;
        let enhancedLoading = false;
        // Set by a failed load or build; cleared when the preference goes off, so turning it on again retries once.
        let enhancedFailed = false;
        let enhancedStatus: EnhancedGraphicsStatus | undefined;
        const reportEnhanced = (next: EnhancedGraphicsStatus | undefined) => {
            if (next === enhancedStatus) return;
            enhancedStatus = next;
            onEnhancedStatusRef.current?.(next);
        };
        const currentMaterials = () => ({
            shell: cloud.material,
            core: core.material,
            dust: dust.material,
            spray: spray.material,
        });
        const failEnhanced = (error: unknown) => {
            enhancedFailed = true;
            console.warn('Bass ink: the enhanced look could not be loaded; using the standard look.', error);
            reportEnhanced('error');
        };
        const loadEnhanced = () => {
            enhancedLoading = true;
            reportEnhanced('loading');
            import('./enhanced/bassInkEnhanced')
                .then((module) => {
                    enhancedLoading = false;
                    // A late import after unmount is dropped; nothing was built yet, so nothing leaks.
                    if (signal.aborted) return;
                    try {
                        enhancedLook = module.buildBassInkEnhanced(
                            { renderer, post, size: lastSize },
                            currentMaterials(),
                        );
                    } catch (error) {
                        failEnhanced(error);
                    }
                })
                .catch((error: unknown) => {
                    enhancedLoading = false;
                    if (!signal.aborted) failEnhanced(error);
                });
        };
        const updateEnhanced = (frameSeconds: number) => {
            const wanted = enhancedRef.current && !software;
            if (!wanted) {
                enhancedFailed = false;
                enhancedLook?.setEnabled(false);
                reportEnhanced(undefined);
                return;
            }
            if (enhancedFailed) return;
            // A shader of the look failed while rendering; the look already went back to the standard shaders and logged
            // it. It stays failed (the same sources would fail again), so turning the preference off and on reports the
            // error again instead of retrying.
            if (enhancedLook?.failed) {
                enhancedFailed = true;
                reportEnhanced('error');
                return;
            }
            if (!enhancedLook) {
                if (!enhancedLoading) loadEnhanced();
                return;
            }
            enhancedLook.setEnabled(true);
            // The second bloom follows the Glow control like the standard one, never the music.
            enhancedLook.setGlow(valuesRef.current.glow);
            enhancedLook.step(frameSeconds);
            reportEnhanced('ready');
        };

        // Last, so a setup that throws leaves no listener behind: useThreeScene only calls dispose on a handle it got, and
        // it does not abort the signal when the setup throws.
        motionQuery?.addEventListener('change', onMotionChange);

        return {
            camera,

            update: (_time, delta) => {
                const values = valuesRef.current;
                const locked = cameraLockedRef.current;
                orbit.setLocked(locked);
                // Locking again puts the camera back at its starting spot, exactly as Reset view does; otherwise the
                // dragged pose would stay and Reset view would still show.
                if (locked && !wasLocked) resetCamera();
                // Unlocking holds the camera wherever the auto-orbit left it, which is off the starting pose, so Reset view
                // shows at once instead of only after the first drag.
                if (!locked && wasLocked) orbit.checkChanged();
                wasLocked = locked;

                // Focused reacts to the hub's layers; full reads the analyser's spectrum. The rig carries the levels over a
                // switch; the ripple is written as is, so for its first frames after a switch it eases in like the
                // spectrum would, rather than snapping the rim.
                const focused = values.focused;
                if (focused !== focusedMode) {
                    focusedMode = focused;
                    switchEaseSeconds = rigConfig.switchEaseSeconds;
                }
                const source = analyserRef.current;
                rigInput.analyser = source;
                rigInput.rawDeltaSeconds = delta / 1000;
                rigInput.focused = focused;
                rigInput.reducedMotion = reducedMotion;
                // The aurora measures its calm with the layers' percussive balance.
                rigInput.layersWanted = values.aurora;
                rig.step(rigInput);
                const { now, dt } = rig;
                const { state } = rhythm;
                const swell = focused ? reactions.swell : reactions.shellSwell;
                sectionReadout.level = reactions.section.level;
                sectionReadout.trend = reactions.section.trend;
                sectionReadout.phase = reactions.section.phase;
                sectionReadout.coreGate = reactions.coreGate ? 1 : 0;
                if (source && focused) {
                    // The shell's only outline is a ripple on this frame's swell, written as is: the swell is already
                    // smooth, and the field's own release made the shell fall later than the core.
                    // Under reduced motion the lobes hold still; they still rise and fall with the swell.
                    stepFocusedRipple(reactions.rawSwell, reducedMotion ? 0 : now, focusedTargets);
                    field.write(focusedTargets, dt, switchEaseSeconds > 0);
                }
                switchEaseSeconds = Math.max(0, switchEaseSeconds - dt);
                // The strength a flash asks for is the kick's own first frame; the ring raises it for a moment after.
                if (reactions.kickFired) lastKickStrength = reactions.kickStrength;

                // A density change rebuilds the cloud, but only once the slider has rested, so dragging it does not
                // recompile the shader on every step. The wait counts scene time, so no timer outlives the scene. A
                // fade in progress is never cut: the rebuild waits for it, which keeps its formation and its timing.
                const wantedPoints = pointCountFor(values.density, software);
                if (wantedPoints !== pendingPoints) {
                    pendingPoints = wantedPoints;
                    pendingSeconds = 0;
                } else {
                    pendingSeconds += dt;
                }
                if (wantedPoints !== builtTotal && pendingSeconds >= DENSITY_SETTLE_SECONDS && !cloud.transitioning) {
                    // The new objects are built before the old ones are freed, so the shader programs are reused.
                    const next = new InkCloud(shellPointsFor(wantedPoints), formationSeed, pointSizeLimit);
                    const nextCore = buildCore(wantedPoints);
                    const nextDust = buildDust(wantedPoints);
                    // The spray pool's size does not depend on density, so it is kept and live bursts finish. The dust
                    // carries its twinkle phase over so the rebuild shows no jump.
                    nextDust.carryFrom(dust);
                    scene.remove(cloud.object, core.object, dust.object);
                    cloud.dispose();
                    core.dispose();
                    dust.dispose();
                    cloud = next;
                    core = nextCore;
                    dust = nextDust;
                    builtTotal = wantedPoints;
                    enhancedLook?.setMaterials(currentMaterials());
                    cloud.setViewport(pixelHeight(viewHeight), cameraConfig.fov);
                    cloud.setSwell(swell);
                    cloud.object.rotation.set(
                        bassInkSceneConfig.cloud.tilt + viewAngles.tilt,
                        drift + viewAngles.yaw,
                        0,
                    );
                    syncRotation();
                    // A rebuilt cloud shows the formation the director is on, so nothing seems to change.
                    cloud.showFormation(cue.formationIndex, formationSeed);
                    scene.add(cloud.object, core.object, dust.object);
                    applyFit(0);
                }

                // Fill the next formation ahead of time, while no fade is running.
                if (!cloud.transitioning && cloud.preparedIndex !== cue.nextFormationIndex) {
                    cloud.prepareFormation(cue.nextFormationIndex, formationSeed + cue.transitionCount);
                }
                if (cue.transitionCount !== seenTransitions) {
                    seenTransitions = cue.transitionCount;
                    // The target is the director's next formation; a restart mid-fade bakes the picture first.
                    if (cloud.preparedIndex !== cue.nextFormationIndex) {
                        cloud.prepareFormation(cue.nextFormationIndex, formationSeed + cue.transitionCount);
                    }
                    cloud.beginTransition(cue.transitionStart, cue.transitionSeconds);
                }
                // The picked colors drive the palette every frame, with no fade over a transition, so a picker change
                // made at any moment shows at full strength on the next frame.
                huePhase = advanceHuePhase(huePhase, values.colorSpeed, dt);
                writePicked(paletteShown);

                // The aurora hears only this frame's mids and highs (and the bar and section), after the tints above so
                // it shows this frame's colors. Off, none of it runs and the curtain is hidden.
                const auroraOn = values.aurora;
                const style = parseAuroraStyle(values.auroraStyle);
                if (style !== auroraStyle) {
                    auroraStyle = style;
                    aurora.object3d.removeFromParent();
                    aurora.dispose();
                    aurora = buildAurora(style);
                    attachAurora(aurora);
                    auroraFade = 0;
                }
                if (auroraOn && !auroraWasOn) auroraFade = 0;
                auroraWasOn = auroraOn;
                auroraFade = Math.min(1, auroraFade + dt / auroraTunnelConfig.switchFadeSeconds);
                aurora.setFade(auroraFade);
                aurora.setEnabled(auroraOn);
                // A shape transition jumps the hyperspeed tunnel (contract C8): the warp follows the cloud's fade, and
                // reduced motion or the aurora off keep it at 0. Set before the update below, which reads its drift phase.
                tunnelWarp.step(cloud.transitioning, cloud.blendProgress, dt, auroraOn && !reducedMotion);
                if (tunnel) tunnel.setWarp(tunnelWarp.level, tunnelWarp.phase);
                if (auroraOn) {
                    const snapshot = hub.snapshot;
                    readAuroraBands(source ? snapshot.bands : silentBands, auroraInput);
                    auroraInput.barPhase = snapshot.beat.barPhase;
                    auroraInput.sectionChangeCount = snapshot.section.changeCount;
                    auroraInput.cameraAzimuth = Math.atan2(camera.position.x, camera.position.z);
                    auroraInput.dt = dt;
                    auroraInput.reducedMotion = reducedMotion;
                    // The percussive balance, which tells a drum groove from a calm passage. With no source it is 0, so
                    // the aurora turns calm, as the other inputs go to zero.
                    auroraInput.percussive = source ? layersReader.layers.percussive : 0;
                    stepAuroraDrive(
                        rig.absoluteBands.mids,
                        rig.absoluteBands.highs,
                        state.bpm,
                        state.tempoConfidence,
                        dt,
                        auroraDrive,
                        auroraInput,
                        // The set's phase leads the aurora (dim and slow in warm-up and cool-down, brightest at the
                        // peak). With no source, or with the kill switch off, no phase is given and the aurora fades
                        // back to following the music's energy alone.
                        source && bassInkConfig.sectionPhase.enabled ? reactions.section.phase : undefined,
                    );
                    mapAurora(auroraInput, auroraState, auroraUniforms);
                    aurora.setTints(paletteShown);
                    aurora.update(auroraUniforms);
                }

                // The turns read the drift the tunnel shows (the mapper's plus the warp's), so a warp counts as fast too.
                tunnelTurn.step(dt, auroraUniforms.drift + tunnelWarp.phase, auroraOn && !reducedMotion);

                brightnessMix.update(cue, reactions.kickFired, lastKickStrength, now, dt, values.intensity);
                // After the kick flash, so a kick and a bass pulse on one frame share the soft cap in that order.
                brightnessMix.requestBassGlow(reactions.glow, now, values.intensity);
                lastBrightness = brightnessMix.level;

                // The glints add a little light, so they follow the flash intensity like every other brightness term.
                cloud.setTexture(reactions.mid, reactions.high * values.intensity, values.turbulence);
                core.setTexture(reactions.mid, reactions.high * values.intensity, values.turbulence);
                cloud.setSpectrum(field.texture, field.headCoordinate, spectrumSpan);
                core.setSpectrum(field.texture, field.headCoordinate, spectrumSpan);
                // The core takes the swell with more weight in the focused look, so the two shapes move in step but look
                // like two materials. There the heavy body follows the swell only while the pulse's gate is open (so
                // silence lets the core rest), and the shown core is the larger of that body and the high-band pulse.
                // The standard look shows the pulse itself (scaled by the section phase) and holds the body there, so
                // the focused look picks up without a jump; for the ease after a switch the body keeps following, so the
                // core settles onto the pulse rather than snapping to it. (The focused look has no beat punch.)
                const pulseShown = reactions.corePulse * reactions.phaseScale;
                if (focused) {
                    coreBody = stepInertia(coreSwellBody, reactions.coreGate ? reactions.swell : 0, dt);
                    coreSwell = Math.max(coreBody, pulseShown);
                } else if (switchEaseSeconds > 0) {
                    coreBody = stepInertia(coreSwellBody, pulseShown, dt);
                    coreSwell = coreBody;
                } else {
                    coreBody = pulseShown;
                    coreSwell = pulseShown;
                    holdInertia(coreSwellBody, pulseShown);
                }
                cloud.setPunch(reactions.beatPunch);
                core.setPunch(reactions.beatPunch);
                // The shell keeps the tuned swell (smoothed presence, no phase scale); the core above takes the pulse.
                cloud.setSwell(swell);
                core.setSwell(coreSwell);
                // One body in the focused look: the shell's kickwave runs faster by the core's size, and a little slower
                // by how much more the core swells than the shell right now, so the two rims as drawn this frame (the
                // core's at its own, heavier swell) are reached at the same moment; only the shell ripples. The scale is
                // set anew each frame and a front's place is its age times it, so while the core catches up with a swell
                // the shell's ring speeds up and slows a little: the match is per frame, close rather than exact. The
                // standard look keeps both at their own. Here, after a density rebuild, so a new cloud never renders a
                // frame without it.
                const shellWave =
                    (1 + bassInkSceneConfig.cloud.swellAmplitude * reactions.swell) /
                    ((1 + coreConfig.swellAmplitude * coreBody) * coreConfig.radiusScale);
                cloud.setResponse(focused ? shellWave : 1, 1);
                core.setResponse(1, focused ? 0 : 1);
                cloud.update(cue, reactions.breath, kickRing, paletteShown, lastBrightness, now);
                core.update(cue, reactions.breath, kickRing, paletteShown, lastBrightness, now);
                applyFit(dt);
                // The cloud turns slowly; rotating the object (not the camera) keeps the orbit's reset position.
                drift += values.cameraDrift * cameraConfig.driftSpeed * dt;
                // The swing is full at the control's default and above, and off at 0, so a still view stays still.
                const swingAmount = Math.min(1, Math.max(0, values.cameraDrift / bassInkSceneConfig.view.fullAtDrift));
                viewSwing.step(cue, now, swingAmount, viewAngles);
                cloud.object.rotation.set(bassInkSceneConfig.cloud.tilt + viewAngles.tilt, drift + viewAngles.yaw, 0);
                syncRotation();

                // The camera's orbit: unlocked means the orbit controls own the camera, so nothing is written and
                // nothing advances.
                combinedLevel = smoothCombined(combinedLevel, reactions.bands.combined, dt);
                if (locked) {
                    orbitSpeed = orbitAngularSpeed(combinedLevel, values.cameraDrift, orbitSpeed, dt, reducedMotion);
                    orbitAngle = stepOrbitAngle(orbitAngle, orbitSpeed, dt);
                    placeCamera();
                }
                // The tunnel is posed after the camera has moved this frame (the auto-orbit above, or the orbit controls
                // before the frame), so it never trails the view by a frame and slips against the ink.
                // The turns bank the posed cone about its far end, so its near end swings across the camera (turnTunnel).
                if (tunnel && values.aurora) {
                    poseTunnel(camera.position, orbitTarget, tunnel.object3d);
                    turnTunnel(tunnel.object3d, tunnelTurn.pitch, tunnelTurn.yaw, tunnelTurn.roll);
                }

                // A bass hit throws points off the shell, from where its points are now (its local, unrotated space).
                if (sprayTrigger.step(reactions.rawSwell, now)) {
                    // Bursts leave from the drawn (squeezed) surface; the cap at 1 keeps them inside the rest radius.
                    const surface = Number.isFinite(cloud.surfaceScale) ? Math.min(1, cloud.surfaceScale) : 1;
                    spray.emit(cloud, shellRadius * surface, sprayPerBurst, now, reactions.rawSwell);
                }
                // With the hyperspeed tunnel on, the specks fly off into orbit with its streaks (contract C7). Reduced motion
                // keeps them plain: the orbit is added motion. The level eases both ways, so switching the style or the
                // aurora never snaps live specks to a new path.
                const orbitWanted = tunnel !== undefined && values.aurora && !reducedMotion ? 1 : 0;
                const orbitStep = dt / auroraTunnelConfig.switchFadeSeconds;
                sprayOrbit =
                    orbitWanted > sprayOrbit
                        ? Math.min(orbitWanted, sprayOrbit + orbitStep)
                        : Math.max(orbitWanted, sprayOrbit - orbitStep);
                sprayAxis.subVectors(camera.position, orbitTarget);
                spray.setOrbit(sprayOrbit, orbitTarget, sprayAxis, shellRadius);
                spray.update(now, paletteShown, values.intensity);
                // With reduced motion the stars get no levels, so they settle back to the plain slow twinkle: the
                // sparks make single points flicker faster, which is motion the user asked not to see.
                const sparking = focused && !reducedMotion;
                dust.update(now, reactions.high, paletteShown, sparking ? reactions.detail : undefined);

                postSettings.trails = values.trails;
                postSettings.glow = values.glow;
                post.apply(postSettings);
                updateEnhanced(delta / 1000);
                // The curtain follows the look that is actually on: a disabled or failed enhanced look returns it to the
                // standard one, and a software renderer gets the cheapest.
                if (software) {
                    aurora.setVariant('software');
                } else if (enhancedLook?.enabled) {
                    aurora.setVariant('rich', richLevelFor(enhancedLook.renderScale));
                } else {
                    aurora.setVariant('standard');
                }

                if (import.meta.env.DEV) {
                    tickTelemetry(delta / 1000);
                }
            },

            render: () => post.render(),

            resize: (next) => {
                // A hidden or collapsed container reports a zero side; keep the previous fit rather than fitting to 0.
                if (!(next.width > 0 && next.height > 0)) return;
                viewHeight = next.height;
                lastSize = { width: next.width, height: next.height };
                cloud.setViewport(pixelHeight(viewHeight), cameraConfig.fov);
                core.setViewport(pixelHeight(viewHeight), cameraConfig.fov);
                dust.setViewport(pixelHeight(viewHeight), cameraConfig.fov);
                spray.setViewport(pixelHeight(viewHeight), cameraConfig.fov);
                computeFits(next.width, next.height);
                applyFit(0);
                post.setSize(next);
                auroraAspect = next.width / next.height;
                aurora.setAspect(auroraAspect);
                enhancedLook?.setSize(next);
            },

            dispose: () => {
                motionQuery?.removeEventListener('change', onMotionChange);
                orbit.dispose();
                field.dispose();
                cloud.dispose();
                core.dispose();
                dust.dispose();
                spray.dispose();
                aurora.object3d.removeFromParent();
                aurora.dispose();
                // Before the post: the look takes its passes out of the composer and frees them itself.
                enhancedLook?.dispose();
                enhancedLook = undefined;
                post.dispose();
                unregisterProbe?.();
            },
        };
    });

    const resetView = useCallback(() => resetViewRef.current(), []);
    return { resetView, section };
}
