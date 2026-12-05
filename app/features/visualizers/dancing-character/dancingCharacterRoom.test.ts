import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { BoilerRoom } from './dancingCharacterRoom';
import { computeFraming } from './dancingCharacterFraming';
import { createTubeLayout, layoutTubes } from './dancingCharacterRoomPatterns';
import type { ClubPalette } from './dancingCharacterPalette';
import { dancingCharacterControls } from './dancingCharacterControls';
import {
    CAMERA_ELEVATION,
    CAMERA_FAR,
    CAMERA_FOV,
    CAMERA_NEAR,
    NOMINAL_CHARACTER_SIZE,
    ROOM_FOG_FAR,
    ROOM_HALF_EXTENT,
    ROOM_HEIGHT,
    ROOM_IDLE_MAX,
    ROOM_IDLE_MIN,
    ROOM_MAX_LUMA_STEP,
    ROOM_MIN_ASPECT,
    ROOM_TUBE_LAYER,
    ROOM_TUBES_ENHANCED,
    ROOM_TUBES_STANDARD,
} from './dancingCharacterConfig';

// Counts the objects created through three's constructors, so a spec can prove update allocates none. The subclasses
// behave exactly like the originals.
const constructed = vi.hoisted(() => ({ color: 0, vector: 0, matrix: 0, quaternion: 0, euler: 0 }));
vi.mock('three', async (importOriginal) => {
    const actual = await importOriginal<typeof import('three')>();
    return {
        ...actual,
        Color: class extends actual.Color {
            constructor(...args: ConstructorParameters<typeof actual.Color>) {
                super(...args);
                constructed.color++;
            }
        },
        Vector3: class extends actual.Vector3 {
            constructor(...args: ConstructorParameters<typeof actual.Vector3>) {
                super(...args);
                constructed.vector++;
            }
        },
        Matrix4: class extends actual.Matrix4 {
            constructor() {
                super();
                constructed.matrix++;
            }
        },
        Quaternion: class extends actual.Quaternion {
            constructor(...args: ConstructorParameters<typeof actual.Quaternion>) {
                super(...args);
                constructed.quaternion++;
            }
        },
        Euler: class extends actual.Euler {
            constructor(...args: ConstructorParameters<typeof actual.Euler>) {
                super(...args);
                constructed.euler++;
            }
        },
    };
});

const FRAME = 1 / 60;

function palette(rainbow = true): ClubPalette {
    return { rainbow, hueOffset: 0.1, floor: new THREE.Color('#2b3a55'), accent: new THREE.Color('#ff7ab6') };
}

function setup() {
    const scene = new THREE.Scene();
    const room = new BoilerRoom(scene);
    return { scene, room };
}

// Every visible mesh below the scene: each one is a draw call.
function meshes(scene: THREE.Scene): THREE.Mesh[] {
    const found: THREE.Mesh[] = [];
    scene.traverseVisible((object) => {
        if ((object as THREE.Mesh).isMesh) found.push(object as THREE.Mesh);
    });
    return found;
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('BoilerRoom build', () => {
    it('lays out the tubes the patterns module gives for each detail', () => {
        const { room } = setup();
        const layout = createTubeLayout(ROOM_TUBES_ENHANCED);
        expect(room.detail).toBe('standard');
        expect(room.glow).toBe('none');
        expect(room.tubeCount).toBe(layoutTubes('standard', layout));
        expect(room.tubeCount).toBeLessThanOrEqual(ROOM_TUBES_STANDARD);
        expect(room.tubes.count).toBe(room.tubeCount);
        room.setDetail('enhanced');
        expect(room.detail).toBe('enhanced');
        expect(room.tubeCount).toBe(layoutTubes('enhanced', layout));
        expect(room.tubes.count).toBe(room.tubeCount);
        room.setDetail('standard');
        expect(room.tubeCount).toBe(layoutTubes('standard', layout));
    });

    it('does not rebuild when the detail is unchanged', () => {
        const { room } = setup();
        const tubes = room.tubes;
        room.setDetail('standard');
        expect(room.tubes).toBe(tubes);
        room.setDetail('enhanced');
        expect(room.tubes).not.toBe(tubes);
    });

    it('puts the tubes on the tube layer only, with their own unlit fog-free material', () => {
        const { scene, room } = setup();
        room.setGlow('halo');
        const tubeMeshes = [room.tubes, ...meshes(scene).filter(isHalo)];
        expect(tubeMeshes).toHaveLength(2);
        for (const mesh of tubeMeshes) {
            expect(mesh.layers.isEnabled(ROOM_TUBE_LAYER)).toBe(true);
            expect(mesh.layers.isEnabled(0)).toBe(false);
        }
        expect(room.materials.tube.fog).toBe(false);
        expect(room.materials.halo?.fog).toBe(false);
        expect(room.materials.halo?.depthWrite).toBe(false);
        expect(room.materials.halo?.blending).toBe(THREE.AdditiveBlending);
    });

    it('casts no shadows', () => {
        const { scene } = setup();
        for (const mesh of meshes(scene)) expect(mesh.castShadow).toBe(false);
    });

    it('moves the whole room with the feet', () => {
        const { scene, room } = setup();
        room.setFloorY(-0.9);
        expect(scene.children[0].position.y).toBe(-0.9);
    });
});

function isHalo(mesh: THREE.Mesh): boolean {
    return (mesh as THREE.InstancedMesh).isInstancedMesh && (mesh.material as THREE.Material).transparent;
}

describe('BoilerRoom glow', () => {
    it('adds and removes a halo that shares the tubes colors and matrices, and frees it', () => {
        const { scene, room } = setup();
        const before = meshes(scene).length;
        room.setGlow('halo');
        expect(room.glow).toBe('halo');
        expect(meshes(scene)).toHaveLength(before + 1);
        const halo = meshes(scene).find(isHalo) as THREE.InstancedMesh;
        expect(halo.instanceColor).toBe(room.tubes.instanceColor);
        expect(halo.instanceMatrix).toBe(room.tubes.instanceMatrix);
        expect(halo.count).toBe(room.tubeCount);
        const geometryDispose = vi.spyOn(halo.geometry, 'dispose');
        const materialDispose = vi.spyOn(halo.material as THREE.Material, 'dispose');
        // Adding it again changes nothing.
        room.setGlow('halo');
        expect(meshes(scene)).toHaveLength(before + 1);
        room.setGlow('none');
        expect(room.glow).toBe('none');
        expect(room.materials.halo).toBeNull();
        expect(meshes(scene)).toHaveLength(before);
        expect(geometryDispose).toHaveBeenCalled();
        expect(materialDispose).toHaveBeenCalled();
        // The tubes keep their buffers.
        expect(room.tubes.instanceColor).not.toBeNull();
        expect(room.tubes.instanceMatrix.array.length).toBe(room.tubeCount * 16);
        // Removing it twice is harmless.
        room.setGlow('none');
    });

    it('keeps the halo across a detail change, rebuilt for the new tube count', () => {
        const { room } = setup();
        room.setGlow('halo');
        room.setDetail('enhanced');
        expect(room.glow).toBe('halo');
        const halo = room.tubes.parent!.children.find((child) => isHalo(child as THREE.Mesh)) as THREE.InstancedMesh;
        expect(halo.count).toBe(room.tubeCount);
        expect(halo.instanceColor).toBe(room.tubes.instanceColor);
    });
});

describe('BoilerRoom update', () => {
    it('allocates nothing and writes the same color array every call', () => {
        const { room } = setup();
        const p = palette();
        room.update(0.3, 0.5, FRAME, 0.4, false, p);
        const colors = room.tubes.instanceColor!;
        const array = colors.array;
        const before = { ...constructed };
        const arrayConstructor = vi.spyOn(globalThis, 'Float32Array');
        for (let i = 0; i < 20; i++) room.update(0.3 + i * 0.01, 0.5, FRAME, 0.4, i % 2 === 0, p);
        expect(constructed).toEqual(before);
        expect(arrayConstructor).not.toHaveBeenCalled();
        expect(room.tubes.instanceColor).toBe(colors);
        expect(colors.array).toBe(array);
        expect(colors.version).toBeGreaterThan(0);
    });

    it('moves the mean base level at most ROOM_MAX_LUMA_STEP per update, though the beat arrives at once', () => {
        const { room } = setup();
        const p = palette();
        room.update(undefined, 0, FRAME, 0, false, p);
        let previous = room.meanBase;
        for (let i = 0; i < 300; i++) {
            room.update(i < 150 ? (i / 30) % 1 : undefined, i < 150 ? 1 : 0, FRAME, 0, false, p);
            expect(Math.abs(room.meanBase - previous)).toBeLessThanOrEqual(ROOM_MAX_LUMA_STEP + 1e-4);
            previous = room.meanBase;
        }
    });

    it('stays inside the idle band on silence, and the flash rides on top of the base', () => {
        const { room } = setup();
        const p = palette();
        for (let i = 0; i < 600; i++) room.update(undefined, 0, FRAME, 0, false, p);
        expect(room.meanLevel).toBeGreaterThanOrEqual(ROOM_IDLE_MIN);
        expect(room.meanLevel).toBeLessThanOrEqual(ROOM_IDLE_MAX);
        const base = room.meanBase;
        room.update(undefined, 0, FRAME, 1, false, p);
        expect(room.meanLevel).toBeGreaterThan(base * 2);
    });

    it('colors the tubes from the fixed palette too, and ignores updates after dispose', () => {
        const { room } = setup();
        room.update(undefined, 0, FRAME, 0, false, palette(false));
        const array = Array.from(room.tubes.instanceColor!.array);
        expect(array.some((value) => value > 0)).toBe(true);
        room.dispose();
        const colors = Float32Array.from(array);
        room.update(0.5, 1, FRAME, 1, false, palette(false));
        expect(Array.from(room.tubes.instanceColor!.array)).toEqual(Array.from(colors));
    });

    it('keeps the mean on target when the lowest tubes are clamped', () => {
        const { room } = setup();
        const p = palette();
        // A beat that starts right away: the raw mean jumps up, the shift is negative and clamps the idle tubes.
        room.update(undefined, 0, FRAME, 0, false, p);
        const start = room.meanBase;
        room.update(0.5, 1, FRAME, 0, false, p);
        expect(room.meanBase).toBeCloseTo(start + ROOM_MAX_LUMA_STEP, 3);
    });
});

describe('BoilerRoom dispose', () => {
    it('removes every object it added and frees every geometry and material, once', () => {
        const { scene, room } = setup();
        room.setGlow('halo');
        const found = meshes(scene);
        const geometries = new Set(found.map((mesh) => mesh.geometry));
        const materials = new Set(found.flatMap((mesh) => [mesh.material as THREE.Material]));
        const geometrySpies = [...geometries].map((geometry) => vi.spyOn(geometry, 'dispose'));
        const materialSpies = [...materials].map((material) => vi.spyOn(material, 'dispose'));
        expect(geometries.size).toBe(4 + 0);
        room.dispose();
        expect(scene.children).toHaveLength(0);
        for (const spy of [...geometrySpies, ...materialSpies]) expect(spy).toHaveBeenCalled();
        const calls = geometrySpies.map((spy) => spy.mock.calls.length);
        room.dispose();
        expect(geometrySpies.map((spy) => spy.mock.calls.length)).toEqual(calls);
        room.setDetail('enhanced');
        room.setGlow('halo');
        expect(scene.children).toHaveLength(0);
    });

    it('counts few draw calls: at most 6 in standard with the halo, at most 10 in enhanced', () => {
        const { scene, room } = setup();
        room.setGlow('halo');
        expect(meshes(scene).length).toBeLessThanOrEqual(6);
        room.setDetail('enhanced');
        expect(meshes(scene).length).toBeLessThanOrEqual(10);
    });
});

// AC1: the camera is always inside the room, with every wall in the clear range of the camera and the fog.
describe('room size against the camera', () => {
    const zoomControl = dancingCharacterControls.find((control) => control.key === 'zoom');
    if (!zoomControl || zoomControl.type !== 'range') throw new Error('the zoom control is missing');
    const { width, height, depth } = NOMINAL_CHARACTER_SIZE;
    const box = new THREE.Box3(
        new THREE.Vector3(-width / 2, -height / 2, -depth / 2),
        new THREE.Vector3(width / 2, height / 2, depth / 2),
    );
    const center = new THREE.Vector3();
    const farthest = computeFraming(box, CAMERA_FOV, ROOM_MIN_ASPECT, zoomControl.min, center);
    // The closest orbit: most zoomed in, a very wide view, and the bass dolly at its largest.
    const closest = computeFraming(box, CAMERA_FOV, 3, zoomControl.max, center) * (1 - 0.25);

    it('keeps the farthest auto orbit well inside the walls', () => {
        expect(farthest).toBeLessThan(ROOM_HALF_EXTENT - 2);
    });

    it('keeps the farthest corner within the fog and the far plane at any azimuth', () => {
        const horizontal = Math.cos(CAMERA_ELEVATION) * farthest;
        const cameraY = center.y + Math.sin(CAMERA_ELEVATION) * farthest;
        // Room heights are above the feet, which sit half the dancer's height under the framing center.
        const feetY = center.y - height / 2;
        const ceilingY = feetY + ROOM_HEIGHT;
        const worst = Math.hypot(
            horizontal + ROOM_HALF_EXTENT * Math.SQRT2,
            Math.max(cameraY - feetY, ceilingY - cameraY),
        );
        expect(worst).toBeLessThan(ROOM_FOG_FAR);
        expect(worst).toBeLessThan(CAMERA_FAR);
    });

    it('keeps the nearest wall beyond the near plane at the closest orbit', () => {
        const horizontal = Math.cos(CAMERA_ELEVATION) * Math.max(farthest, closest);
        expect(ROOM_HALF_EXTENT - horizontal).toBeGreaterThan(CAMERA_NEAR);
        expect(ROOM_HALF_EXTENT - Math.cos(CAMERA_ELEVATION) * closest).toBeGreaterThan(CAMERA_NEAR);
    });

    it('keeps the camera height between the floor and the ceiling at every orbit', () => {
        const feetY = center.y - height / 2;
        for (const distance of [closest, farthest]) {
            const y = center.y + Math.sin(CAMERA_ELEVATION) * distance - feetY;
            expect(y).toBeGreaterThan(0);
            expect(y).toBeLessThan(ROOM_HEIGHT);
        }
    });
});
