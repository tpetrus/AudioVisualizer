import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { RangeControl } from '~/components/ControlPanel/controls';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import type { ShapeChangeState } from '~/features/visualizers/shared/reactions/shapeChanges';

// Contracts C2 and C3 of docs/plans/visualizer-lab (frozen by the orchestrator). Contract C1, the signals every
// prototype reads, now lives in ~/features/visualizers/hub-signals/hubSignalTypes. The sliders and LabFrame are contract
// C1 of docs/plans/lab-cat-visualizers.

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

// What the host passes beside the signals: one object, reused every frame.
export interface LabFrame {
    // The slider values by control key; the controls' defaults until the owner moves one.
    readonly params: Readonly<Record<string, number>>;
    // The set director's cue and the age of its latest shape change (a drop or a song change), as in bass ink.
    readonly shape: Readonly<ShapeChangeState>;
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
