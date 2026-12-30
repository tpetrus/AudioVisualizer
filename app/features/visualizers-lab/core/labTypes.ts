import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { RangeControl } from '~/components/ControlPanel/controls';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import type { ReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import type { ShapeChangeState } from '~/features/visualizers/shared/reactions/shapeChanges';

// Contracts C2 and C3 of docs/plans/visualizer-lab (frozen by the orchestrator). Contract C1, the signals every
// prototype reads, now lives in ~/features/visualizers/hub-signals/hubSignalTypes. The sliders are contract C1 of
// docs/plans/lab-cat-visualizers, and LabFrame is contract C3 of docs/plans/lab-bass-ink-data.

// Contract C2: one concept of the lab. `create` builds its content in `scene` (or in its own targets) once.
export interface LabPrototype {
    // Stable id, used in ?p=<id>. Lowercase words joined by hyphens.
    readonly id: string;
    // Shown on the switcher button.
    readonly label: string;
    // True when the prototype needs float or half-float color render targets; without them the lab shows a notice
    // instead of creating it.
    readonly needsFloatTargets?: boolean;
    // Sliders the lab shows while this prototype is selected: a module-level constant. Their values reach update()
    // through LabFrame.params.
    readonly controls?: readonly RangeControl[];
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

// The two settings every concept shares, kept for the page session so concepts are compared under the same ones.
export interface LabSettings {
    // Which data the reactions come from: the hub's musical layers (true) or the full spectrum (false), as in bass ink.
    readonly focused: boolean;
    // 0..1, how strong the scene-wide flash and the high-band glints are; 0 turns them off.
    readonly intensity: number;
}

// What the host passes beside the signals: one object, reused every frame.
//
// A concept takes its bass, kicks, mids, highs, detail, spectrum, section phase and cue from `reactions` and nowhere else,
// so it reacts as bass ink does and the Focused setting changes all of it. From HubSignals it may still read time,
// beatPhase, barPhase, beatPosition, tempo, locked, snareStrength, snareAge, lead, leadHue, brightness, sectionCount,
// sectionAge and flash. docs/agents/lab-concepts.md suggests what to drive with each.
//
// Light: exposure, environment, background and any other large-area light change only with HubSignals.flash, which the
// host has already scaled by the intensity. High-band light uses `glint`. The kick, the core pulse, the spectrum and the
// glow have no flash limit, so they may drive motion, size and small local light only.
export interface LabFrame {
    // The slider values by control key; the controls' defaults until the owner moves one.
    readonly params: Readonly<Record<string, number>>;
    // The set director's cue and the age of its latest shape change (a drop or a song change): `reactions.shape`.
    readonly shape: Readonly<ShapeChangeState>;
    // Bass ink's reactions to the music (contract C2).
    readonly reactions: ReactionSignals;
    readonly settings: LabSettings;
    // The visitor prefers less motion: hold what the detail and the spectrum drive. Followed live.
    readonly reducedMotion: boolean;
    // 0..1, `reactions.high` scaled by the intensity: the level for glints and other high-band light.
    readonly glint: number;
}

export interface LabInstance {
    // The camera the host renders with; the host keeps its aspect ratio in step with the canvas.
    camera: PerspectiveCamera;
    // Called once per frame with the frame's signals and the frame delta in seconds, clamped to 0..SIGNAL_MAX_DT. The
    // host always passes `frame`; an instance that reads it falls back to restingLabFrame without one.
    update(signals: Readonly<HubSignals>, dtSeconds: number, frame?: Readonly<LabFrame>): void;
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
