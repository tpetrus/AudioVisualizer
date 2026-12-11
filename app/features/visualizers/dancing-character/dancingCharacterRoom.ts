import * as THREE from 'three';
import {
    ROOM_COLUMN_WIDTH,
    ROOM_HALF_EXTENT,
    ROOM_HALO_OPACITY,
    ROOM_HALO_RADIUS_SCALE,
    ROOM_HEIGHT,
    ROOM_IDLE_MIN,
    ROOM_MAX_LUMA_STEP,
    ROOM_PIPE_DIAMETER,
    ROOM_PIPE_OFFSET,
    ROOM_PIPES_PER_WALL,
    ROOM_PROPS_COLOR,
    ROOM_PROPS_EMISSIVE,
    ROOM_PROPS_METALNESS,
    ROOM_PROPS_ROUGHNESS,
    ROOM_SHELL_COLOR,
    ROOM_SHELL_EMISSIVE,
    ROOM_SHELL_ROUGHNESS,
    ROOM_TEXTURE_SEED,
    ROOM_TEXTURE_SIZE,
    ROOM_TEXTURE_TILE,
    ROOM_TRUSS_CHORD,
    ROOM_TRUSS_COUNT,
    ROOM_TRUSS_DEPTH,
    ROOM_TRUSS_DROP,
    ROOM_TRUSS_INSET,
    ROOM_TRUSS_PANELS,
    ROOM_TRUSS_WEB,
    ROOM_TUBE_LAYER,
    ROOM_TUBE_RADIUS_ENHANCED,
    ROOM_TUBE_RADIUS_STANDARD,
    ROOM_TUBE_SEGMENTS,
    ROOM_TUBES_ENHANCED,
} from './dancingCharacterConfig';
import { paletteColor, type ClubPalette } from './dancingCharacterPalette';
import {
    createTubeLayout,
    layoutTubes,
    limitStep,
    tubeBase,
    tubeHue,
    tubeLevel,
    type RoomDetail,
    type TubeGroup,
    type TubeLayout,
} from './dancingCharacterRoomPatterns';

export type RoomGlow = 'none' | 'halo';

export interface RoomMaterials {
    // Self-lit, the enhanced look sets toneMapped = false on it.
    readonly tube: THREE.MeshBasicMaterial;
    // Present while setGlow('halo').
    readonly halo: THREE.MeshBasicMaterial | null;
    // Walls and ceiling, lit by the club's lights.
    readonly shell: THREE.MeshStandardMaterial;
    // Roof trusses, columns and pipes.
    readonly props: THREE.MeshStandardMaterial;
}

// Bisection steps that find the shift keeping the clamped mean on target; 14 narrows it far below ROOM_MAX_LUMA_STEP.
const SHIFT_ITERATIONS = 14;
// How close the clamped mean has to be to the target before the plain shift is accepted without a search.
const SHIFT_TOLERANCE = 1e-6;
// The floor face of the shell sits this far under the feet so it never z-fights with the club's floor.
const SHELL_FLOOR_DROP = 0.02;

// The boiler room: a dark concrete warehouse around the floor (a textured box for the walls, ceiling and ground), steel
// roof trusses, columns and pipes, and RGB LED tube sticks on the walls and ceiling that take the floor's palette and
// move with the beat. Three draw calls in standard graphics (shell, props, tubes), one more for the halo. Everything is built in a group whose origin is the dancer's
// feet, so setFloorY moves the whole room with them.
export class BoilerRoom {
    private readonly scene: THREE.Scene;
    private readonly root = new THREE.Group();
    private readonly shellGeometry: THREE.BoxGeometry;
    private readonly shell: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
    // A unit box shared by every steel member: its length runs along +y, and each instance's scale gives its section and
    // length.
    private readonly propsGeometry = new THREE.BoxGeometry(1, 1, 1);
    private readonly concrete: THREE.DataTexture;
    private readonly props: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
    // A unit-radius, unit-length cylinder along +y shared by every tube; each instance's scale gives its radius and
    // length. The halo has its own, wider one.
    private readonly tubeGeometry = new THREE.CylinderGeometry(1, 1, 1, ROOM_TUBE_SEGMENTS, 1, true);
    private readonly tubeMaterial = new THREE.MeshBasicMaterial({ fog: false });
    private tubeMesh: THREE.InstancedMesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
    private haloGeometry: THREE.CylinderGeometry | null = null;
    private haloMaterial: THREE.MeshBasicMaterial | null = null;
    private haloMesh: THREE.InstancedMesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial> | null = null;

    private readonly layout: TubeLayout = createTubeLayout(ROOM_TUBES_ENHANCED);
    private currentDetail: RoomDetail = 'standard';
    private count = 0;
    private readonly base = new Float32Array(ROOM_TUBES_ENHANCED);
    // The mean of the base levels after the slew, and whether the first update has set it.
    private mean = 0;
    private primed = false;
    private level = 0;
    private time = 0;
    private readonly scratch = new THREE.Color();
    private disposed = false;

    constructor(scene: THREE.Scene) {
        this.scene = scene;

        this.shellGeometry = new THREE.BoxGeometry(
            ROOM_HALF_EXTENT * 2,
            ROOM_HEIGHT + SHELL_FLOOR_DROP,
            ROOM_HALF_EXTENT * 2,
        ).translate(0, (ROOM_HEIGHT - SHELL_FLOOR_DROP) / 2, 0);
        mapWorldUvs(this.shellGeometry, ROOM_TEXTURE_TILE);
        this.concrete = createConcreteTexture(ROOM_TEXTURE_SIZE, ROOM_TEXTURE_SEED);
        this.shell = new THREE.Mesh(
            this.shellGeometry,
            new THREE.MeshStandardMaterial({
                color: ROOM_SHELL_COLOR,
                map: this.concrete,
                emissive: ROOM_SHELL_EMISSIVE,
                roughness: ROOM_SHELL_ROUGHNESS,
                metalness: 0,
                // The camera is inside the box.
                side: THREE.BackSide,
            }),
        );
        this.root.add(this.shell);

        const propMatrices = buildPropMatrices();
        this.props = new THREE.InstancedMesh(
            this.propsGeometry,
            new THREE.MeshStandardMaterial({
                color: ROOM_PROPS_COLOR,
                emissive: ROOM_PROPS_EMISSIVE,
                roughness: ROOM_PROPS_ROUGHNESS,
                metalness: ROOM_PROPS_METALNESS,
            }),
            propMatrices.length,
        );
        propMatrices.forEach((matrix, i) => this.props.setMatrixAt(i, matrix));
        this.props.instanceMatrix.needsUpdate = true;
        // Spread over the whole room and seen from inside: culling by one bounding sphere is not worth a mistake.
        this.props.frustumCulled = false;
        this.root.add(this.props);

        this.tubeMesh = this.buildTubes('standard');
        this.root.add(this.tubeMesh);
        scene.add(this.root);
    }

    get detail(): RoomDetail {
        return this.currentDetail;
    }

    get glow(): RoomGlow {
        return this.haloMesh ? 'halo' : 'none';
    }

    get tubeCount(): number {
        return this.count;
    }

    // Read-only handle for tests and the enhanced look.
    get tubes(): THREE.InstancedMesh {
        return this.tubeMesh;
    }

    get materials(): RoomMaterials {
        return {
            tube: this.tubeMaterial,
            halo: this.haloMaterial,
            shell: this.shell.material,
            props: this.props.material,
        };
    }

    // The mean base level (0..1) after the slew at the last update; read-only, for tests.
    get meanBase(): number {
        return this.mean;
    }

    // The mean total level (base plus flash) at the last update; read-only, for tests.
    get meanLevel(): number {
        return this.level;
    }

    // The dancer's feet; the room's floor level follows them the way the club's floor does.
    setFloorY(y: number): void {
        this.root.position.y = y;
    }

    // Rebuilds the tube layout (and the halo, if on) for the detail; no-op when unchanged.
    setDetail(detail: RoomDetail): void {
        if (detail === this.currentDetail || this.disposed) return;
        this.currentDetail = detail;
        const hadHalo = this.haloMesh !== null;
        this.removeHalo();
        this.root.remove(this.tubeMesh);
        this.tubeMesh.dispose();
        this.tubeMesh = this.buildTubes(detail);
        this.root.add(this.tubeMesh);
        if (hadHalo) this.addHalo();
    }

    // Adds or removes an additive halo that shares the tubes' matrices and instance colors.
    setGlow(glow: RoomGlow): void {
        if (this.disposed) return;
        if (glow === 'none') this.removeHalo();
        else if (!this.haloMesh) this.addHalo();
    }

    // The tube layout is written into the instance matrices once; update only changes colors.
    private buildTubes(detail: RoomDetail): THREE.InstancedMesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial> {
        const count = layoutTubes(detail, this.layout);
        this.count = count;
        const radius = detail === 'enhanced' ? ROOM_TUBE_RADIUS_ENHANCED : ROOM_TUBE_RADIUS_STANDARD;
        const mesh = new THREE.InstancedMesh(this.tubeGeometry, this.tubeMaterial, count);
        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const euler = new THREE.Euler();
        const scale = new THREE.Vector3();
        for (let i = 0; i < count; i++) {
            position.fromArray(this.layout.position, i * 3);
            euler.set(this.layout.rotation[i * 3], this.layout.rotation[i * 3 + 1], this.layout.rotation[i * 3 + 2]);
            quaternion.setFromEuler(euler);
            scale.set(radius, this.layout.length[i], radius);
            mesh.setMatrixAt(i, matrix.compose(position, quaternion, scale));
            // Creates the instance color buffer on the first call; the halo shares it.
            mesh.setColorAt(i, this.scratch.setScalar(0));
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
        // The main camera enables this layer (the enhanced floor's mirror clones that camera, so it shows the tubes too).
        mesh.layers.set(ROOM_TUBE_LAYER);
        return mesh;
    }

    private addHalo(): void {
        const geometry = new THREE.CylinderGeometry(
            ROOM_HALO_RADIUS_SCALE,
            ROOM_HALO_RADIUS_SCALE,
            1,
            ROOM_TUBE_SEGMENTS,
            1,
            true,
        );
        const material = new THREE.MeshBasicMaterial({
            transparent: true,
            opacity: ROOM_HALO_OPACITY,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            fog: false,
        });
        const mesh = new THREE.InstancedMesh(geometry, material, this.count);
        // The attributes are shared, not copied: the halo's wider geometry gives it the thickness, and one color write
        // per update feeds both. removeHalo detaches them again so only the tubes free them.
        mesh.instanceMatrix = this.tubeMesh.instanceMatrix;
        mesh.instanceColor = this.tubeMesh.instanceColor;
        mesh.frustumCulled = false;
        mesh.layers.set(ROOM_TUBE_LAYER);
        this.haloGeometry = geometry;
        this.haloMaterial = material;
        this.haloMesh = mesh;
        this.root.add(mesh);
    }

    private removeHalo(): void {
        const mesh = this.haloMesh;
        if (!mesh) return;
        this.root.remove(mesh);
        // Give the shared attributes back to the tubes: the halo's own dispose would otherwise free them under the tubes.
        mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(0), 16);
        mesh.instanceColor = null;
        mesh.dispose();
        this.haloGeometry?.dispose();
        this.haloMaterial?.dispose();
        this.haloMesh = null;
        this.haloGeometry = null;
        this.haloMaterial = null;
    }

    // The mean of the clamped bases after shifting every one by `shift`.
    private shiftedMean(shift: number): number {
        let sum = 0;
        for (let i = 0; i < this.count; i++) sum += Math.min(1, Math.max(ROOM_IDLE_MIN, this.base[i] + shift));
        return sum / this.count;
    }

    // Writes every tube's instance color in place. No allocation per call. The mean of the base levels moves at most
    // ROOM_MAX_LUMA_STEP per call (limitStep); the flash term rides on top.
    update(
        beatPhase: number | undefined,
        bass: number,
        dt: number,
        flash: number,
        reducedMotion: boolean,
        palette: ClubPalette,
    ): void {
        if (this.disposed) return;
        const { u, v, group } = this.layout;
        const count = this.count;
        this.time += dt;
        let sum = 0;
        for (let i = 0; i < count; i++) {
            const base = tubeBase(u[i], v[i], group[i] as TubeGroup, beatPhase, bass, this.time, reducedMotion);
            this.base[i] = base;
            sum += base;
        }
        const raw = sum / count;
        const target = this.primed ? limitStep(this.mean, raw, ROOM_MAX_LUMA_STEP) : raw;
        // Shift every base by the difference. Clamping the lowest ones would leave the mean off target, so when it does,
        // the shift is searched instead (the clamped mean only grows with the shift) until the mean sits on target.
        let shift = target - raw;
        if (Math.abs(this.shiftedMean(shift) - target) > SHIFT_TOLERANCE) {
            let low = -1;
            let high = 1;
            for (let k = 0; k < SHIFT_ITERATIONS; k++) {
                const mid = (low + high) / 2;
                if (this.shiftedMean(mid) < target) low = mid;
                else high = mid;
            }
            shift = (low + high) / 2;
        }
        let baseSum = 0;
        let levelSum = 0;
        for (let i = 0; i < count; i++) {
            const base = Math.min(1, Math.max(ROOM_IDLE_MIN, this.base[i] + shift));
            const level = tubeLevel(base, flash);
            baseSum += base;
            levelSum += level;
            paletteColor(palette, tubeHue(u[i], v[i], group[i] as TubeGroup, this.time), this.scratch);
            this.tubeMesh.setColorAt(i, this.scratch.multiplyScalar(level));
        }
        this.mean = baseSum / count;
        this.level = levelSum / count;
        this.primed = true;
        // The halo shares this attribute, so it uploads too.
        this.tubeMesh.instanceColor!.needsUpdate = true;
    }

    // Removes every object it added and frees its geometries and materials. Idempotent.
    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.removeHalo();
        this.root.remove(this.shell, this.props, this.tubeMesh);
        this.scene.remove(this.root);
        this.tubeMesh.dispose();
        this.props.dispose();
        this.shellGeometry.dispose();
        this.shell.material.dispose();
        this.concrete.dispose();
        this.propsGeometry.dispose();
        this.props.material.dispose();
        this.tubeGeometry.dispose();
        this.tubeMaterial.dispose();
    }
}

// Fills the geometry's uv attribute so a texture tile covers `tile` meters on every face: each vertex takes the two
// world coordinates that lie in its face's plane (picked by the dominant axis of its normal), divided by the tile. The
// floor and the walls then share one texel density although the box is not a cube. Runs once at build.
export function mapWorldUvs(geometry: THREE.BufferGeometry, tile: number): void {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < position.count; i++) {
        const nx = Math.abs(normal.getX(i));
        const ny = Math.abs(normal.getY(i));
        const nz = Math.abs(normal.getZ(i));
        if (nx >= ny && nx >= nz) uv.setXY(i, position.getZ(i) / tile, position.getY(i) / tile);
        else if (nz >= ny) uv.setXY(i, position.getX(i) / tile, position.getY(i) / tile);
        else uv.setXY(i, position.getX(i) / tile, position.getZ(i) / tile);
    }
    uv.needsUpdate = true;
}

// A small deterministic PRNG (mulberry32), so the concrete is the same every time.
function seededRandom(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Smooth value noise that tiles with period `cells`: a random lattice, wrapped, blended with a smoothstep.
function valueNoise(lattice: Float32Array, cells: number, x: number, y: number): number {
    const fx = x * cells;
    const fy = y * cells;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const at = (cx: number, cy: number): number => lattice[(cy % cells) * cells + (cx % cells)];
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return top + (bottom - top) * sy;
}

// Octaves of the concrete's noise: lattice cells per tile and how much each adds.
const CONCRETE_OCTAVES = [
    { cells: 4, weight: 0.35 },
    { cells: 8, weight: 0.25 },
    { cells: 16, weight: 0.2 },
    { cells: 32, weight: 0.12 },
    { cells: 64, weight: 0.08 },
] as const;
// Pixels either side of a panel joint that the joint darkens, and by how much.
const JOINT_HALF_WIDTH = 1;
const JOINT_DARKEN = 0.22;

// Mottled concrete with soft stains and faint panel joints, as a square tileable sRGB texture, from a seeded noise. Built
// once in the constructor, so nothing here runs per frame. A joint runs along each tile edge and one through the middle.
export function createConcreteTexture(size: number, seed: number): THREE.DataTexture {
    const random = seededRandom(seed);
    const lattices = CONCRETE_OCTAVES.map(({ cells }) => Float32Array.from({ length: cells * cells }, random));
    // One extra coarse layer for the stains.
    const stains = Float32Array.from({ length: 3 * 3 }, random);
    const half = size / 2;
    // Whether a pixel coordinate lies within a joint's width of a joint (at 0 and half a tile).
    const nearJoint = (p: number): boolean => Math.min(p % half, half - (p % half)) <= JOINT_HALF_WIDTH;
    const data = new Uint8Array(size * size * 4);
    for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
            const x = px / size;
            const y = py / size;
            let value = 0;
            for (let k = 0; k < CONCRETE_OCTAVES.length; k++) {
                const { cells, weight } = CONCRETE_OCTAVES[k];
                value += weight * valueNoise(lattices[k], cells, x, y);
            }
            // The noise averages about 0.5; map it to a mid gray (the material color darkens it) and let the stains
            // darken the low parts of a very slow noise.
            let shade = 0.75 + 0.9 * (value - 0.5);
            shade *= 1 - 0.7 * Math.max(0, 0.5 - valueNoise(stains, 3, x, y));
            if (nearJoint(px) || nearJoint(py)) shade *= 1 - JOINT_DARKEN;
            const byte = Math.round(255 * Math.min(1, Math.max(0, shade)));
            const o = (py * size + px) * 4;
            data[o] = byte;
            data[o + 1] = byte;
            data[o + 2] = byte;
            data[o + 3] = 255;
        }
    }
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

// Steel members as matrices of one unit box (length along +y) scaled to a square section and a length. Built once.
function buildPropMatrices(): THREE.Matrix4[] {
    const matrices: THREE.Matrix4[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    const direction = new THREE.Vector3();
    const center = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    // A member between two points, `section` meters thick.
    const member = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, section: number): void => {
        direction.set(bx - ax, by - ay, bz - az);
        const length = direction.length();
        center.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
        quaternion.setFromUnitVectors(up, direction.divideScalar(length));
        matrices.push(new THREE.Matrix4().compose(center, quaternion, scale.set(section, length, section)));
    };
    const half = ROOM_HALF_EXTENT;
    const xEnd = half - ROOM_TRUSS_INSET;
    const topY = ROOM_HEIGHT - ROOM_TRUSS_DROP;
    const bottomY = topY - ROOM_TRUSS_DEPTH;
    // Trusses span the room along x, evenly along z: top chord, bottom chord and zigzag diagonals between them. A column
    // stands under each end, from the floor to the bottom chord.
    for (let k = 0; k < ROOM_TRUSS_COUNT; k++) {
        const z = (k / (ROOM_TRUSS_COUNT - 1) - 0.5) * 2 * xEnd;
        member(-xEnd, topY, z, xEnd, topY, z, ROOM_TRUSS_CHORD);
        member(-xEnd, bottomY, z, xEnd, bottomY, z, ROOM_TRUSS_CHORD);
        for (let j = 0; j < ROOM_TRUSS_PANELS; j++) {
            const x0 = -xEnd + (j / ROOM_TRUSS_PANELS) * 2 * xEnd;
            const x1 = -xEnd + ((j + 1) / ROOM_TRUSS_PANELS) * 2 * xEnd;
            // Alternate the lean so the web reads as triangles.
            if (j % 2 === 0) member(x0, bottomY, z, x1, topY, z, ROOM_TRUSS_WEB);
            else member(x0, topY, z, x1, bottomY, z, ROOM_TRUSS_WEB);
        }
        for (const sx of [-1, 1]) member(sx * xEnd, 0, z, sx * xEnd, bottomY, z, ROOM_COLUMN_WIDTH);
    }
    // A girder along each side wall ties the truss ends together at the bottom chords' height.
    for (const sx of [-1, 1]) member(sx * xEnd, bottomY, -xEnd, sx * xEnd, bottomY, xEnd, ROOM_TRUSS_CHORD);
    // A few pipes stand against each wall: walls 0 and 1 at +x and +z, walls 2 and 3 at -x and -z.
    for (let wall = 0; wall < 4; wall++) {
        const offset = (wall < 2 ? 1 : -1) * (half - ROOM_PIPE_OFFSET);
        for (let i = 0; i < ROOM_PIPES_PER_WALL; i++) {
            const along = ((i + 0.5) / ROOM_PIPES_PER_WALL - 0.5) * 2 * (half - ROOM_TRUSS_INSET * 3);
            if (wall % 2 === 0) member(offset, 0, along, offset, ROOM_HEIGHT, along, ROOM_PIPE_DIAMETER);
            else member(along, 0, offset, along, ROOM_HEIGHT, offset, ROOM_PIPE_DIAMETER);
        }
    }
    return matrices;
}
