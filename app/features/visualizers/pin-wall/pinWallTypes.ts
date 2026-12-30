import type * as THREE from 'three';
import type { SectionPhase } from '~/features/rhythm/sectionEnergy';
import type { PinGrid } from './pinWallField';

// Frozen contracts C1, C2 and C3 of docs/plans/pin-wall/contracts.md, and the drive frame of
// docs/plans/pin-wall-energy/contracts.md. Type-only, so the eager pin-wall chunk can import
// it without pulling in the lazy enhanced look. A change here is an escalation to the orchestrator.

// 'low' on a software rasterizer (SwiftShader, llvmpipe: e2e and some CI machines), 'full' otherwise.
export type PinWallTier = 'full' | 'low';

// The four triangular wedges, each owning the pins between the two diagonals on its side.
export const WEDGE_TOP = 0;
export const WEDGE_RIGHT = 1;
export const WEDGE_BOTTOM = 2;
export const WEDGE_LEFT = 3;

// C1: what the fit needs to know about the fixed camera and the wall.
export interface WallView {
    fovDeg: number;
    // From the camera to the plane of the wall's rim (z = 0).
    distance: number;
    // How far the backing plates sit behind the resting tips, along z.
    backingOffset: number;
    // The pitch in use; the fit adds one pitch of margin.
    pitch: number;
}

// C1: half the wall's flat width and height in world units, centered on the camera's axis.
export interface WallExtent {
    halfWidth: number;
    halfHeight: number;
}

// C2: the pin set of one aspect ratio. Every per-pin array has `capacity` entries; only the first `count` are live.
// buildQuadrants fixes the pin set (it never depends on Depth); setDepth rewrites only `base`, `normal`, `seam` and the
// instance matrices.
export interface PinLayout {
    capacity: number;
    count: number;
    extent: WallExtent;
    // The pitch actually used: the tier's pitch, widened by sqrt(lattice count / cap) when the cap would be exceeded.
    pitch: number;
    pinRadius: number;
    // The lattice the pins were picked from (odd sizes, centered, so a column and a row pass through the apex).
    cols: number;
    rows: number;
    // Flat position (the wall seen head-on, before any tilt) in world units.
    flatX: Float32Array;
    flatY: Float32Array;
    // WEDGE_TOP..WEDGE_LEFT.
    wedge: Uint8Array;
    // The pin's lattice cell, row * cols + col, for remapping springs after a relayout.
    cell: Int32Array;
    // Written by setDepth: the resting tip position (xyz) on the wedge's plane, the wedge's unit normal (xyz, toward the
    // camera) and the 0..1 share of the reach the pin may use, attenuated toward the diagonals so tips across a seam
    // never meet.
    base: Float32Array;
    normal: Float32Array;
    seam: Float32Array;
    // The Depth setDepth last wrote.
    depth: number;
}

export interface BuildQuadrantsOptions {
    extent: WallExtent;
    pitch: number;
    // The most pins this tier may draw.
    cap: number;
    // The array size to allocate (at least cap). Pass the previous layout's capacity to keep one size across relayouts.
    capacity: number;
}

// The values the scene reads every frame, filled in place by the hook from the controls.
export interface PinWallSettings {
    // DEPTH_MIN..DEPTH_MAX world units.
    depth: number;
    // 0..1, scales REACH.
    relief: number;
    // Spring stiffness; damping follows from DAMPING_RATIO.
    stiffness: number;
}

// What the drive (pinWallDrive.ts) writes each frame and everything on the wall reads: one preallocated object.
export interface PinWallDriveFrame {
    // 0..1: how intense the music is, slew-limited, so brightness and travel can follow it directly.
    intensity: number;
    // The section energy tracker's phase, or undefined while there is no source.
    phase: SectionPhase | undefined;
    // Cycles of the drift bass ink's hyperspeed and spinning vortex share, added up while there is sound. Every slow
    // motion (light sweep, camera, wave travel, shapes) is a function of it, so they speed up and rest together.
    pace: number;
    // Seconds since the last big moment was launched (SIGNAL_NEVER before the first), its strength while it lasts (0
    // otherwise; damped under reduced motion), and the light envelope that follows from them.
    momentAge: number;
    momentStrength: number;
    momentSwell: number;
    // How far the sculptures press out, 0..1, which one shows and how far it has turned into the next.
    shapeWeight: number;
    shapeIndex: number;
    shapeBlend: number;
    // 0..1: the camera's push toward the wall.
    push: number;
}

// C3 seam: anything that adds to the pins' targets before the spring step (the enhanced look's ripples).
export interface PinWallTargetFx {
    addTargets(targets: Float32Array, grid: Readonly<PinGrid>, count: number, dt: number): void;
}

// The part of the PinWall scene class the enhanced look uses, so its types need no runtime import of the scene.
export interface PinWallLike {
    readonly mesh: THREE.InstancedMesh;
    // The four backing plates.
    readonly backing: THREE.Mesh;
    readonly layout: Readonly<PinLayout>;
    readonly grid: Readonly<PinGrid>;
    // Spring heights, 0..1, live for the first layout.count entries.
    readonly heights: Float32Array;
    // How far each pin stands out, 0..1 of its reach, and how hot it is, 0..1, as drawn this frame. Same live entries.
    readonly shown: Float32Array;
    // The height each pin is lit by: `shown` without the hits, plus as much of them as their own capped light lets in. Light
    // that followed `shown` itself would flash on every hit. Same live entries.
    readonly shade: Readonly<Float32Array>;
    // The bass's and the snare's light on each pin this frame, 0..1. Same live entries.
    readonly bassLit: Readonly<Float32Array>;
    readonly snareLit: Readonly<Float32Array>;
    // The newest bass hit, so the look's rings start with it.
    readonly bassHit: Readonly<{ age: number; size: number; lit: boolean }>;
    readonly heat: Float32Array;
    // Bumped whenever relayout changes the pin set, so the look can refresh anything sized or placed per pin.
    readonly layoutVersion: number;
    // Draws the pins with `material` instead of the base material; null restores the base material. The scene never
    // disposes an override.
    setMaterialOverride(material: THREE.Material | null): void;
}

export interface PinWallLights {
    key: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
    ambient: THREE.AmbientLight;
}

// C3: what createPinWallEnhanced is given.
export interface PinWallEnhancedContext {
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    wall: PinWallLike;
    lights: PinWallLights;
    tier: PinWallTier;
    // CSS pixels and the renderer's pixel ratio.
    width: number;
    height: number;
    pixelRatio: number;
    // Read once when the look is created; ripples and glow pulses are damped while true.
    reducedMotion: boolean;
}

// The enhanced-only controls, read every frame.
export interface PinWallEnhancedSettings {
    glow: number; // 0..1
    ripples: number; // 0..1
}

// C3: the enhanced look. The hook calls addTargets inside the scene's update (before the spring step), then update,
// then render instead of renderer.render. setTier follows a Quality change on a live look (shadows only on 'full').
// dispose puts back everything it changed (pin material, renderer, lights, scene) and frees its composer, render
// targets, PMREM texture, lights and meshes.
export interface PinWallEnhancedApi extends PinWallTargetFx {
    update(dt: number, settings: Readonly<PinWallEnhancedSettings>, drive: Readonly<PinWallDriveFrame>): void;
    setTier(tier: PinWallTier): void;
    resize(width: number, height: number): void;
    render(): void;
    dispose(): void;
}
