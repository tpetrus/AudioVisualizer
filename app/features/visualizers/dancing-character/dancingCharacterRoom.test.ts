import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { BoilerRoom } from './dancingCharacterRoom';
import { createConcreteTexture, mapWorldUvs } from './dancingCharacterRoomSurfaces';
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
    ROOM_TEXTURE_SIZE,
    ROOM_TEXTURE_TILE,
    ROOM_TRUSS_COUNT,
    ROOM_TRUSS_PANELS,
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

    it('draws the tubes and halo on the default layer, with their own unlit fog-free material', () => {
        const { scene, room } = setup();
        room.setGlow('halo');
        const tubeMeshes = [room.tubes, ...meshes(scene).filter(isHalo)];
        expect(tubeMeshes).toHaveLength(2);
        for (const mesh of tubeMeshes) {
            // The camera only draws layer 0, so anywhere else they would be invisible.
            expect(mesh.layers.isEnabled(0)).toBe(true);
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

describe('BoilerRoom warehouse', () => {
    it('builds steel trusses, columns and pipes into the one props InstancedMesh, with a box geometry', () => {
        const { scene } = setup();
        const props = meshes(scene).find(
            (mesh) =>
                (mesh as THREE.InstancedMesh).isInstancedMesh && !isHalo(mesh) && mesh.geometry.type === 'BoxGeometry',
        ) as THREE.InstancedMesh;
        expect(props).toBeDefined();
        // Per truss: two chords, the diagonals and two columns; two side girders; a few pipes on each wall.
        const perTruss = 2 + ROOM_TRUSS_PANELS + 2;
        expect(props.count).toBeGreaterThanOrEqual(ROOM_TRUSS_COUNT * perTruss);
        expect(props.count).toBeLessThanOrEqual(ROOM_TRUSS_COUNT * perTruss + 20);
        // Every member stays inside the room.
        const m = new THREE.Matrix4();
        const p = new THREE.Vector3();
        for (let i = 0; i < props.count; i++) {
            props.getMatrixAt(i, m);
            p.setFromMatrixPosition(m);
            expect(Math.abs(p.x)).toBeLessThan(ROOM_HALF_EXTENT);
            expect(Math.abs(p.z)).toBeLessThan(ROOM_HALF_EXTENT);
            expect(p.y).toBeGreaterThanOrEqual(0);
            expect(p.y).toBeLessThanOrEqual(ROOM_HEIGHT);
        }
    });
});

describe('BoilerRoom concrete texture', () => {
    it('makes one repeating sRGB mipmapped texture at construction and assigns it to the shell', () => {
        const { room } = setup();
        const map = room.materials.shell.map as THREE.DataTexture;
        expect(map).toBeInstanceOf(THREE.DataTexture);
        expect(map.image.width).toBe(ROOM_TEXTURE_SIZE);
        expect(map.image.height).toBe(ROOM_TEXTURE_SIZE);
        expect(map.wrapS).toBe(THREE.RepeatWrapping);
        expect(map.wrapT).toBe(THREE.RepeatWrapping);
        expect(map.colorSpace).toBe(THREE.SRGBColorSpace);
        expect(map.generateMipmaps).toBe(true);
        // A detail change rebuilds the tubes only, not the texture.
        room.setDetail('enhanced');
        room.update(0.3, 0.5, FRAME, 0.4, false, palette());
        expect(room.materials.shell.map).toBe(map);
    });

    it('is mottled, deterministic for a seed, and different for another', () => {
        const a = createConcreteTexture(64, 1);
        const b = createConcreteTexture(64, 1);
        const c = createConcreteTexture(64, 2);
        const data = a.image.data as Uint8Array;
        expect(Array.from(data)).toEqual(Array.from(b.image.data as Uint8Array));
        expect(Array.from(data)).not.toEqual(Array.from(c.image.data as Uint8Array));
        const grays = new Set<number>();
        for (let i = 0; i < data.length; i += 4) grays.add(data[i]);
        expect(grays.size).toBeGreaterThan(20);
        // Light enough to read, dark enough to stay concrete.
        const mean =
            Array.from(data)
                .filter((_, i) => i % 4 === 0)
                .reduce((x, y) => x + y, 0) /
            (data.length / 4);
        expect(mean).toBeGreaterThan(110);
        expect(mean).toBeLessThan(220);
    });

    it('maps world-scaled UVs: the floor and a wall of different sizes share one texel density', () => {
        const { scene } = setup();
        const shell = meshes(scene).find(
            (mesh) => mesh.geometry.type === 'BoxGeometry' && !(mesh as THREE.InstancedMesh).isInstancedMesh,
        )!;
        const position = shell.geometry.getAttribute('position');
        const normal = shell.geometry.getAttribute('normal');
        const uv = shell.geometry.getAttribute('uv');
        // The extent of the uv and of the world coordinates over the vertices of the face with this normal axis.
        const extents = (axis: number): { uv: number[]; world: number[] } => {
            const min = { u: Infinity, v: Infinity, a: Infinity, b: Infinity };
            const max = { u: -Infinity, v: -Infinity, a: -Infinity, b: -Infinity };
            const others = [0, 1, 2].filter((k) => k !== axis);
            for (let i = 0; i < position.count; i++) {
                if (Math.abs(normal.getComponent(i, axis)) < 0.5) continue;
                const values = {
                    u: uv.getX(i),
                    v: uv.getY(i),
                    a: position.getComponent(i, others[0]),
                    b: position.getComponent(i, others[1]),
                };
                for (const key of ['u', 'v', 'a', 'b'] as const) {
                    min[key] = Math.min(min[key], values[key]);
                    max[key] = Math.max(max[key], values[key]);
                }
            }
            return {
                uv: [max.u - min.u, max.v - min.v].sort((x, y) => x - y),
                world: [max.a - min.a, max.b - min.b].sort((x, y) => x - y),
            };
        };
        // Floor (normal y, 26 x 26 m) and a side wall (normal x, 26 x 8.02 m): the wall is smaller, yet one meter is the
        // same number of uv units on both.
        for (const axis of [0, 1, 2]) {
            const { uv: uvExtent, world } = extents(axis);
            expect(uvExtent[0]).toBeCloseTo(world[0] / ROOM_TEXTURE_TILE, 5);
            expect(uvExtent[1]).toBeCloseTo(world[1] / ROOM_TEXTURE_TILE, 5);
        }
        expect(extents(0).world[0]).not.toBeCloseTo(extents(1).world[0], 1);
    });

    it('maps an arbitrary box by meters on all three axes', () => {
        const geometry = new THREE.BoxGeometry(12, 3, 6);
        mapWorldUvs(geometry, 3);
        const uv = geometry.getAttribute('uv');
        let widest = 0;
        for (let i = 0; i < uv.count; i++) widest = Math.max(widest, Math.abs(uv.getX(i)), Math.abs(uv.getY(i)));
        // The longest side, 12 m, spans 12 / 3 = 4 tiles, so 2 either side of the center.
        expect(widest).toBeCloseTo(2, 5);
        geometry.dispose();
    });

    it('frees the texture on dispose, once', () => {
        const { room } = setup();
        const map = room.materials.shell.map as THREE.DataTexture;
        const spy = vi.spyOn(map, 'dispose');
        room.dispose();
        expect(spy).toHaveBeenCalledTimes(1);
        room.dispose();
        expect(spy).toHaveBeenCalledTimes(1);
    });
});

describe('BoilerRoom darkness and brick walls', () => {
    // The shell's and props' shader patches, run the way the renderer runs them before compiling.
    const compile = (material: THREE.Material): THREE.WebGLProgramParametersWithUniforms => {
        const shader = {
            uniforms: {},
            vertexShader: THREE.ShaderLib.standard.vertexShader,
            fragmentShader: THREE.ShaderLib.standard.fragmentShader,
        } as unknown as THREE.WebGLProgramParametersWithUniforms;
        material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
        return shader;
    };

    it('darkens the shell and the steel around the dancer, and gives only the shell brick walls', () => {
        const { room } = setup();
        const shell = compile(room.materials.shell);
        const props = compile(room.materials.props);
        const brick = (shell.uniforms.roomWallMap as { value: THREE.DataTexture }).value;
        expect(brick).toBeInstanceOf(THREE.DataTexture);
        expect(brick).not.toBe(room.materials.shell.map);
        expect(props.uniforms.roomWallMap).toBeUndefined();
        // One darkness shared by both, centered on the feet as they move.
        expect(props.uniforms.roomCenter).toBe(shell.uniforms.roomCenter);
        room.setFloorY(-0.9);
        expect((shell.uniforms.roomCenter as { value: THREE.Vector3 }).value.toArray()).toEqual([0, -0.9, 0]);
    });

    it('frees the brick texture on dispose', () => {
        const { room } = setup();
        const brick = (compile(room.materials.shell).uniforms.roomWallMap as { value: THREE.DataTexture }).value;
        const spy = vi.spyOn(brick, 'dispose');
        room.dispose();
        expect(spy).toHaveBeenCalledTimes(1);
    });
});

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
