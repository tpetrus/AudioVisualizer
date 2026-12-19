import * as THREE from 'three';
import { CLUB_FLOOR_HALF, CLUB_FRAME_WIDTH, CLUB_LIGHT_COLORS } from './dancingCharacterConfig';
import { nearCameraFade } from './dancingCharacterFormations';
import type { ShowFrame } from './dancingCharacterShowFrame';

export type DropEffectsDetail = 'standard' | 'enhanced';

// ---- Tuning ----

// Every jet and all smoke is gone this long after the drop. The choreography keeps `dropAge` moving at least this
// far, so nothing is cut off.
export const DROP_EFFECTS_SECONDS = 6;

// The pieces drawn per detail level. The pools are allocated once at the enhanced size and only the drawn count changes,
// so switching detail never allocates or rebuilds anything.
const SMOKE_COUNT = { standard: 44, enhanced: 72 } as const;
const PUFF_COUNT = { standard: 40, enhanced: 80 } as const;

// Jets: where the four columns stand (just outside the frame at the floor's corners), how long they blow, how long each
// puff lives and when the last one is gone. Puffs start within JET_BLOW_SECONDS and live PUFF_LIFE_SECONDS at most, so
// the last one ends before JET_END_SECONDS.
const JET_COLUMNS = 4;
const JET_OFFSET = CLUB_FLOOR_HALF + CLUB_FRAME_WIDTH + 0.3;
const JET_BLOW_SECONDS = 1.2;
const PUFF_LIFE_MIN = 0.9;
const PUFF_LIFE_MAX = 1.3;
const JET_END_SECONDS = 2.5;
// A puff covers most of its height in the first third of a second, so the column looks shot out, not floated up.
const PUFF_RISE_SECONDS = 0.3;
const JET_REACH_MIN = 4;
const JET_REACH_MAX = 5;
// Sideways metres per metre of height, away from the center, for the slight outward lean.
const JET_LEAN = 0.07;
const PUFF_SIZE_START = 0.6;
const PUFF_SIZE_GROWTH = 1.1;
// Puffs are taller than wide so the columns read as columns.
const PUFF_STRETCH = 1.5;
// Cool white; the additive blend sums overlapping puffs, so each one stays dim.
const PUFF_COLOR = new THREE.Color(0.7, 0.85, 1);
const PUFF_INTENSITY = 0.9;

// Photosensitivity: the jets and the smoke are outside the flash limiter, so the light each adds may rise by at most this much per
// second. The brightness is a function of the age that climbs at exactly this slope (times a falling factor that never
// adds), so it holds at any frame rate. Slightly under 0.6 so rounding cannot cross the bound.
const BRIGHTNESS_RISE_PER_SECOND = 0.55;
const BRIGHTNESS_FALL_START = JET_BLOW_SECONDS;

// Smoke machines: one at each corner, beside its jet, pouring low smoke over the floor toward the dancer. A cloud leaves
// within SMOKE_POUR_SECONDS and lives SMOKE_LIFE_MAX at most, so the last is gone before DROP_EFFECTS_SECONDS.
const SMOKE_POUR_SECONDS = 2.8;
const SMOKE_LIFE_MIN = 2.2;
const SMOKE_LIFE_MAX = 3.1;
// Heavy, cooled smoke: it shoots out, slows down with this time constant and stays on the floor while it spreads.
const SMOKE_DRAG_SECONDS = 1.3;
const SMOKE_REACH_MIN = 2;
const SMOKE_REACH_MAX = 5.2;
// How far a cloud may aim away from the center, in radians either way.
const SMOKE_SPREAD = 0.6;
const SMOKE_WIDTH_START = 0.6;
const SMOKE_WIDTH_MIN = 2;
const SMOKE_WIDTH_MAX = 3.2;
// Clouds are wider than tall, so they cover the legs and leave the dancer in view.
const SMOKE_HEIGHT_PER_WIDTH = 0.5;
// How much of a spotlight's color a cloud takes on; the rest is white.
const SMOKE_TINT = 0.6;
const SMOKE_INTENSITY = 0.19;
// All the smoke together fades in over the first span and out over the second, in seconds after the drop. A smoothstep is
// steepest in its middle, 1.5 over its length, so this rise stays under BRIGHTNESS_RISE_PER_SECOND.
const SMOKE_RISE_SECONDS = 1.5 / BRIGHTNESS_RISE_PER_SECOND;
const SMOKE_FALL_START = 4;

// A cloud this close to the camera is gone and fully there from the second distance, in meters: one drifting past the
// lens would fill the picture.
const SMOKE_NEAR_NONE = 1;
const SMOKE_NEAR_FULL = 3;

// The picture of one cloud, in pixels each way.
const SMOKE_TEXTURE_SIZE = 64;
const SMOKE_TEXTURE_SEED = 0x5a0ce;

const SEED = 0x5eed1e5;

// A small seeded generator (mulberry32), so the pieces are the same every run and nothing calls Math.random.
function createRandom(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function between(random: () => number, min: number, max: number): number {
    return min + (max - min) * random();
}

function smoothstep(edge0: number, edge1: number, x: number): number {
    const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

// The light the jets add, 0..1, at `age` seconds after the drop. It climbs at BRIGHTNESS_RISE_PER_SECOND from zero and
// then fades smoothly to zero at JET_END_SECONDS. Zero outside the jets' time.
export function dropBrightnessAt(age: number): number {
    if (!(age > 0 && age < JET_END_SECONDS)) return 0;
    return BRIGHTNESS_RISE_PER_SECOND * age * (1 - smoothstep(BRIGHTNESS_FALL_START, JET_END_SECONDS, age));
}

// The light the smoke adds, 0..1, at `age` seconds after the drop. Zero outside the effects' time.
export function smokeBrightnessAt(age: number): number {
    if (!(age > 0 && age < DROP_EFFECTS_SECONDS)) return 0;
    return smoothstep(0, SMOKE_RISE_SECONDS, age) * (1 - smoothstep(SMOKE_FALL_START, DROP_EFFECTS_SECONDS, age));
}

// One cloud of smoke as a gray picture: lumpy noise inside a mound that fades to black before every edge, the bottom one
// included, so a cloud standing on the floor shows no line where the two meet.
function createSmokeTexture(): THREE.DataTexture {
    const size = SMOKE_TEXTURE_SIZE;
    const random = createRandom(SMOKE_TEXTURE_SEED);
    const data = new Uint8Array(size * size * 4);
    const noise = new Float32Array(size * size);
    // Three layers of smoothly blended random grids, each twice as fine and half as strong.
    for (let cells = 4, strength = 0.57; cells <= 16; cells *= 2, strength /= 2) {
        const grid = Float32Array.from({ length: (cells + 1) * (cells + 1) }, random);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const gx = (x / size) * cells;
                const gy = (y / size) * cells;
                const cell = Math.floor(gy) * (cells + 1) + Math.floor(gx);
                const fx = smoothstep(0, 1, gx % 1);
                const fy = smoothstep(0, 1, gy % 1);
                const low = grid[cell] + (grid[cell + 1] - grid[cell]) * fx;
                const high = grid[cell + cells + 1] + (grid[cell + cells + 2] - grid[cell + cells + 1]) * fx;
                noise[y * size + x] += strength * (low + (high - low) * fy);
            }
        }
    }
    for (let i = 0; i < noise.length; i++) {
        const x = (((i % size) + 0.5) / size) * 2 - 1;
        const y = (Math.floor(i / size) + 0.5) / size;
        // Distance from the mound's middle, which sits a little under half height.
        const away = Math.hypot(x, y < 0.4 ? (y - 0.4) / 0.4 : (y - 0.4) / 0.6);
        const level = (1 - smoothstep(0.1, 1, away)) * (0.35 + 0.65 * smoothstep(0.2, 0.8, noise[i]));
        data.fill(Math.round(level * 255), i * 4, i * 4 + 3);
        data[i * 4 + 3] = 255;
    }
    const texture = new THREE.DataTexture(data, size, size);
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

// The jets' CO2 and the smoke machines of a drop. Both are drawn as a pure function of the seconds since the drop plus
// per-piece numbers drawn once from a seeded generator, so the same age always gives the same picture and any frame rate
// works. The light each adds has a rise limit, and that too is a function of the age.
export class DropEffects {
    private readonly scene: THREE.Scene;
    private readonly viewer: Readonly<THREE.Vector3>;
    // One upright picture standing on its origin, shared by the jets and the smoke.
    private readonly geometry = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    private readonly texture = createSmokeTexture();
    private readonly puffMaterial = new THREE.MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        // The haze would wash the smoke toward the fog color; it should stay white.
        fog: false,
    });
    private readonly puffs: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    // Screen blending: smoke brightens what is behind it but never past white, and the order of the clouds is irrelevant.
    private readonly smokeMaterial = new THREE.MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcColorFactor,
        depthWrite: false,
        // Half the pictures are mirrored, which turns their face away.
        side: THREE.DoubleSide,
        fog: false,
    });
    private readonly smoke: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    private readonly handles: readonly THREE.MeshBasicMaterial[];

    // Per puff: which corner (sign on x and z), when it starts, how long it lives, how high it goes and whether it is mirrored.
    private readonly puffSignX = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffSignZ = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffDelay = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffLife = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffReach = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffMirror = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffJitterX = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffJitterZ = new Float32Array(PUFF_COUNT.enhanced);

    // Per cloud: where it starts and how far it goes in x and z, its timing, its full width (negative: mirrored) and color.
    private readonly smokeX = new Float32Array(SMOKE_COUNT.enhanced);
    private readonly smokeZ = new Float32Array(SMOKE_COUNT.enhanced);
    private readonly smokeTravelX = new Float32Array(SMOKE_COUNT.enhanced);
    private readonly smokeTravelZ = new Float32Array(SMOKE_COUNT.enhanced);
    private readonly smokeDelay = new Float32Array(SMOKE_COUNT.enhanced);
    private readonly smokeLife = new Float32Array(SMOKE_COUNT.enhanced);
    private readonly smokeWidth = new Float32Array(SMOKE_COUNT.enhanced);
    private readonly smokeColors: readonly THREE.Color[];

    private readonly matrix = new THREE.Matrix4();
    private readonly position = new THREE.Vector3();
    private readonly scale = new THREE.Vector3();
    private readonly quaternion = new THREE.Quaternion();
    private readonly euler = new THREE.Euler();
    private readonly color = new THREE.Color();

    private floorY = 0;
    private level = 0;
    private smokeLevel = 0;
    // True once the hidden state has been written, so a long rest does no work at all.
    private hiddenWritten = true;
    private disposed = false;

    // `viewer` is the camera's position, owned by the caller and read every update.
    constructor(scene: THREE.Scene, viewer: Readonly<THREE.Vector3>) {
        this.scene = scene;
        this.viewer = viewer;
        const random = createRandom(SEED);

        this.puffs = new THREE.InstancedMesh(this.geometry, this.puffMaterial, PUFF_COUNT.enhanced);
        // Instances sit around the whole floor and the camera moves; culling by one bounding sphere is not worth a mistake.
        this.puffs.frustumCulled = false;
        this.puffs.count = PUFF_COUNT.standard;
        this.puffs.visible = false;
        // Instance colors carry each puff's own fade.
        this.puffs.setColorAt(0, this.color.setRGB(0, 0, 0));
        for (let i = 0; i < PUFF_COUNT.enhanced; i++) {
            const column = i % JET_COLUMNS;
            this.puffSignX[i] = column % 2 === 0 ? -1 : 1;
            this.puffSignZ[i] = column < 2 ? -1 : 1;
            // Spread each column's puffs evenly over the blow time with a little noise, so every column is fed all along.
            const rank = Math.floor(i / JET_COLUMNS);
            const ranks = PUFF_COUNT.enhanced / JET_COLUMNS;
            this.puffDelay[i] = ((rank + random() * 0.8) / ranks) * JET_BLOW_SECONDS;
            this.puffLife[i] = between(random, PUFF_LIFE_MIN, PUFF_LIFE_MAX);
            this.puffReach[i] = between(random, JET_REACH_MIN, JET_REACH_MAX);
            this.puffMirror[i] = random() < 0.5 ? -1 : 1;
            this.puffJitterX[i] = (random() - 0.5) * 0.3;
            this.puffJitterZ[i] = (random() - 0.5) * 0.3;
        }
        scene.add(this.puffs);

        this.smoke = new THREE.InstancedMesh(this.geometry, this.smokeMaterial, SMOKE_COUNT.enhanced);
        this.smoke.frustumCulled = false;
        this.smoke.count = SMOKE_COUNT.standard;
        this.smoke.visible = false;
        this.smoke.setColorAt(0, this.color.setRGB(0, 0, 0));
        const smokeColors: THREE.Color[] = [];
        for (let i = 0; i < SMOKE_COUNT.enhanced; i++) {
            const column = i % JET_COLUMNS;
            this.smokeX[i] = (column % 2 === 0 ? -1 : 1) * JET_OFFSET;
            this.smokeZ[i] = (column < 2 ? -1 : 1) * JET_OFFSET;
            const angle = Math.atan2(-this.smokeZ[i], -this.smokeX[i]) + (random() * 2 - 1) * SMOKE_SPREAD;
            const reach = between(random, SMOKE_REACH_MIN, SMOKE_REACH_MAX);
            this.smokeTravelX[i] = Math.cos(angle) * reach;
            this.smokeTravelZ[i] = Math.sin(angle) * reach;
            // Random rather than in order, so the first ones drawn cover the whole pour at either detail level.
            this.smokeDelay[i] = random() * SMOKE_POUR_SECONDS;
            this.smokeLife[i] = between(random, SMOKE_LIFE_MIN, SMOKE_LIFE_MAX);
            const width = between(random, SMOKE_WIDTH_MIN, SMOKE_WIDTH_MAX);
            this.smokeWidth[i] = random() < 0.5 ? -width : width;
            smokeColors.push(new THREE.Color(1, 1, 1).lerp(this.color.set(CLUB_LIGHT_COLORS[column]), SMOKE_TINT));
        }
        this.smokeColors = smokeColors;
        scene.add(this.smoke);

        this.handles = [this.puffMaterial, this.smokeMaterial];
    }

    // The self-lit materials, for the enhanced look to mark as not tone mapped.
    get materials(): readonly THREE.MeshBasicMaterial[] {
        return this.handles;
    }

    // 0..1: how much light the jets add now. Zero when nothing plays.
    get brightness(): number {
        return this.level;
    }

    // 0..1: the same for the smoke.
    get smokeBrightness(): number {
        return this.smokeLevel;
    }

    // The world y of the dancer's feet.
    setFloorY(y: number): void {
        this.floorY = y;
    }

    setDetail(detail: DropEffectsDetail): void {
        this.puffs.count = PUFF_COUNT[detail];
        this.smoke.count = SMOKE_COUNT[detail];
    }

    update(show: Readonly<ShowFrame>): void {
        if (this.disposed) return;
        const age = show.dropAge;
        if (!(age >= 0 && age < DROP_EFFECTS_SECONDS)) {
            if (!this.hiddenWritten) {
                this.puffs.visible = false;
                this.smoke.visible = false;
                this.puffMaterial.opacity = 0;
                this.level = 0;
                this.smokeLevel = 0;
                this.hiddenWritten = true;
            }
            return;
        }
        this.hiddenWritten = false;
        this.level = dropBrightnessAt(age);
        this.puffMaterial.opacity = this.level;
        // The jets' time is shorter than the smoke's; their mesh is not drawn once they are gone.
        this.puffs.visible = age < JET_END_SECONDS;
        this.smoke.visible = true;
        if (this.puffs.visible) this.updatePuffs(age);
        this.smokeLevel = smokeBrightnessAt(age);
        this.smokeMaterial.color.setScalar(this.smokeLevel);
        this.updateSmoke(age);
    }

    private updatePuffs(age: number): void {
        const { matrix, position, scale, quaternion, euler, color, viewer } = this;
        for (let i = 0; i < this.puffs.count; i++) {
            const t = age - this.puffDelay[i];
            const u = t / this.puffLife[i];
            if (t < 0 || u >= 1) {
                scale.set(0, 0, 0);
                position.set(0, this.floorY, 0);
                quaternion.identity();
                color.setRGB(0, 0, 0);
            } else {
                // Fast out, then slowing: a column shot out of a nozzle.
                const height = this.puffReach[i] * (1 - Math.exp(-t / PUFF_RISE_SECONDS));
                const size = PUFF_SIZE_START + PUFF_SIZE_GROWTH * u;
                scale.set(this.puffMirror[i] * size, size * PUFF_STRETCH, 1);
                position.set(
                    this.puffSignX[i] * (JET_OFFSET + JET_LEAN * height) + this.puffJitterX[i] * u,
                    this.floorY + height,
                    this.puffSignZ[i] * (JET_OFFSET + JET_LEAN * height) + this.puffJitterZ[i] * u,
                );
                euler.set(0, Math.atan2(viewer.x - position.x, viewer.z - position.z), 0);
                quaternion.setFromEuler(euler);
                // Quick fade-in, then a fade-out that ends at zero, so a puff never pops in or out.
                const fade = smoothstep(0, 0.08, u) * (1 - u) * (1 - u);
                color.copy(PUFF_COLOR).multiplyScalar(PUFF_INTENSITY * fade);
            }
            matrix.compose(position, quaternion, scale);
            this.puffs.setMatrixAt(i, matrix);
            this.puffs.setColorAt(i, color);
        }
        this.puffs.instanceMatrix.needsUpdate = true;
        if (this.puffs.instanceColor) this.puffs.instanceColor.needsUpdate = true;
    }

    private updateSmoke(age: number): void {
        const { matrix, position, scale, quaternion, euler, color, viewer } = this;
        for (let i = 0; i < this.smoke.count; i++) {
            const t = age - this.smokeDelay[i];
            const u = t / this.smokeLife[i];
            if (t < 0 || u >= 1) {
                scale.set(0, 0, 0);
                position.set(0, this.floorY, 0);
                quaternion.identity();
                color.setRGB(0, 0, 0);
            } else {
                const travel = 1 - Math.exp(-t / SMOKE_DRAG_SECONDS);
                position.set(
                    this.smokeX[i] + this.smokeTravelX[i] * travel,
                    this.floorY,
                    this.smokeZ[i] + this.smokeTravelZ[i] * travel,
                );
                // Spreads fast while it is shot out, then slowly until it is gone.
                const full = this.smokeWidth[i];
                const width = SMOKE_WIDTH_START + (Math.abs(full) - SMOKE_WIDTH_START) * Math.sqrt(u);
                scale.set(Math.sign(full) * width, width * SMOKE_HEIGHT_PER_WIDTH, 1);
                // Always upright and turned to the camera, so a cloud never shows its edge.
                euler.set(0, Math.atan2(viewer.x - position.x, viewer.z - position.z), 0);
                quaternion.setFromEuler(euler);
                const fade =
                    smoothstep(0, 0.2, u) *
                    (1 - smoothstep(0.45, 1, u)) *
                    nearCameraFade(position.distanceTo(viewer), SMOKE_NEAR_NONE, SMOKE_NEAR_FULL);
                color.copy(this.smokeColors[i]).multiplyScalar(SMOKE_INTENSITY * fade);
            }
            matrix.compose(position, quaternion, scale);
            this.smoke.setMatrixAt(i, matrix);
            this.smoke.setColorAt(i, color);
        }
        this.smoke.instanceMatrix.needsUpdate = true;
        if (this.smoke.instanceColor) this.smoke.instanceColor.needsUpdate = true;
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.geometry.dispose();
        this.texture.dispose();
        this.puffMaterial.dispose();
        this.puffs.dispose();
        this.smokeMaterial.dispose();
        this.smoke.dispose();
        this.scene.remove(this.puffs, this.smoke);
    }
}
