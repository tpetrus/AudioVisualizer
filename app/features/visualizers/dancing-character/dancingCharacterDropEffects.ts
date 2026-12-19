import * as THREE from 'three';
import { CLUB_FLOOR_HALF, CLUB_FRAME_WIDTH, CLUB_LIGHT_COLORS, ROOM_HEIGHT } from './dancingCharacterConfig';
import { nearCameraFade } from './dancingCharacterFormations';
import type { ShowFrame } from './dancingCharacterShowFrame';

export type DropEffectsDetail = 'standard' | 'enhanced';

// ---- Tuning ----

// Every jet and confetti piece is gone this long after the drop. The choreography keeps `dropAge` moving at least this
// far, so nothing is cut off.
export const DROP_EFFECTS_SECONDS = 6;

// The pieces drawn per detail level. The pools are allocated once at the enhanced size and only the drawn count changes,
// so switching detail never allocates or rebuilds anything.
const CONFETTI_COUNT = { standard: 220, enhanced: 450 } as const;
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
const PUFF_SIZE_START = 0.3;
const PUFF_SIZE_GROWTH = 0.7;
// Puffs are taller than wide so the columns read as columns.
const PUFF_STRETCH = 1.5;
// Cool white; the additive blend sums overlapping puffs, so each one stays dim.
const PUFF_COLOR = new THREE.Color(0.7, 0.85, 1);
const PUFF_INTENSITY = 0.9;
const PUFF_FAN_SEGMENTS = 8;

// Photosensitivity: the jets are outside the flash limiter, so the light they add may rise by at most this much per
// second. The brightness is a function of the age that climbs at exactly this slope (times a falling factor that never
// adds), so it holds at any frame rate. Slightly under 0.6 so rounding cannot cross the bound.
const BRIGHTNESS_RISE_PER_SECOND = 0.55;
const BRIGHTNESS_FALL_START = JET_BLOW_SECONDS;

// Confetti: a piece lives CONFETTI_LIFE_MIN..MAX seconds after its launch delay (so the last is gone before
// DROP_EFFECTS_SECONDS) and shrinks to nothing over the last CONFETTI_SHRINK_SECONDS. About two thirds come out of the
// jets, the rest fall in from above.
const CONFETTI_LIFE_MIN = 3.2;
const CONFETTI_LIFE_MAX = 5.2;
const CONFETTI_DELAY_MAX = 0.5;
const CONFETTI_SHRINK_SECONDS = 0.5;
const CONFETTI_FROM_JETS = 0.65;
const CONFETTI_WIDTH = 0.05;
const CONFETTI_HEIGHT = 0.08;
// Air drag: the launch speed fades with this time constant, and a piece settles to a slow flutter-fall at its terminal
// speed.
const CONFETTI_DRAG_SECONDS = 0.9;
const CONFETTI_FALL_MIN = 0.7;
const CONFETTI_FALL_MAX = 1.3;
const CONFETTI_LAUNCH_UP_MIN = 4;
const CONFETTI_LAUNCH_UP_MAX = 7;
const CONFETTI_LAUNCH_IN_MIN = 1;
const CONFETTI_LAUNCH_IN_MAX = 3.5;
const CONFETTI_SPREAD = 1.5;
const CONFETTI_DROP_HEIGHT_MIN = 5;
const CONFETTI_DROP_HEIGHT_MAX = 6.5;
const CONFETTI_DROP_HALF_WIDTH = 2.8;
const CONFETTI_FLUTTER_AMPLITUDE = 0.25;
const CONFETTI_FLUTTER_HZ_MIN = 0.8;
const CONFETTI_FLUTTER_HZ_MAX = 1.8;
const CONFETTI_TUMBLE_MAX = 9;
// Hard limits, so no piece can ever leave the room whatever the draws were.
const CONFETTI_MAX_REACH = 5.9;
const CONFETTI_MAX_HEIGHT = ROOM_HEIGHT - 0.5;
// Confetti rests this far above the feet so it does not z-fight with the frame's top face.
const CONFETTI_REST = 0.02;

// A piece this close to the camera is gone and full size from the second distance, in meters: one tumbling past the lens
// would fill the picture and flicker.
const CONFETTI_NEAR_NONE = 1.2;
const CONFETTI_NEAR_FULL = 2.8;

const TAU = Math.PI * 2;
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

// A soft disc as a triangle fan: full brightness at the center and none at the rim, which with additive blending reads
// as a puff of smoke. Two upright ones cross, so a puff has body from every side without a billboard. (A flat third one would
// show as a bright line from the camera's height.)
function createPuffGeometry(): THREE.BufferGeometry {
    const fans = 2;
    const vertices = fans * PUFF_FAN_SEGMENTS * 3;
    const positions = new Float32Array(vertices * 3);
    const colors = new Float32Array(vertices * 3);
    let v = 0;
    const push = (x: number, y: number, z: number, level: number): void => {
        positions.set([x, y, z], v * 3);
        colors.fill(level, v * 3, v * 3 + 3);
        v++;
    };
    for (let fan = 0; fan < fans; fan++) {
        for (let s = 0; s < PUFF_FAN_SEGMENTS; s++) {
            const a0 = (s / PUFF_FAN_SEGMENTS) * TAU;
            const a1 = ((s + 1) / PUFF_FAN_SEGMENTS) * TAU;
            // Disc point at angle `a` in the plane of this fan, radius 0.5.
            const at = (a: number): [number, number, number] => {
                const p = Math.cos(a) * 0.5;
                const q = Math.sin(a) * 0.5;
                if (fan === 0) return [p, q, 0];
                return [0, q, p];
            };
            push(0, 0, 0, 1);
            push(...at(a0), 0);
            push(...at(a1), 0);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
}

// The jets' CO2 and the confetti of a drop. Both are drawn as a pure function of the seconds since the drop plus
// per-piece numbers drawn once from a seeded generator, so the same age always gives the same picture and any frame rate
// works. Only the light the jets add is stateful in spirit (it has a rise limit), and that too is a function of the age.
export class DropEffects {
    private readonly scene: THREE.Scene;
    private readonly viewer: Readonly<THREE.Vector3>;
    private readonly puffGeometry = createPuffGeometry();
    private readonly puffMaterial = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        // The haze would wash the smoke toward the fog color; it should stay white.
        fog: false,
    });
    private readonly puffs: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    private readonly confettiGeometry = new THREE.PlaneGeometry(CONFETTI_WIDTH, CONFETTI_HEIGHT);
    private readonly confettiMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    private readonly confetti: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    private readonly handles: readonly THREE.MeshBasicMaterial[];

    // Per puff: which corner (sign on x and z), when it starts, how long it lives, how high it goes and a yaw.
    private readonly puffSignX = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffSignZ = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffDelay = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffLife = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffReach = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffYaw = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffJitterX = new Float32Array(PUFF_COUNT.enhanced);
    private readonly puffJitterZ = new Float32Array(PUFF_COUNT.enhanced);

    // Per confetti piece: start, launch velocity, terminal fall speed, timing, flutter and tumble.
    private readonly startX = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly startY = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly startZ = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly launchX = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly launchY = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly launchZ = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly fallSpeed = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly delay = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly life = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly flutterHz = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly flutterPhase = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly tumbleX = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly tumbleY = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly tumbleZ = new Float32Array(CONFETTI_COUNT.enhanced);
    private readonly tumbleOffset = new Float32Array(CONFETTI_COUNT.enhanced);

    private readonly matrix = new THREE.Matrix4();
    private readonly position = new THREE.Vector3();
    private readonly scale = new THREE.Vector3();
    private readonly quaternion = new THREE.Quaternion();
    private readonly euler = new THREE.Euler();
    private readonly color = new THREE.Color();

    private floorY = 0;
    private level = 0;
    // True once the hidden state has been written, so a long rest does no work at all.
    private hiddenWritten = true;
    private disposed = false;

    // `viewer` is the camera's position, owned by the caller and read every update.
    constructor(scene: THREE.Scene, viewer: Readonly<THREE.Vector3>) {
        this.scene = scene;
        this.viewer = viewer;
        const random = createRandom(SEED);

        this.puffs = new THREE.InstancedMesh(this.puffGeometry, this.puffMaterial, PUFF_COUNT.enhanced);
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
            this.puffYaw[i] = random() * TAU;
            this.puffJitterX[i] = (random() - 0.5) * 0.3;
            this.puffJitterZ[i] = (random() - 0.5) * 0.3;
        }
        scene.add(this.puffs);

        this.confetti = new THREE.InstancedMesh(this.confettiGeometry, this.confettiMaterial, CONFETTI_COUNT.enhanced);
        this.confetti.frustumCulled = false;
        this.confetti.count = CONFETTI_COUNT.standard;
        this.confetti.visible = false;
        const palette = [...CLUB_LIGHT_COLORS.map((c) => new THREE.Color(c)), new THREE.Color(1, 1, 1)];
        for (let i = 0; i < CONFETTI_COUNT.enhanced; i++) {
            if (random() < CONFETTI_FROM_JETS) {
                const column = Math.floor(random() * JET_COLUMNS);
                const sx = column % 2 === 0 ? -1 : 1;
                const sz = column < 2 ? -1 : 1;
                this.startX[i] = sx * JET_OFFSET;
                this.startY[i] = 0.3;
                this.startZ[i] = sz * JET_OFFSET;
                // Up and toward the middle, with some sideways spread, so the confetti covers the floor.
                const inward = between(random, CONFETTI_LAUNCH_IN_MIN, CONFETTI_LAUNCH_IN_MAX);
                this.launchX[i] = -sx * inward + (random() - 0.5) * CONFETTI_SPREAD;
                this.launchZ[i] = -sz * inward + (random() - 0.5) * CONFETTI_SPREAD;
                this.launchY[i] = between(random, CONFETTI_LAUNCH_UP_MIN, CONFETTI_LAUNCH_UP_MAX);
            } else {
                this.startX[i] = (random() * 2 - 1) * CONFETTI_DROP_HALF_WIDTH;
                this.startZ[i] = (random() * 2 - 1) * CONFETTI_DROP_HALF_WIDTH;
                this.startY[i] = between(random, CONFETTI_DROP_HEIGHT_MIN, CONFETTI_DROP_HEIGHT_MAX);
                this.launchX[i] = (random() - 0.5) * CONFETTI_SPREAD;
                this.launchZ[i] = (random() - 0.5) * CONFETTI_SPREAD;
                this.launchY[i] = -random();
            }
            this.fallSpeed[i] = between(random, CONFETTI_FALL_MIN, CONFETTI_FALL_MAX);
            this.delay[i] = random() * CONFETTI_DELAY_MAX;
            this.life[i] = between(random, CONFETTI_LIFE_MIN, CONFETTI_LIFE_MAX);
            this.flutterHz[i] = between(random, CONFETTI_FLUTTER_HZ_MIN, CONFETTI_FLUTTER_HZ_MAX);
            this.flutterPhase[i] = random() * TAU;
            this.tumbleX[i] = (random() * 2 - 1) * CONFETTI_TUMBLE_MAX;
            this.tumbleY[i] = (random() * 2 - 1) * CONFETTI_TUMBLE_MAX;
            this.tumbleZ[i] = (random() * 2 - 1) * CONFETTI_TUMBLE_MAX;
            this.tumbleOffset[i] = random() * TAU;
            this.confetti.setColorAt(i, palette[Math.floor(random() * palette.length)]);
        }
        scene.add(this.confetti);

        this.handles = [this.puffMaterial, this.confettiMaterial];
    }

    // The self-lit materials, for the enhanced look to mark as not tone mapped.
    get materials(): readonly THREE.MeshBasicMaterial[] {
        return this.handles;
    }

    // 0..1: how much light the effects add now. Zero when nothing plays.
    get brightness(): number {
        return this.level;
    }

    // The world y of the dancer's feet.
    setFloorY(y: number): void {
        this.floorY = y;
    }

    setDetail(detail: DropEffectsDetail): void {
        this.puffs.count = PUFF_COUNT[detail];
        this.confetti.count = CONFETTI_COUNT[detail];
    }

    update(show: Readonly<ShowFrame>): void {
        if (this.disposed) return;
        const age = show.dropAge;
        if (!(age >= 0 && age < DROP_EFFECTS_SECONDS)) {
            if (!this.hiddenWritten) {
                this.puffs.visible = false;
                this.confetti.visible = false;
                this.puffMaterial.opacity = 0;
                this.level = 0;
                this.hiddenWritten = true;
            }
            return;
        }
        this.hiddenWritten = false;
        this.level = dropBrightnessAt(age);
        this.puffMaterial.opacity = this.level;
        // The jets' time is shorter than the confetti's; their mesh is not drawn once they are gone.
        this.puffs.visible = age < JET_END_SECONDS;
        this.confetti.visible = true;
        if (this.puffs.visible) this.updatePuffs(age);
        this.updateConfetti(age);
    }

    private updatePuffs(age: number): void {
        const { matrix, position, scale, quaternion, euler, color } = this;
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
                scale.set(size, size * PUFF_STRETCH, size);
                position.set(
                    this.puffSignX[i] * (JET_OFFSET + JET_LEAN * height) + this.puffJitterX[i] * u,
                    this.floorY + height + scale.y * 0.5,
                    this.puffSignZ[i] * (JET_OFFSET + JET_LEAN * height) + this.puffJitterZ[i] * u,
                );
                euler.set(0, this.puffYaw[i], 0);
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

    private updateConfetti(age: number): void {
        const { matrix, position, scale, quaternion, euler } = this;
        for (let i = 0; i < this.confetti.count; i++) {
            const t = age - this.delay[i];
            const remaining = this.life[i] - t;
            if (t < 0 || remaining <= 0) {
                scale.set(0, 0, 0);
                position.set(0, this.floorY, 0);
                quaternion.identity();
            } else {
                // Launch speed decays with drag toward a slow terminal fall; both integrate in closed form.
                const drag = CONFETTI_DRAG_SECONDS;
                const travel = drag * (1 - Math.exp(-t / drag));
                const flutter =
                    CONFETTI_FLUTTER_AMPLITUDE * Math.sin(TAU * this.flutterHz[i] * t + this.flutterPhase[i]);
                const x = this.startX[i] + this.launchX[i] * travel + flutter;
                const z = this.startZ[i] + this.launchZ[i] * travel + flutter * 0.7;
                const y = this.startY[i] - this.fallSpeed[i] * t + (this.launchY[i] + this.fallSpeed[i]) * travel;
                position.set(
                    Math.max(-CONFETTI_MAX_REACH, Math.min(CONFETTI_MAX_REACH, x)),
                    this.floorY + Math.max(CONFETTI_REST, Math.min(CONFETTI_MAX_HEIGHT, y)),
                    Math.max(-CONFETTI_MAX_REACH, Math.min(CONFETTI_MAX_REACH, z)),
                );
                const spin = t + this.tumbleOffset[i];
                euler.set(this.tumbleX[i] * spin, this.tumbleY[i] * spin, this.tumbleZ[i] * spin);
                quaternion.setFromEuler(euler);
                // Shrinks to nothing over the end of its life, so nothing pops out.
                const size =
                    smoothstep(0, CONFETTI_SHRINK_SECONDS, remaining) *
                    nearCameraFade(position.distanceTo(this.viewer), CONFETTI_NEAR_NONE, CONFETTI_NEAR_FULL);
                scale.set(size, size, size);
            }
            matrix.compose(position, quaternion, scale);
            this.confetti.setMatrixAt(i, matrix);
        }
        this.confetti.instanceMatrix.needsUpdate = true;
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.puffGeometry.dispose();
        this.puffMaterial.dispose();
        this.puffs.dispose();
        this.confettiGeometry.dispose();
        this.confettiMaterial.dispose();
        this.confetti.dispose();
        this.scene.remove(this.puffs, this.confetti);
    }
}
