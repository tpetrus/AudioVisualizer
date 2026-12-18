import * as THREE from 'three';
import {
    CLUB_CONE_FADE_END,
    CLUB_CONE_FADE_START,
    CLUB_CONE_TILT,
    CLUB_LIGHT_COLORS,
    ROOM_HALF_EXTENT,
    ROOM_HEIGHT,
} from './dancingCharacterConfig';
import { nearCameraFade, writeBeamPose, type BeamPose } from './dancingCharacterFormations';
import type { ShowFrame } from './dancingCharacterShowFrame';

// The extra lights that join the club when the music peaks: eight moving heads on a ring and two fans of laser beams.
// Everything here is self-lit and additive, so scaling a beam's instance color is scaling its opacity.

export type ShowRigDetail = 'standard' | 'enhanced';

// The moving heads: how many, how far out and how high above the feet they hang. The height keeps them just under the
// roof trusses' bottom chord (the ceiling is ROOM_HEIGHT up, the trusses hang about 1.5 m below it).
const HEAD_COUNT = 8;
const HEAD_RING_RADIUS = 6.5;
const HEAD_HEIGHT = 6.3;
// The club's own four cones sit at 0, 90, 180 and 270 degrees; a half step of the heads' spacing keeps every head clear
// of them so no two sources stack.
const HEAD_AZIMUTH_OFFSET = Math.PI / HEAD_COUNT;
// A head's beam is slimmer and longer than a club cone so the two read as different lights.
const HEAD_LENGTH = 10;
const HEAD_RADIUS = 0.13;
const HEAD_CORE_RADIUS = 0.05;
// Rings and segments are fixed at the enhanced size (the pools never change shape), and are still cheap: two meshes.
const HEAD_RADIAL_SEGMENTS = 12;
const HEAD_HEIGHT_SEGMENTS = 12;
// Beam brightness (additive) at the full gain, plus the extra a full flash adds. The core is a narrower, brighter beam.
const HEAD_BASE = 0.3;
const HEAD_FLASH = 0.15;
const HEAD_CORE_SCALE = 2.2;

// The laser fans: two sources high at the back corners, how many beams per fan in each detail level (the pool holds the
// larger), and how long and thin the beams are. The length is clipped to the room, so a beam never leaves the walls.
const FAN_COUNT = 2;
const LASER_SOURCE_HEIGHT = 5.5;
const LASER_SOURCE_OUT = 6;
const LASERS_STANDARD = 7;
const LASERS_ENHANCED = 12;
const LASER_LENGTH = 14;
const LASER_RADIUS = 0.014;
const LASER_RADIAL_SEGMENTS = 5;
// Lasers are crisp, so they are brighter than the soft heads.
const LASER_BASE = 0.85;
const LASER_COLORS = ['#3dff7a', '#ff2bd6'] as const;
// The arc's width in radians, and how much it breathes with the club's phase; the pitch (down is positive), and how far
// it tilts up and down. The extremes keep a 14 m beam from reaching the floor in front of the source.
const LASER_ARC = 0.95;
const LASER_ARC_BREATH = 0.45;
// A shallow resting pitch keeps the beams passing over the dancer's head rather than into the floor.
const LASER_PITCH = 0.2;
const LASER_PITCH_TILT = 0.22;
// A fan's phase speeds are slow fractions of the club's phase, so the fans move calmly under any sweep rate.
const LASER_ARC_SPEED = 0.6;
const LASER_PITCH_SPEED = 0.35;
// The distance from the room's walls, floor and ceiling at which a laser is cut short.
const ROOM_MARGIN = 0.2;
const LASER_FLOOR_MARGIN = 0.1;

// A beam is gone this close to the camera and full from the second distance, in meters, so one crossing the orbiting
// camera fades instead of washing the picture out.
const NEAR_NONE = 0.6;
const NEAR_FULL = 1.6;

const Y_AXIS = new THREE.Vector3(0, 1, 0);

function finiteUnit(value: number): number {
    return Number.isNaN(value) ? 0 : Math.min(1, Math.max(0, value));
}

// The distance from the viewer to the closest point of the segment that starts at (ox, oy, oz) and runs `length` along
// the unit direction (dx, dy, dz). Plain arithmetic, so it allocates nothing.
function segmentDistance(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    length: number,
    viewer: Readonly<THREE.Vector3>,
): number {
    const wx = viewer.x - ox;
    const wy = viewer.y - oy;
    const wz = viewer.z - oz;
    const along = Math.min(length, Math.max(0, wx * dx + wy * dy + wz * dz));
    return Math.hypot(wx - dx * along, wy - dy * along, wz - dz * along);
}

// How far along one axis of a beam that starts at `from` and points `step` per unit it takes to leave the slab between
// `lo` and `hi`. The tiny offset keeps a beam that runs parallel to the slab finite instead of dividing by zero.
function reach(from: number, step: number, lo: number, hi: number): number {
    const safe = step + 1e-9;
    return Math.max((lo - from) / safe, (hi - from) / safe);
}

export class ShowRig {
    private readonly scene: THREE.Scene;
    private readonly viewer: Readonly<THREE.Vector3>;
    private readonly headGeometry: THREE.CylinderGeometry;
    private readonly coreGeometry: THREE.CylinderGeometry;
    private readonly laserGeometry: THREE.CylinderGeometry;
    private readonly headMaterial: THREE.MeshBasicMaterial;
    private readonly laserMaterial: THREE.MeshBasicMaterial;
    private readonly heads: THREE.InstancedMesh;
    private readonly cores: THREE.InstancedMesh;
    private readonly lasers: THREE.InstancedMesh;
    private readonly headColors: THREE.Color[] = [];
    private readonly laserColors: THREE.Color[] = [];
    private readonly pose: BeamPose = { lean: 0, side: 0 };
    private readonly matrix = new THREE.Matrix4();
    private readonly position = new THREE.Vector3();
    private readonly direction = new THREE.Vector3();
    private readonly scale = new THREE.Vector3();
    private readonly quaternion = new THREE.Quaternion();
    private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
    private readonly color = new THREE.Color();
    private floorY = 0;
    private lasersPerFan = LASERS_STANDARD;
    private shown = 0;
    private disposed = false;

    // `viewer` is the camera's position, owned by the caller and read every update.
    constructor(scene: THREE.Scene, viewer: Readonly<THREE.Vector3>) {
        this.scene = scene;
        this.viewer = viewer;

        // A slim open cone with its apex at the origin pointing down, like the club's: vertex colors carry the fade along
        // the beam, so it is brightest at the source and dissolves before it could reach the floor.
        const slim = (radius: number): THREE.CylinderGeometry => {
            const geometry = new THREE.CylinderGeometry(
                0.001,
                radius,
                HEAD_LENGTH,
                HEAD_RADIAL_SEGMENTS,
                HEAD_HEIGHT_SEGMENTS,
                true,
            ).translate(0, -HEAD_LENGTH / 2, 0);
            const vertices = geometry.getAttribute('position');
            const fade = new Float32Array(vertices.count * 3);
            for (let i = 0; i < vertices.count; i++) {
                const along = -vertices.getY(i) / HEAD_LENGTH;
                const t = Math.min(
                    1,
                    Math.max(0, (along - CLUB_CONE_FADE_START) / (CLUB_CONE_FADE_END - CLUB_CONE_FADE_START)),
                );
                fade.fill(1 - t * t * (3 - 2 * t), i * 3, i * 3 + 3);
            }
            geometry.setAttribute('color', new THREE.BufferAttribute(fade, 3));
            return geometry;
        };
        this.headGeometry = slim(HEAD_RADIUS);
        this.coreGeometry = slim(HEAD_CORE_RADIUS);
        // A laser is a thin tube from the origin up its +Y axis; each instance scales it to its clipped length.
        this.laserGeometry = new THREE.CylinderGeometry(
            LASER_RADIUS,
            LASER_RADIUS,
            1,
            LASER_RADIAL_SEGMENTS,
            1,
            true,
        ).translate(0, 0.5, 0);

        const additive = {
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            // The haze would wash the beams toward the fog color; they should stay saturated.
            fog: false,
        } as const;
        this.headMaterial = new THREE.MeshBasicMaterial({ ...additive, vertexColors: true });
        this.laserMaterial = new THREE.MeshBasicMaterial(additive);

        this.heads = this.makeMesh(this.headGeometry, this.headMaterial, HEAD_COUNT);
        this.cores = this.makeMesh(this.coreGeometry, this.headMaterial, HEAD_COUNT);
        this.lasers = this.makeMesh(this.laserGeometry, this.laserMaterial, FAN_COUNT * LASERS_ENHANCED);
        for (let i = 0; i < HEAD_COUNT; i++) {
            this.headColors.push(new THREE.Color(CLUB_LIGHT_COLORS[i % CLUB_LIGHT_COLORS.length]));
        }
        for (let f = 0; f < FAN_COUNT; f++) this.laserColors.push(new THREE.Color(LASER_COLORS[f]));
        // The color buffers exist from the start, so update never has to create one.
        for (let i = 0; i < HEAD_COUNT; i++) {
            this.heads.setColorAt(i, this.headColors[i]);
            this.cores.setColorAt(i, this.headColors[i]);
        }
        for (let i = 0; i < FAN_COUNT * LASERS_ENHANCED; i++) this.lasers.setColorAt(i, this.laserColors[0]);
        this.setDetail('standard');
        scene.add(this.heads, this.cores, this.lasers);
    }

    private makeMesh(
        geometry: THREE.BufferGeometry,
        material: THREE.MeshBasicMaterial,
        count: number,
    ): THREE.InstancedMesh {
        const mesh = new THREE.InstancedMesh(geometry, material, count);
        mesh.frustumCulled = false;
        mesh.visible = false;
        return mesh;
    }

    // The beams are self-lit; the enhanced look turns tone mapping off on them.
    get materials(): readonly THREE.MeshBasicMaterial[] {
        return [this.headMaterial, this.laserMaterial];
    }

    // The world y of the dancer's feet, which the heights above are measured from.
    setFloorY(y: number): void {
        this.floorY = y;
    }

    // The enhanced look adds the heads' inner cores and more laser beams per fan. The pools are already their full size.
    setDetail(detail: ShowRigDetail): void {
        this.lasersPerFan = detail === 'enhanced' ? LASERS_ENHANCED : LASERS_STANDARD;
        this.heads.count = HEAD_COUNT;
        this.cores.count = detail === 'enhanced' ? HEAD_COUNT : 0;
        this.lasers.count = FAN_COUNT * this.lasersPerFan;
    }

    // The larger of the moving heads' and the lasers' gain as drawn: 0 when both are hidden.
    get brightness(): number {
        return this.shown;
    }

    // `phase` is the club's integrated sweep phase in radians and `flash` its limited flash level, 0..1.
    update(show: Readonly<ShowFrame>, phase: number, flash: number): void {
        if (this.disposed) return;
        const rigGain = finiteUnit(show.rigGain);
        const laserGain = finiteUnit(show.laserGain);
        const flashLevel = finiteUnit(flash);
        const safePhase = Number.isFinite(phase) ? phase : 0;
        this.shown = Math.max(rigGain, laserGain);

        const headsOn = rigGain > 0;
        const lasersOn = laserGain > 0;
        this.heads.visible = headsOn;
        this.cores.visible = headsOn && this.cores.count > 0;
        this.lasers.visible = lasersOn;
        if (headsOn) this.updateHeads(show, safePhase, rigGain * (HEAD_BASE + HEAD_FLASH * flashLevel));
        if (lasersOn) this.updateLasers(safePhase, laserGain * LASER_BASE);
    }

    private updateHeads(show: Readonly<ShowFrame>, phase: number, intensity: number): void {
        const { matrix, position, direction, scale, quaternion, euler, color, pose, viewer } = this;
        const withCores = this.cores.count > 0;
        scale.set(1, 1, 1);
        for (let i = 0; i < HEAD_COUNT; i++) {
            const angle = (i / HEAD_COUNT) * Math.PI * 2 + HEAD_AZIMUTH_OFFSET;
            position.set(
                Math.cos(angle) * HEAD_RING_RADIUS,
                this.floorY + HEAD_HEIGHT,
                Math.sin(angle) * HEAD_RING_RADIUS,
            );
            writeBeamPose(show, i, HEAD_COUNT, phase, pose);
            // The same Y, X, Z order as the club's cones: Y turns the lean toward the middle, X leans, Z swings sideways.
            euler.set(CLUB_CONE_TILT + pose.lean, Math.PI / 2 - angle, pose.side, 'YXZ');
            quaternion.setFromEuler(euler);
            direction.set(0, -1, 0).applyQuaternion(quaternion);
            matrix.compose(position, quaternion, scale);
            this.heads.setMatrixAt(i, matrix);
            if (withCores) this.cores.setMatrixAt(i, matrix);

            const near = nearCameraFade(
                segmentDistance(
                    position.x,
                    position.y,
                    position.z,
                    direction.x,
                    direction.y,
                    direction.z,
                    HEAD_LENGTH,
                    viewer,
                ),
                NEAR_NONE,
                NEAR_FULL,
            );
            this.heads.setColorAt(i, color.copy(this.headColors[i]).multiplyScalar(intensity * near));
            if (withCores) {
                this.cores.setColorAt(
                    i,
                    color.copy(this.headColors[i]).multiplyScalar(intensity * near * HEAD_CORE_SCALE),
                );
            }
        }
        this.heads.instanceMatrix.needsUpdate = true;
        this.heads.instanceColor!.needsUpdate = true;
        if (withCores) {
            this.cores.instanceMatrix.needsUpdate = true;
            this.cores.instanceColor!.needsUpdate = true;
        }
    }

    private updateLasers(phase: number, intensity: number): void {
        const { matrix, position, direction, scale, quaternion, color, viewer } = this;
        const count = this.lasersPerFan;
        const limit = ROOM_HALF_EXTENT - ROOM_MARGIN;
        const floor = this.floorY + LASER_FLOOR_MARGIN;
        const ceiling = this.floorY + ROOM_HEIGHT - ROOM_MARGIN;
        for (let f = 0; f < FAN_COUNT; f++) {
            // The two fans sit at opposite back corners and breathe and tilt out of step with each other.
            const side = f === 0 ? -1 : 1;
            const ox = side * LASER_SOURCE_OUT;
            const oy = this.floorY + LASER_SOURCE_HEIGHT;
            const oz = -LASER_SOURCE_OUT;
            const toDancer = Math.atan2(-oz, -ox);
            const arc = LASER_ARC + LASER_ARC_BREATH * Math.sin(phase * LASER_ARC_SPEED + f * Math.PI);
            const pitch = LASER_PITCH + LASER_PITCH_TILT * Math.sin(phase * LASER_PITCH_SPEED + f * 2);
            position.set(ox, oy, oz);
            for (let j = 0; j < count; j++) {
                const yaw = toDancer + arc * (j / (count - 1) - 0.5);
                const flat = Math.cos(pitch);
                direction.set(flat * Math.cos(yaw), -Math.sin(pitch), flat * Math.sin(yaw));
                // Cut the beam where it would meet a wall, the ceiling or the floor.
                let length = LASER_LENGTH;
                length = Math.min(
                    length,
                    reach(ox, direction.x, -limit, limit),
                    reach(oz, direction.z, -limit, limit),
                    reach(oy, direction.y, floor, ceiling),
                );
                length = Math.max(0, length);

                quaternion.setFromUnitVectors(Y_AXIS, direction);
                scale.set(1, length, 1);
                matrix.compose(position, quaternion, scale);
                const index = f * count + j;
                this.lasers.setMatrixAt(index, matrix);
                const near = nearCameraFade(
                    segmentDistance(ox, oy, oz, direction.x, direction.y, direction.z, length, viewer),
                    NEAR_NONE,
                    NEAR_FULL,
                );
                this.lasers.setColorAt(index, color.copy(this.laserColors[f]).multiplyScalar(intensity * near));
            }
        }
        this.lasers.instanceMatrix.needsUpdate = true;
        this.lasers.instanceColor!.needsUpdate = true;
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.scene.remove(this.heads, this.cores, this.lasers);
        this.heads.dispose();
        this.cores.dispose();
        this.lasers.dispose();
        this.headGeometry.dispose();
        this.coreGeometry.dispose();
        this.laserGeometry.dispose();
        this.headMaterial.dispose();
        this.laserMaterial.dispose();
        this.shown = 0;
    }
}
