import * as THREE from 'three';
import type { RhythmState } from '~/features/rhythm/types';
import { disposeScene } from '~/lib/three/disposeScene';
import {
    AUTO_DANCE,
    BODY_MATERIAL_NAMES,
    CALM_DANCE_ID,
    CALM_DANCE_WEIGHT,
    CAMERA_ELEVATION,
    CLUB_REDUCED_MOTION_FLASH_STRENGTH,
    DANCE_CLOCK_SECONDS,
    DANCE_REQUIRED_BONES,
    DANCES,
    FADE_IN_SECONDS,
    MAX_FRAME_DT,
    NATIVE_BPM,
    NOMINAL_CHARACTER_SIZE,
    type DanceId,
} from './dancingCharacterConfig';
import { ClubSet } from './dancingCharacterClub';
import {
    createDanceDirector,
    createDanceDirectorOutput,
    type DanceDirector,
    type DanceDirectorInput,
    type DanceDirectorOutput,
} from './dancingCharacterDirector';
import { fadeSeconds } from './dancingCharacterFade';
import type { DancingCharacterSettings } from './dancingCharacterControls';
import { computeFraming } from './dancingCharacterFraming';
import { applyRelaxedHands } from './dancingCharacterHands';
import { addShowPush, stepCameraDolly } from './dancingCharacterCamera';
import { DropEffects } from './dancingCharacterDropEffects';
import type { IntensityReading } from './dancingCharacterIntensity';
import { ShowChoreography, type ShowInput } from './dancingCharacterShow';
import type { ShowFrame } from './dancingCharacterShowFrame';
import { ShowRig } from './dancingCharacterShowRig';
import { createBassGateState, forgetBassline, stepBassGate } from '~/features/rhythm/bassGate';
import { orbitAngularSpeed } from './dancingCharacterOrbit';
import { computeDanceTiming, createDanceTimingResult, createDanceTimingState } from './dancingCharacterSync';

export interface DancingCharacterFrame {
    // Seconds since the last frame, for the animation, the sync and the envelopes: the caller caps it at MAX_FRAME_DT.
    dt: number;
    // The same gap as measured, not capped. The bass gate runs on the audio clock's real time, so a long frame has to
    // reach it whole (the gate clamps only its own envelopes); a value that is not finite counts as 0.
    gateDt: number;
    // Read only; the caller has already called tracker.updatePhase().
    rhythm: RhythmState;
    // 0..1 from the audio hub's low end through the shared bass envelope (0 when there is no source).
    bass: number;
    settings: DancingCharacterSettings;
    cameraLocked: boolean;
    // The Dance setting: AUTO_DANCE, a dance id, or anything else (which counts as AUTO_DANCE). Undefined is AUTO_DANCE.
    danceSelection?: string;
    // How intense the music is (the hook steps it). Undefined is no music: the club then looks as it always has.
    intensity?: IntensityReading;
}

const NO_INTENSITY: IntensityReading = { level: 0, phase: 0, build: 0, dropCount: 0, dropAge: Infinity };

// Look-and-feel numbers that only this scene uses; the shared tuning constants are in dancingCharacterConfig.ts.

// The rainbow accent's saturation and lightness: vivid, and bright enough to read on the dark floor.
const RAINBOW_SATURATION = 0.9;
const RAINBOW_LIGHTNESS = 0.6;
// The hemisphere light is only a faint fill: the club is dark.
const HEMISPHERE_INTENSITY = 0.35;
// Rim light: a dim base so the accent color always tints the edges, plus a flash on the bass (point light units).
const RIM_BASE_INTENSITY = 12;
const RIM_FLASH_INTENSITY = 40;
// The bass bump setting goes up to 2, so the pulse is bounded at that.
const MAX_BASS_BUMP = 2;
// Poses sampled per beat of every clip to find the box the camera must fit. A limb moves little in a quarter of a beat,
// and each sample skins the whole 16,000-vertex figure, so this keeps the one-time cost small.
const MEASURE_SAMPLES_PER_BEAT = 4;
// Smallest scale during the fade-in; zero would make the model matrix singular.
const MIN_FADE_SCALE = 0.001;

interface TintedMaterial {
    material: THREE.MeshStandardMaterial;
    // The material's color as shipped, so the body color multiplies it instead of compounding frame after frame.
    original: THREE.Color;
}

function isStandardMaterial(material: THREE.Material): material is THREE.MeshStandardMaterial {
    return (material as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;
}

export interface DancingCharacterSceneOptions {
    // True when the visitor asked the system for reduced motion: the club's flashes then show at a lower strength.
    reducedMotion?: boolean;
}

// The lights that only a show brings (the extra beams, the jets and the confetti), for the enhanced look: it draws more
// of them and keeps their colors from being tone mapped.
export interface ShowStage {
    readonly materials: readonly THREE.Material[];
    setDetail(detail: 'standard' | 'enhanced'): void;
}

export class DancingCharacterScene {
    readonly lookTarget = new THREE.Vector3(0, 0, 0);

    private readonly scene: THREE.Scene;
    private readonly camera: THREE.PerspectiveCamera;
    private readonly club: ClubSet;
    private readonly rig: ShowRig;
    private readonly effects: DropEffects;
    private readonly choreography = new ShowChoreography();
    private readonly showInput: ShowInput = {
        signal: NO_INTENSITY,
        intensity: 0,
        strobe: false,
        reducedMotion: false,
        downbeatCount: 0,
        barLocked: false,
        flashCount: 0,
    };
    private readonly lights: THREE.Object3D[] = [];
    private readonly rimLight: THREE.PointLight;
    private readonly keyLightObject: THREE.DirectionalLight;

    // Camera state.
    private readonly framingBox = new THREE.Box3();
    private readonly framingCenter = new THREE.Vector3();
    private azimuth = 0;
    private orbitSpeed = 0;
    private distance = 1;
    private distanceZoom = NaN;
    private distanceAspect = NaN;
    private zoom: number;

    // Character state.
    private model: THREE.Group | null = null;
    private mixer: THREE.AnimationMixer | null = null;
    // One action per loaded dance (all on `mixer`), with that dance's beats and length in seconds at the same index.
    private danceActions: THREE.AnimationAction[] = [];
    private danceIds: DanceId[] = [];
    private danceBeats: number[] = [];
    private danceLengths: number[] = [];
    // Index of the dance at full weight once any fade finishes, and of the one fading out (-1 when there is no fade).
    private activeIndex = 0;
    // The dance a fresh load starts with, which a restart in Auto returns to.
    private initialIndex = 0;
    private fadeFromIndex = -1;
    // A switch asked for while a fade runs, started when that fade ends (-1 when none), so the weights never jump.
    private pendingIndex = -1;
    // 0..1 of the cross-fade that is running; the weights are 1 - fadeProgress and fadeProgress.
    private fadeProgress = 1;
    // The one clock every clip is read from, in seconds of clip time, wrapping at DANCE_CLOCK_SECONDS (the longest clip,
    // which every clip's length divides). Each clip plays at this time modulo its own length, so the phase is the same
    // before and after a switch and the bar lines of all clips coincide.
    private danceTime = 0;
    private director: DanceDirector<DanceId> | null = null;
    private directorOut: DanceDirectorOutput<DanceId> | null = null;
    private readonly directorIn: DanceDirectorInput = {
        selection: AUTO_DANCE,
        beatCount: 0,
        downbeatCount: 0,
        meterLocked: false,
        songChangeCount: 0,
    };
    private baseScale = 1;
    private baseX = 0;
    private baseY = 0;
    private baseZ = 0;
    private fadeElapsed = 0;
    private tinted: TintedMaterial[] = [];

    // Per-frame scratch, preallocated so update() allocates nothing.
    // The timing state and result, the clip position given to the timing this frame, the bass gate and its latest
    // output and tempo lock are public only so DEV telemetry can read them.
    public readonly timingState = createDanceTimingState();
    public readonly timing = createDanceTimingResult();
    public clipPhase = 0;
    public readonly bassGate = createBassGateState();
    public gateOutput = 0;
    public gateTempoLocked = false;
    private readonly bodyTint = new THREE.Color();
    private lastBodyColor = '';
    private lastAccentColor = '';
    // The accent shared by the club's ripple and the rim light, and the rainbow's current hue (0..1).
    private readonly accent = new THREE.Color();
    private accentHue = 0;
    private lastFloorColor = '';
    private disposed = false;

    constructor(
        scene: THREE.Scene,
        camera: THREE.PerspectiveCamera,
        settings: DancingCharacterSettings,
        options: DancingCharacterSceneOptions = {},
    ) {
        this.scene = scene;
        this.camera = camera;
        this.zoom = settings.zoom;

        // The club owns the background and the haze; the lights below keep the dancer clearly lit in the dark room.
        this.club = new ClubSet(scene);
        this.club.setViewer(camera.position);
        this.rig = new ShowRig(scene, camera.position);
        this.effects = new DropEffects(scene, camera.position);
        if (options.reducedMotion) this.setReducedMotion(true);

        // Dim, so the room reads as dark; the key light does the work on the dancer.
        const hemisphere = new THREE.HemisphereLight(0xffffff, 0x223344, HEMISPHERE_INTENSITY);
        const key = new THREE.DirectionalLight(0xffffff, 2);
        key.position.set(3, 6, 4);
        // Behind and to the side of the default view, so the accent color outlines the dancer.
        this.rimLight = new THREE.PointLight(0xffffff, RIM_BASE_INTENSITY, 0, 2);
        this.rimLight.position.set(-2.5, 1.5, -2.5);
        this.keyLightObject = key;
        this.lights.push(hemisphere, key, this.rimLight);
        scene.add(hemisphere, key, this.rimLight);

        // Until a model loads, frame a box the size of the dancer so the camera starts in a sensible place.
        const { width, height, depth } = NOMINAL_CHARACTER_SIZE;
        this.framingBox.min.set(-width / 2, -height / 2, -depth / 2);
        this.framingBox.max.set(width / 2, height / 2, depth / 2);
        this.placeFloor(-height / 2);

        this.applyColors(settings, 0);
        this.refreshDistance();
        this.writeCameraPose(0);
    }

    // The key light, read-only for the enhanced look, which turns its shadows on and fits its shadow camera.
    get keyLight(): THREE.DirectionalLight {
        return this.keyLightObject;
    }

    // The club, read-only for the enhanced look.
    get clubSet(): ClubSet {
        return this.club;
    }

    // The show's own lights, for the enhanced look.
    get showStage(): ShowStage {
        return {
            materials: [...this.rig.materials, ...this.effects.materials],
            setDetail: (detail) => {
                this.rig.setDetail(detail);
                this.effects.setDetail(detail);
            },
        };
    }

    // What the music's intensity asked for in the last frame. Read-only, for DEV telemetry and tests.
    get show(): Readonly<ShowFrame> {
        return this.choreography.frame;
    }

    // The visitor's reduced-motion preference, which may change while the scene runs: softer flashes, slow fades in the
    // room and, from the next frame on, none of the show's motion.
    setReducedMotion(reduced: boolean): void {
        this.showInput.reducedMotion = reduced;
        this.club.setFlashStrength(reduced ? CLUB_REDUCED_MOTION_FLASH_STRENGTH : 1);
        this.club.setReducedMotion(reduced);
    }

    // The widest the current dance ever gets, in world space at full size (a nominal dancer until a model loads).
    // The enhanced look fits its shadow camera to this, not to the model: a new model starts scaled almost to nothing
    // for its fade-in, so its own box would be a point at the feet. Read-only.
    get danceBounds(): THREE.Box3 {
        return this.framingBox;
    }

    // `dances` are the loader's clips, which stay owned by the loader result: they hold no GPU resources, and the mixer
    // is dropped with the character. With none, the model keeps its rest pose, which still renders. The materials named
    // in `bodyMaterialNames` are the ones the Skin tint colors. The result says whether the model can dance: `danced`
    // is false when no clip loaded or a bone every dance drives is missing (those bones are listed in `missing`), so
    // the caller can fall back to another character instead of showing a figure that stands still.
    setCharacter(
        model: THREE.Group,
        dances: ReadonlyMap<DanceId, THREE.AnimationClip> = new Map(),
        bodyMaterialNames: readonly string[] = BODY_MATERIAL_NAMES,
    ): { danced: boolean; missing: string[] } {
        // Like dispose(), a call after disposal does nothing, so a late load cannot put a figure back into a dead scene.
        if (this.disposed) return { danced: false, missing: [] };
        this.disposeCharacter();

        // The loader's materials may be shared with the caller, so tint copies, never the originals.
        this.tinted = [];
        model.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (!mesh.isMesh) return;
            const cloned = Array.isArray(mesh.material)
                ? mesh.material.map((material) => material.clone())
                : mesh.material.clone();
            mesh.material = cloned;
            for (const material of Array.isArray(cloned) ? cloned : [cloned]) {
                if (isStandardMaterial(material) && bodyMaterialNames.includes(material.name)) {
                    this.tinted.push({ material, original: material.color.clone() });
                }
            }
        });
        this.lastBodyColor = '';

        this.model = model;
        this.scene.add(model);

        // The capture has no finger data, so the hands are relaxed once here (also with no dances loaded, for the rest
        // pose) and before the measuring below, which then includes them.
        applyRelaxedHands(model);

        // The model has no animation of its own: the dances come from the loader, one action each, all on one mixer.
        this.buildDances(model, dances);

        // Measure at the model's own scale across the whole dance (the arms swing outside the bind pose), then move
        // the framing center to the world origin, which is where the orbit controls look.
        model.position.set(0, 0, 0);
        this.baseScale = model.scale.x;
        const box = this.measureDance(model);
        const height = box.max.y - box.min.y;
        computeFraming(box, this.camera.fov, this.camera.aspect, this.zoom, this.framingCenter);
        this.baseX = -this.framingCenter.x;
        this.baseY = -this.framingCenter.y;
        this.baseZ = -this.framingCenter.z;
        box.translate(this.framingCenter.negate());
        this.placeFloor(-height / 2);
        this.distanceZoom = NaN;

        this.timingState.locked = false;
        forgetBassline(this.bassGate);
        this.fadeElapsed = 0;
        this.applyModelTransform(0);
        this.refreshDistance();

        // Once per load, so the temporary set and list are fine. Tracks of a missing bone silently bind to nothing.
        const boneNames = new Set(this.collectBones(model).map((bone) => bone.name));
        const missing = DANCE_REQUIRED_BONES.filter((bone) => !boneNames.has(bone));
        return { danced: this.danceActions.length > 0 && missing.length === 0, missing };
    }

    // One looping action per loaded dance, in the registry's order (which is also the Auto rotation order). All play at
    // once with weights 0 or 1 (a cross-fade is the only time two are above 0), so a switch never has to start one.
    private buildDances(model: THREE.Group, dances: ReadonlyMap<DanceId, THREE.AnimationClip>): void {
        this.danceActions = [];
        this.danceIds = [];
        this.danceBeats = [];
        this.danceLengths = [];
        this.director = null;
        this.directorOut = null;
        this.fadeFromIndex = -1;
        this.pendingIndex = -1;
        this.fadeProgress = 1;
        this.danceTime = 0;
        const loaded = DANCES.filter((dance) => dances.has(dance.id));
        if (loaded.length === 0) return;

        const mixer = new THREE.AnimationMixer(model);
        for (const dance of loaded) {
            const action = mixer.clipAction(dances.get(dance.id) as THREE.AnimationClip);
            action.setLoop(THREE.LoopRepeat, Infinity);
            action.play();
            this.danceActions.push(action);
            this.danceIds.push(dance.id);
            this.danceBeats.push(dance.beats);
            this.danceLengths.push((dance.beats * 60) / NATIVE_BPM);
        }
        this.mixer = mixer;

        // The calm dance first, or the first loaded one when it did not load.
        this.initialIndex = Math.max(this.danceIds.indexOf(CALM_DANCE_ID), 0);
        this.activeIndex = this.initialIndex;
        this.director = createDanceDirector<DanceId>(
            this.danceIds,
            DANCES.map((dance) => dance.id),
        );
        this.directorOut = createDanceDirectorOutput<DanceId>(this.danceIds[this.activeIndex]);
    }

    // Puts every action at the shared clock's time and its current weight, and applies the pose. A zero step: the clock,
    // not the mixer, decides where each clip is.
    private applyDancePose(): void {
        const actions = this.danceActions;
        for (let i = 0; i < actions.length; i++) {
            let weight = 0;
            if (i === this.activeIndex) weight = this.fadeFromIndex < 0 ? 1 : this.fadeProgress;
            else if (i === this.fadeFromIndex) weight = 1 - this.fadeProgress;
            actions[i].weight = weight;
            actions[i].time = this.danceTime % this.danceLengths[i];
        }
        this.mixer?.update(0);
    }

    // The bones of the model's skeleton, in skeleton order. The dressed dancer has several skinned meshes that all share
    // one skeleton, so a bone is collected once however many meshes use it. Runs once per load.
    private collectBones(model: THREE.Group): THREE.Bone[] {
        const bones = new Set<THREE.Bone>();
        model.traverse((object) => {
            if (!(object as THREE.SkinnedMesh).isSkinnedMesh) return;
            for (const bone of (object as THREE.SkinnedMesh).skeleton.bones) bones.add(bone);
        });
        return [...bones];
    }

    // Unions the model's box over evenly spaced moments of every clip into `framingBox`, each clip alone at full weight,
    // so the box holds the widest any dance ever gets; then puts the active dance back at time 0. Runs once per load, so
    // the temporary box is fine.
    private measureDance(model: THREE.Group): THREE.Box3 {
        const box = this.framingBox;
        const pose = new THREE.Box3();
        let first = true;
        const sample = (): void => {
            model.updateMatrixWorld(true);
            // Precise: a skinned mesh caches its bounding box, so the default mode would measure the first pose over and
            // over. The precise mode skins every vertex, which for this 16,000-vertex dressed figure costs little.
            pose.setFromObject(model, true);
            if (first) box.copy(pose);
            else box.union(pose);
            first = false;
        };
        const mixer = this.mixer;
        if (!mixer) {
            sample();
            return box;
        }
        for (let clip = 0; clip < this.danceActions.length; clip++) {
            for (let i = 0; i < this.danceActions.length; i++) this.danceActions[i].weight = i === clip ? 1 : 0;
            const samples = this.danceBeats[clip] * MEASURE_SAMPLES_PER_BEAT;
            for (let i = 0; i < samples; i++) {
                mixer.setTime((this.danceLengths[clip] * i) / samples);
                sample();
            }
        }
        // Back to the start of the active dance, which also applies its first pose so the model is not left in a
        // measuring pose until the next frame.
        this.danceTime = 0;
        this.applyDancePose();
        model.updateMatrixWorld(true);
        return box;
    }

    update(frame: DancingCharacterFrame): void {
        const dt = Math.min(Math.max(frame.dt, 0), MAX_FRAME_DT);
        const { settings, rhythm } = frame;
        this.zoom = settings.zoom;

        // 1. Dance.
        const timing = this.timing;
        timing.normalizedBpm = undefined;
        const director = this.director;
        const directorOut = this.directorOut;
        if (this.mixer && director && directorOut) {
            // Which dance plays. A switch starts a cross-fade from the old dance, on a bar line chosen by the director.
            const input = this.directorIn;
            input.selection = frame.danceSelection ?? AUTO_DANCE;
            input.beatCount = rhythm.beatCount;
            input.downbeatCount = rhythm.downbeatCount;
            input.meterLocked = rhythm.barPhase !== undefined;
            input.songChangeCount = rhythm.songChangeCount;
            director.update(input, directorOut);
            if (directorOut.switchNow) this.startFade(this.danceIds.indexOf(directorOut.active));

            // The timing sees the active dance's own length, so a bar line lands on the music's whatever the dance.
            const active = this.activeIndex;
            const length = this.danceLengths[active];
            this.clipPhase = (this.danceTime % length) / length;
            computeDanceTiming(rhythm, this.danceBeats[active], this.clipPhase, settings, this.timingState, dt, timing);

            // One step carries both the normal advance and the beat-phase nudge.
            const advance = dt * timing.timeScale + timing.phaseNudge * length;
            this.danceTime = (this.danceTime + advance + DANCE_CLOCK_SECONDS) % DANCE_CLOCK_SECONDS;
            if (this.fadeFromIndex >= 0) {
                this.fadeProgress += dt / fadeSeconds(timing.timeScale);
                if (this.fadeProgress >= 1) {
                    this.fadeProgress = 1;
                    this.fadeFromIndex = -1;
                    // The dance asked for during the fade starts now, from full weight, so nothing pops.
                    const pending = this.pendingIndex;
                    this.pendingIndex = -1;
                    this.startFade(pending);
                }
            }
            // The mocap dances always play at full combined weight: blending toward the rest pose would pull the arms
            // toward the bind pose. The dance weight from the timing only drives the club.
            this.applyDancePose();
        }

        // The raw bass is shown only once its kicks keep landing on the locked beat, so stray bass never moves anything.
        // Without a rig the timing result still says whether the tempo is locked (it stays undefined).
        const tempoLocked = timing.normalizedBpm !== undefined;
        const gateDt = Number.isFinite(frame.gateDt) ? Math.max(frame.gateDt, 0) : 0;
        const bass = stepBassGate(frame.bass, rhythm, tempoLocked, this.bassGate, gateDt);
        this.gateOutput = bass;
        this.gateTempoLocked = tempoLocked;

        // The show: what the music's intensity asks of the lights and the camera. The dancer and the gate never see it.
        const showInput = this.showInput;
        showInput.signal = frame.intensity ?? NO_INTENSITY;
        showInput.intensity = settings.intensity;
        showInput.strobe = settings.strobe;
        showInput.downbeatCount = rhythm.downbeatCount;
        showInput.barLocked = rhythm.barPhase !== undefined;
        showInput.flashCount = this.club.flashCount;
        this.choreography.step(showInput, dt);
        const show = this.choreography.frame;

        // The club: floor ripple and lights follow the beat phase, the flashes follow the gated bass. With no mixer (no
        // rig) the dancer is calm, so the club is too.
        this.club.update(rhythm.beatPhase, bass, this.mixer ? timing.danceWeight : CALM_DANCE_WEIGHT, dt, show);
        this.rig.update(show, this.club.beamPhase, this.club.flashLevel);
        this.effects.update(show);

        // 2. Bass.
        const bump = Math.min(Math.max(bass * settings.bassStrength, 0), MAX_BASS_BUMP);
        this.rimLight.intensity = RIM_BASE_INTENSITY + bump * RIM_FLASH_INTENSITY;
        if (this.model) {
            this.fadeElapsed += dt;
            this.applyModelTransform(Math.min(1, this.fadeElapsed / FADE_IN_SECONDS));
        }

        // 3. Camera. Unlocked means the orbit controls own the camera, so nothing is written and nothing advances.
        if (frame.cameraLocked) {
            this.orbitSpeed = orbitAngularSpeed(
                timing.normalizedBpm,
                settings.autoOrbit ? settings.orbitSpeed : 0,
                this.orbitSpeed,
                dt,
            );
            this.azimuth += this.orbitSpeed * show.orbitGain * dt;
            this.refreshDistance();
            const dolly = stepCameraDolly(bass, settings.bassCameraStrength, this.distance);
            this.writeCameraPose(addShowPush(dolly, show.pushFraction, this.zoom, this.distance), show.elevationOffset);
        }

        // 4. Colors.
        this.applyColors(settings, dt);
    }

    // Begins a cross-fade from the dance now at full weight to `to`. A fade still running (switches are at least a bar
    // apart and fades under a second, so only an odd tempo gets here) is left to finish and the switch waits for it:
    // restarting from the active dance would drop the fading-out dance's weight at once.
    private startFade(to: number): void {
        if (to < 0) return;
        if (this.fadeFromIndex >= 0) {
            this.pendingIndex = to === this.activeIndex ? -1 : to;
            return;
        }
        if (to === this.activeIndex) return;
        this.fadeFromIndex = this.activeIndex;
        this.activeIndex = to;
        this.fadeProgress = 0;
    }

    resize(): void {
        this.distanceAspect = NaN;
    }

    // Starts the dance over for a new source, so a track gets the same dance however long the page was open and whatever
    // played before: the clip position would otherwise carry over, and the bar lock takes seconds to correct it. Called
    // only when the source changes, and the weight is left to ease, so this is never a visible pop during a song.
    restartDance(): void {
        const director = this.director;
        const directorOut = this.directorOut;
        if (this.mixer && director && directorOut) {
            // The clock rewinds and the director forgets its counters. In Auto the rotation also goes back to the dance
            // a fresh load starts with, through the usual cross-fade; a manually chosen dance stays.
            this.danceTime = 0;
            director.restart(directorOut, this.danceIds[this.initialIndex]);
            this.startFade(this.danceIds.indexOf(directorOut.active));
            this.applyDancePose();
        }
        Object.assign(this.timingState, createDanceTimingState(), { danceWeight: this.timingState.danceWeight });
        this.choreography.reset();
    }

    resetOrbit(): void {
        this.azimuth = 0;
        this.orbitSpeed = 0;
        this.choreography.resetCamera();
        this.refreshDistance();
        this.writeCameraPose(0);
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.disposeCharacter();
        this.club.dispose();
        this.rig.dispose();
        this.effects.dispose();
        this.scene.remove(...this.lights);
    }

    private disposeCharacter(): void {
        const model = this.model;
        if (!model) return;
        this.mixer?.stopAllAction();
        this.mixer?.uncacheRoot(model);
        model.traverse((object) => {
            if ((object as THREE.SkinnedMesh).isSkinnedMesh) (object as THREE.SkinnedMesh).skeleton.dispose();
        });
        this.scene.remove(model);
        // disposeScene only traverses and reads `environment`/`background` (absent on a Group, so skipped), but it is
        // typed for a Scene; the cast avoids changing that shared helper for one caller.
        disposeScene(model as unknown as THREE.Scene);
        this.model = null;
        this.mixer = null;
        // The clips belong to the loader's result and hold no GPU resources, so only the references go.
        this.danceActions = [];
        this.danceIds = [];
        this.danceBeats = [];
        this.danceLengths = [];
        this.director = null;
        this.directorOut = null;
        this.tinted = [];
    }

    private placeFloor(feetY: number): void {
        this.club.setFloorY(feetY);
        this.rig.setFloorY(feetY);
        this.effects.setFloorY(feetY);
    }

    // Only the fade-in (a smoothstep from nearly nothing to full size) changes the model's size. The bass never scales
    // or lifts the dancer: she stays the same size with her feet on the floor, and the bass shows in the camera bump,
    // the rim light and the club's lights instead.
    private applyModelTransform(fade: number): void {
        const model = this.model;
        if (!model) return;
        model.scale.setScalar(this.baseScale * Math.max(MIN_FADE_SCALE, fade * fade * (3 - 2 * fade)));
        model.position.set(this.baseX, this.baseY, this.baseZ);
    }

    // The fitted distance only changes with the zoom or the aspect ratio, so it is cached between frames.
    private refreshDistance(): void {
        if (this.zoom === this.distanceZoom && this.camera.aspect === this.distanceAspect) return;
        this.distance = computeFraming(
            this.framingBox,
            this.camera.fov,
            this.camera.aspect,
            this.zoom,
            this.framingCenter,
        );
        this.distanceZoom = this.zoom;
        this.distanceAspect = this.camera.aspect;
    }

    // `dolly` is how far the bass and the show pull the camera in, in scene units, on top of the fitted distance, and
    // `tilt` is added to the camera's elevation in radians.
    private writeCameraPose(dolly: number, tilt = 0): void {
        const distance = this.distance - dolly;
        const elevation = CAMERA_ELEVATION + tilt;
        const horizontal = Math.cos(elevation) * distance;
        this.camera.position.set(
            Math.sin(this.azimuth) * horizontal,
            Math.sin(elevation) * distance,
            Math.cos(this.azimuth) * horizontal,
        );
        this.camera.lookAt(this.lookTarget);
    }

    // The floor and skin colors change rarely, so each string is compared with the last applied one before any color
    // work happens. The accent either cycles through the hues (rainbow, `rainbowSpeed` full cycles per second) or is
    // the static accent color; either way the club's ripple and the rim light share it.
    private applyColors(settings: DancingCharacterSettings, dt: number): void {
        if (settings.floorColor !== this.lastFloorColor) {
            this.lastFloorColor = settings.floorColor;
            this.club.setFloorColor(settings.floorColor);
        }
        if (settings.accentRainbow) {
            this.accentHue = (this.accentHue + Math.max(0, settings.rainbowSpeed) * Math.max(0, dt)) % 1;
            this.accent.setHSL(this.accentHue, RAINBOW_SATURATION, RAINBOW_LIGHTNESS);
            this.lastAccentColor = '';
        } else if (settings.accentColor !== this.lastAccentColor) {
            this.lastAccentColor = settings.accentColor;
            this.accent.set(settings.accentColor);
        }
        this.club.setAccentColor(this.accent);
        this.club.setRainbow(settings.accentRainbow, this.accentHue);
        this.rimLight.color.copy(this.accent);
        if (settings.bodyColor !== this.lastBodyColor) {
            this.lastBodyColor = settings.bodyColor;
            this.bodyTint.set(settings.bodyColor);
            for (const { material, original } of this.tinted) {
                material.color.copy(original).multiply(this.bodyTint);
            }
        }
    }
}
