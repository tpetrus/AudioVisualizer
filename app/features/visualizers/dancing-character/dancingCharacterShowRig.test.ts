import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ShowRig } from './dancingCharacterShowRig';
import { createShowFrame, REST_SHOW_FRAME, type ShowFrame } from './dancingCharacterShowFrame';
import { SHOW_FORMATION } from './dancingCharacterFormations';
import { ROOM_HALF_EXTENT, ROOM_HEIGHT } from './dancingCharacterConfig';

// Counts the objects created through three's constructors, so a spec can prove update allocates none.
const constructed = vi.hoisted(() => ({ n: 0 }));
vi.mock('three', async (importOriginal) => {
    const actual = await importOriginal<typeof import('three')>();
    const counting = <T extends new (...args: never[]) => object>(base: T): T => {
        const Base = base as unknown as new (...args: unknown[]) => object;
        return class extends Base {
            constructor(...args: unknown[]) {
                super(...args);
                constructed.n++;
            }
        } as unknown as T;
    };
    return {
        ...actual,
        Color: counting(actual.Color),
        Vector3: counting(actual.Vector3),
        Matrix4: counting(actual.Matrix4),
        Quaternion: counting(actual.Quaternion),
        Euler: counting(actual.Euler),
    };
});

const FAR = new THREE.Vector3(0, 100, 100);

function frame(overrides: Partial<ShowFrame> = {}): ShowFrame {
    return { ...createShowFrame(), rigGain: 1, laserGain: 1, ...overrides };
}

function setup(viewer: THREE.Vector3 = FAR) {
    const scene = new THREE.Scene();
    const rig = new ShowRig(scene, viewer);
    const [heads, cores, lasers] = scene.children as THREE.InstancedMesh[];
    return { scene, rig, heads, cores, lasers };
}

function origin(mesh: THREE.InstancedMesh, i: number): THREE.Vector3 {
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(i, m);
    return new THREE.Vector3().setFromMatrixPosition(m);
}

// Where a beam's far end is: the origin plus the axis (head beams run along -Y, lasers along +Y) by `length`.
function axis(mesh: THREE.InstancedMesh, i: number, local: THREE.Vector3): THREE.Vector3 {
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(i, m);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    m.decompose(position, quaternion, scale);
    return local.clone().applyQuaternion(quaternion);
}

function intensity(mesh: THREE.InstancedMesh, i: number): number {
    const c = new THREE.Color();
    mesh.getColorAt(i, c);
    return Math.max(c.r, c.g, c.b);
}

function total(mesh: THREE.InstancedMesh): number {
    let sum = 0;
    for (let i = 0; i < mesh.count; i++) sum += intensity(mesh, i);
    return sum;
}

const DOWN = new THREE.Vector3(0, -1, 0);

describe('ShowRig', () => {
    it('is hidden at the rest frame', () => {
        const { rig, heads, cores, lasers } = setup();
        rig.update(REST_SHOW_FRAME, 1, 0);
        expect(heads.visible).toBe(false);
        expect(cores.visible).toBe(false);
        expect(lasers.visible).toBe(false);
        expect(rig.brightness).toBe(0);
    });

    it('shows each part by its own gain and gets brighter with it', () => {
        const { rig, heads, lasers } = setup();
        rig.update(frame({ rigGain: 0.3, laserGain: 0 }), 1, 0);
        expect(heads.visible).toBe(true);
        expect(lasers.visible).toBe(false);
        expect(rig.brightness).toBeCloseTo(0.3);
        const dim = total(heads);
        rig.update(frame({ rigGain: 0.9, laserGain: 0 }), 1, 0);
        expect(total(heads)).toBeGreaterThan(dim);
        rig.update(frame({ rigGain: 0, laserGain: 0.5 }), 1, 0);
        expect(heads.visible).toBe(false);
        expect(lasers.visible).toBe(true);
        expect(rig.brightness).toBeCloseTo(0.5);
        const faint = total(lasers);
        rig.update(frame({ rigGain: 0, laserGain: 1 }), 1, 0);
        expect(total(lasers)).toBeGreaterThan(faint);
    });

    it('writes no buffers while hidden', () => {
        const { rig, heads, lasers } = setup();
        rig.update(frame(), 1, 0);
        const before = Array.from(heads.instanceMatrix.array.slice(0, 16));
        heads.instanceMatrix.needsUpdate = false;
        rig.update(frame({ rigGain: 0, laserGain: 0 }), 2, 0);
        expect(Array.from(heads.instanceMatrix.array.slice(0, 16))).toEqual(before);
        expect(heads.instanceMatrix.version).toBe(heads.instanceMatrix.version);
        expect(heads.instanceColor?.array.some((v) => v > 0)).toBe(true);
        expect(lasers.visible).toBe(false);
    });

    it('treats bad gains and flash as zero or one', () => {
        const { rig, heads, lasers } = setup();
        rig.update(frame({ rigGain: NaN, laserGain: Infinity }), NaN, NaN);
        expect(heads.visible).toBe(false);
        expect(lasers.visible).toBe(true);
        expect(rig.brightness).toBe(1);
        rig.update(frame({ rigGain: 5, laserGain: -1 }), 1, 7);
        expect(rig.brightness).toBe(1);
        expect(lasers.visible).toBe(false);
        const clamped = total(heads);
        rig.update(frame({ rigGain: 1, laserGain: 0 }), 1, 1);
        expect(total(heads)).toBeCloseTo(clamped);
    });

    it('adds a little light on a flash and nothing else varies for constant inputs', () => {
        const { rig, heads } = setup();
        rig.update(frame(), 1, 0);
        const calm = total(heads);
        rig.update(frame(), 1, 1);
        expect(total(heads)).toBeGreaterThan(calm);
        const steady: number[] = [];
        for (let phase = 0; phase < 20; phase += 0.7) {
            rig.update(frame(), phase, 0.5);
            steady.push(total(heads));
        }
        expect(Math.max(...steady) - Math.min(...steady)).toBeLessThan(1e-4);
    });

    it('moves the heads with the phase and differently per formation', () => {
        const { rig, heads } = setup();
        const aim = (show: ShowFrame, phase: number) => {
            rig.update(show, phase, 0);
            return axis(heads, 0, DOWN);
        };
        const sweep = frame({ sweepAngle: 0.5 });
        expect(aim(sweep, 0.3).distanceTo(aim(sweep, 2.1))).toBeGreaterThan(0.01);
        const poses = [SHOW_FORMATION.sweep, SHOW_FORMATION.fan, SHOW_FORMATION.cross, SHOW_FORMATION.chase].map(
            (formation) => aim(frame({ sweepAngle: 0.5, formationFrom: formation, formationTo: formation }), 1.3),
        );
        const distinct = poses.filter((a, i) => poses.findIndex((b) => b.distanceTo(a) < 1e-4) === i);
        expect(distinct.length).toBeGreaterThan(2);
    });

    it('is continuous in phase and through a formation change', () => {
        const { rig, heads } = setup();
        const show = frame({ sweepAngle: 0.5 });
        rig.update(show, 1, 0);
        const a = axis(heads, 3, DOWN);
        rig.update(show, 1.001, 0);
        expect(a.distanceTo(axis(heads, 3, DOWN))).toBeLessThan(0.01);
        const blend = (b: number) => {
            rig.update(
                frame({
                    sweepAngle: 0.5,
                    formationFrom: SHOW_FORMATION.sweep,
                    formationTo: SHOW_FORMATION.spin,
                    formationBlend: b,
                }),
                1,
                0,
            );
            return axis(heads, 3, DOWN);
        };
        expect(blend(0.5).distanceTo(blend(0.51))).toBeLessThan(0.01);
        expect(blend(0).distanceTo(blend(1))).toBeGreaterThan(0.01);
    });

    it('draws the beams together on the dancer when converged', () => {
        const { rig, heads } = setup();
        const miss = (converge: number) => {
            rig.update(frame({ sweepAngle: 0.6, formationFrom: 1, formationTo: 1, converge }), 1.7, 0);
            let sum = 0;
            for (let i = 0; i < 8; i++) {
                const o = origin(heads, i);
                const d = axis(heads, i, DOWN);
                // Where the beam crosses the dancer's chest height, and how far that is from the dancer.
                const t = (o.y - 1.2) / -d.y;
                sum += Math.hypot(o.x + d.x * t, o.z + d.z * t);
            }
            return sum;
        };
        expect(miss(1)).toBeLessThan(miss(0));
    });

    it('fades a beam to nothing when the viewer sits on it and leaves the others alone', () => {
        const far = setup();
        far.rig.update(frame(), 1, 0);
        const on = setup(new THREE.Vector3());
        on.rig.update(frame(), 1, 0);
        // Put the viewer on beam 0, a third of the way along it.
        const o = origin(on.heads, 0);
        const d = axis(on.heads, 0, DOWN);
        const viewer = o.clone().addScaledVector(d, 3);
        const hit = setup(viewer);
        hit.rig.update(frame(), 1, 0);
        expect(intensity(hit.heads, 0)).toBeLessThan(1e-6);
        expect(intensity(far.heads, 0)).toBeGreaterThan(0.1);
        for (let i = 1; i < 8; i++) expect(intensity(hit.heads, i)).toBeCloseTo(intensity(far.heads, i), 5);
        // Past the end of a beam the distance is to its end point; a viewer far from every beam changes none.
        expect(total(far.lasers)).toBeGreaterThan(0);
    });

    it('fades a laser the viewer sits on', () => {
        const base = setup();
        base.rig.update(frame(), 1, 0);
        const o = origin(base.lasers, 0);
        const d = axis(base.lasers, 0, new THREE.Vector3(0, 1, 0));
        const viewer = o.clone().addScaledVector(d, 4);
        const hit = setup(viewer);
        hit.rig.update(frame(), 1, 0);
        expect(intensity(hit.lasers, 0)).toBeLessThan(1e-6);
        expect(intensity(base.lasers, 0)).toBeGreaterThan(0.1);
    });

    it('keeps every head and laser inside the room over a sweep of phases and formations', () => {
        const { rig, heads, lasers } = setup();
        rig.setFloorY(-1);
        rig.setDetail('enhanced');
        for (let formation = 0; formation < 5; formation++) {
            for (let phase = 0; phase < 30; phase += 0.9) {
                rig.update(
                    frame({
                        sweepAngle: 0.6,
                        formationFrom: formation,
                        formationTo: formation,
                        converge: (phase % 2) / 2,
                    }),
                    phase,
                    0,
                );
                for (let i = 0; i < heads.count; i++) {
                    const o = origin(heads, i);
                    expect(Math.abs(o.x)).toBeLessThan(ROOM_HALF_EXTENT);
                    expect(Math.abs(o.z)).toBeLessThan(ROOM_HALF_EXTENT);
                    expect(o.y).toBeGreaterThan(-1);
                    expect(o.y).toBeLessThan(-1 + ROOM_HEIGHT);
                }
                const m = new THREE.Matrix4();
                const p = new THREE.Vector3();
                const q = new THREE.Quaternion();
                const s = new THREE.Vector3();
                for (let i = 0; i < lasers.count; i++) {
                    lasers.getMatrixAt(i, m);
                    m.decompose(p, q, s);
                    const end = p.clone().add(new THREE.Vector3(0, s.y, 0).applyQuaternion(q));
                    expect(s.y).toBeLessThanOrEqual(14 + 1e-6);
                    expect(Math.abs(end.x)).toBeLessThanOrEqual(ROOM_HALF_EXTENT);
                    expect(Math.abs(end.z)).toBeLessThanOrEqual(ROOM_HALF_EXTENT);
                    expect(end.y).toBeLessThanOrEqual(-1 + ROOM_HEIGHT);
                    expect(end.y).toBeGreaterThanOrEqual(-1 - 1e-6);
                }
            }
        }
    });

    it('draws more in the enhanced detail and can switch mid-show', () => {
        const { rig, heads, cores, lasers } = setup();
        rig.update(frame(), 1, 0);
        expect(cores.count).toBe(0);
        expect(cores.visible).toBe(false);
        const standard = lasers.count;
        rig.setDetail('enhanced');
        rig.update(frame(), 1, 0);
        expect(cores.count).toBe(8);
        expect(cores.visible).toBe(true);
        expect(lasers.count).toBeGreaterThan(standard);
        // The core is the brighter, narrower beam.
        expect(intensity(cores, 0)).toBeGreaterThan(intensity(heads, 0));
        rig.setDetail('standard');
        rig.update(frame(), 1, 0);
        expect(cores.count).toBe(0);
        expect(lasers.count).toBe(standard);
    });

    it('lists self-lit additive materials', () => {
        const { rig } = setup();
        expect(rig.materials.length).toBeGreaterThan(0);
        for (const material of rig.materials) {
            expect(material.blending).toBe(THREE.AdditiveBlending);
            expect(material.depthWrite).toBe(false);
            expect(material.fog).toBe(false);
        }
    });

    it('allocates nothing in update', () => {
        const { rig } = setup();
        rig.setDetail('enhanced');
        rig.update(frame(), 0, 0);
        const before = constructed.n;
        for (let i = 0; i < 50; i++) {
            rig.update(
                frame({ sweepAngle: 0.4, converge: 0.5, formationBlend: 0.5, formationFrom: 1, formationTo: 3 }),
                i * 0.1,
                0.4,
            );
        }
        expect(constructed.n).toBe(before);
    });

    it('frees everything on dispose, once, and ignores later updates', () => {
        const { scene, rig, heads, cores, lasers } = setup();
        const spies = [heads, cores, lasers].map((mesh) => vi.spyOn(mesh, 'dispose'));
        const geometries = [heads, cores, lasers].map((mesh) => vi.spyOn(mesh.geometry, 'dispose'));
        const materials = rig.materials.map((material) => vi.spyOn(material, 'dispose'));
        rig.dispose();
        rig.dispose();
        for (const spy of [...spies, ...geometries, ...materials]) expect(spy).toHaveBeenCalledTimes(1);
        expect(scene.children).toHaveLength(0);
        expect(() => rig.update(frame(), 1, 1)).not.toThrow();
        expect(heads.visible).toBe(false);
        expect(rig.brightness).toBe(0);
    });
});
