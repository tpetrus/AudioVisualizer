import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';

// Contracts C1, C2 and C3 of docs/plans/visualizer-lab (frozen by the orchestrator). They are additive-only until the
// last prototype merges: a field may be added, none renamed, removed or given a new meaning.

// Contract C1: what every prototype reads each frame. One preallocated object per lab canvas, written in place by
// LabSignalReader.read once per frame after the layer reader's update. Hold on to it; never copy it into React state.
//
// Dominant motion (decision D12) comes from the ungated `sub` and `bass` bands and the beat and bar phases; the
// salience-gated layers (`bassline`, `kickStrength`, `snareStrength`, `hats`, `lead`) read 0 on a steady part and are
// accents only.
export interface LabSignals {
    // 0..1, the hub's sub band (20-60 Hz) and bass band (130-300 Hz, HUB_BAND_EDGES_HZ), lightly smoothed. Ungated, so
    // a steady bassline keeps them up.
    sub: number;
    bass: number;
    // 0..1, the layer reader's gated bassline.
    bassline: number;
    // 0..1, the gated kick and snare layers (they rise on a hit and decay by its age). Local accents only: a
    // scene-wide brightness change must use `flash`.
    kickStrength: number;
    snareStrength: number;
    // Seconds since the newest kick and snare onset; LAB_NEVER before the first one.
    kickAge: number;
    snareAge: number;
    // 0..1, gated hats and lead layers.
    hats: number;
    lead: number;
    // 0..1 hue for the lead's color: a slow walk that speeds up with `lead`, offset by the spectral brightness.
    leadHue: number;
    // 0..1 spectral centroid (0 dark, 1 bright). A slow shaping signal.
    brightness: number;
    // 0..1 position in the beat and in the bar. While the tracker is not locked they come from `beatPosition`, so they
    // still move at a plausible rate.
    beatPhase: number;
    barPhase: number;
    // Held tempo in BPM, 0 while unknown.
    tempo: number;
    // True when the tracker has a tempo and a beat position.
    locked: boolean;
    // Beats travelled since the reader started: always increases, about tempo / 60 per second (120 BPM while the tempo
    // is unknown) and pulled toward the tracker's phase while locked. For motion locked to the beat, such as one rib per
    // beat.
    beatPosition: number;
    // The hub's song-change counter, and seconds since it last changed (LAB_NEVER until the first change seen after the
    // reader started, so mounting mid-song never plays a section transition).
    sectionCount: number;
    sectionAge: number;
    // 0..1, the one scene-wide flash level (contract C1's shared flash cap, AC9): rises only when the cap grants a kick,
    // snare or section flash, at most LAB_MAX_FLASHES_PER_SECOND times in any one-second window, then decays within
    // about a quarter second. Every prototype drives any global brightness change from this and nothing else.
    flash: number;
    // Flashes the cap would still grant in the current one-second window, 0..LAB_MAX_FLASHES_PER_SECOND.
    flashBudget: number;
    // Seconds since the reader started (the sum of the clamped frame deltas). For shader time and slow drifts.
    time: number;
}

// Contract C2: one concept of the lab. `create` builds its content in `scene` (or in its own targets) once.
export interface LabPrototype {
    // Stable id, used in ?p=<id>. Lowercase words joined by hyphens.
    readonly id: string;
    // Shown on the switcher button.
    readonly label: string;
    // True when the prototype needs float or half-float color render targets; without them the lab shows a notice
    // instead of creating it.
    readonly needsFloatTargets?: boolean;
    create(context: LabContext): LabInstance;
}

export interface LabContext {
    // The scene useThreeScene renders (unless the instance supplies `render`) and disposes with disposeScene on
    // teardown, so meshes added to it need no dispose of their own.
    scene: Scene;
    renderer: WebGLRenderer;
    budget: LabBudget;
    // The canvas size in CSS pixels and the renderer's pixel ratio when the instance is created. `resize` follows later
    // changes.
    width: number;
    height: number;
    pixelRatio: number;
}

export interface LabInstance {
    // The camera the host renders with; the host keeps its aspect ratio in step with the canvas.
    camera: PerspectiveCamera;
    // Called once per frame with the frame's signals and the frame delta in seconds, clamped to 0..LAB_MAX_DT.
    update(signals: Readonly<LabSignals>, dtSeconds: number): void;
    // Draws the frame instead of renderer.render(scene, camera), for prototypes that own their pass order.
    render?(): void;
    // The canvas's new size in CSS pixels and the renderer's pixel ratio.
    resize(width: number, height: number, pixelRatio: number): void;
    // Frees every geometry, material, texture and render target the instance created that disposeScene(scene) does not
    // reach (render targets, private scenes, uniform textures).
    dispose(): void;
}

// Contract C3: the device facts every prototype maps to its own numbers.
export type LabTier = 'full' | 'low';

export interface LabBudget {
    // 'low' on a software rasterizer (SwiftShader, llvmpipe: e2e and some CI machines), 'full' otherwise.
    tier: LabTier;
    // Whether color render targets of that type can be drawn to.
    halfFloat: boolean;
    float: boolean;
}

// Seconds used for "never happened" ages, so shaders and maths get a finite number.
export const LAB_NEVER = 1e3;
// The largest frame delta the host passes on: a hidden tab or a breakpoint must not make a simulation jump.
export const LAB_MAX_DT = 1 / 30;
// The shared flash cap (AC9).
export const LAB_MAX_FLASHES_PER_SECOND = 3;
