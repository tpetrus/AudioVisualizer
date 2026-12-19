import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
    DROP_EFFECTS_SECONDS,
    DropEffects,
    dropBrightnessAt,
    type DropEffectsDetail,
} from './dancingCharacterDropEffects';
import { ROOM_HEIGHT } from './dancingCharacterConfig';
import { createShowFrame } from './dancingCharacterShowFrame';

// Counts the objects created through three's constructors, so a spec can prove update allocates none.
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

type Instanced = THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

// Far enough that nothing is faded for being close to the camera.
const FAR = new THREE.Vector3(0, 0, 100);

function setup(detail: DropEffectsDetail = 'standard', viewer: THREE.Vector3 = FAR) {
    const scene = new THREE.Scene();
    const effects = new DropEffects(scene, viewer);
    effects.setDetail(detail);
    const meshes = scene.children as Instanced[];
    const puffs = meshes.find((m) => m.material.blending === THREE.AdditiveBlending)!;
    const confetti = meshes.find((m) => m !== puffs)!;
    const show = createShowFrame();
    const at = (age: number) => {
        show.dropAge = age;
        effects.update(show);
    };
    return { scene, effects, puffs, confetti, at };
}

function matrices(mesh: THREE.InstancedMesh): number[] {
    return Array.from(mesh.instanceMatrix.array.slice(0, mesh.count * 16));
}

// A piece read straight from the instance matrix: a zero-scale matrix is singular, which Matrix4.decompose reports as unit
// scale, so the scale is taken from the first column.
function piece(mesh: THREE.InstancedMesh, i: number) {
    const e = mesh.instanceMatrix.array;
    const o = i * 16;
    return { x: e[o + 12], y: e[o + 13], z: e[o + 14], size: Math.hypot(e[o], e[o + 1], e[o + 2]) };
}

describe('DropEffects at rest', () => {
    it('adds hidden objects and shows nothing for odd or finished ages', () => {
        const { scene, effects, puffs, confetti, at } = setup();
        expect(scene.children).toHaveLength(2);
        expect(puffs.visible).toBe(false);
        expect(confetti.visible).toBe(false);
        expect(effects.brightness).toBe(0);
        at(1);
        expect(confetti.visible).toBe(true);
        for (const age of [-1, NaN, Infinity, DROP_EFFECTS_SECONDS, DROP_EFFECTS_SECONDS + 3]) {
            at(1);
            at(age);
            expect(puffs.visible).toBe(false);
            expect(confetti.visible).toBe(false);
            expect(effects.brightness).toBe(0);
        }
    });

    it('stays within the six second ceiling and writes no buffers once hidden', () => {
        const { puffs, confetti, at } = setup();
        expect(DROP_EFFECTS_SECONDS).toBeLessThanOrEqual(6);
        at(1);
        at(Infinity);
        const before = [matrices(puffs), matrices(confetti)];
        const versions = [puffs.instanceMatrix.version, confetti.instanceMatrix.version];
        at(Infinity);
        at(-1);
        at(NaN);
        expect([matrices(puffs), matrices(confetti)]).toEqual(before);
        expect([puffs.instanceMatrix.version, confetti.instanceMatrix.version]).toEqual(versions);
    });

    it('marks the jets gone after their time while the confetti plays on', () => {
        const { puffs, confetti, at } = setup();
        at(1);
        expect(puffs.visible).toBe(true);
        at(3);
        expect(puffs.visible).toBe(false);
        expect(confetti.visible).toBe(true);
    });
});

describe('DropEffects replay', () => {
    it('draws the same picture for equal ages whatever came before', () => {
        const a = setup();
        const b = setup();
        a.at(0.2);
        a.at(4);
        a.at(1.7);
        b.at(1.7);
        expect(matrices(a.puffs)).toEqual(matrices(b.puffs));
        expect(matrices(a.confetti)).toEqual(matrices(b.confetti));
        expect(Array.from(a.puffs.instanceColor!.array)).toEqual(Array.from(b.puffs.instanceColor!.array));
        expect(a.effects.brightness).toBe(b.effects.brightness);
    });

    it('differs between ages', () => {
        const { confetti, at } = setup();
        at(1);
        const one = matrices(confetti);
        at(2);
        expect(matrices(confetti)).not.toEqual(one);
    });
});

describe('DropEffects bounds', () => {
    for (const detail of ['standard', 'enhanced'] as const) {
        for (const floorY of [0, -0.8]) {
            it(`keeps every piece inside the room and over the floor (${detail}, floor ${floorY})`, () => {
                const { effects, puffs, confetti, at } = setup(detail);
                effects.setFloorY(floorY);
                let sawPuff = false;
                let sawConfetti = false;
                for (let age = 0; age < DROP_EFFECTS_SECONDS; age += 0.05) {
                    at(age);
                    for (const mesh of [puffs, confetti]) {
                        if (!mesh.visible) continue;
                        for (let i = 0; i < mesh.count; i++) {
                            const position = piece(mesh, i);
                            if (position.size === 0) continue;
                            if (mesh === puffs) sawPuff = true;
                            else sawConfetti = true;
                            expect(Math.abs(position.x)).toBeLessThanOrEqual(6);
                            expect(Math.abs(position.z)).toBeLessThanOrEqual(6);
                            expect(position.y).toBeGreaterThanOrEqual(floorY - 1e-6);
                            expect(position.y - floorY).toBeLessThan(ROOM_HEIGHT);
                        }
                    }
                }
                expect(sawPuff).toBe(true);
                expect(sawConfetti).toBe(true);
            });
        }
    }

    it('shoots the jets up 4 to 5 m at the corners', () => {
        const { puffs, at } = setup('enhanced');
        let top = 0;
        for (let age = 0; age < 2.5; age += 0.05) {
            at(age);
            for (let i = 0; i < puffs.count; i++) {
                const position = piece(puffs, i);
                if (position.size === 0) continue;
                expect(Math.abs(position.x)).toBeGreaterThan(3.3);
                expect(Math.abs(position.z)).toBeGreaterThan(3.3);
                top = Math.max(top, position.y);
            }
        }
        expect(top).toBeGreaterThan(3.8);
        expect(top).toBeLessThan(6);
    });

    it('shrinks all confetti to nothing by the end', () => {
        const { confetti, at } = setup('enhanced');
        at(DROP_EFFECTS_SECONDS - 0.001);
        for (let i = 0; i < confetti.count; i++) {
            expect(piece(confetti, i).size).toBe(0);
        }
    });
});

describe('DropEffects brightness', () => {
    for (const fps of [30, 60, 144]) {
        it(`rises at most 0.6 per second and is continuous at ${fps} fps`, () => {
            const { effects, at } = setup();
            const dt = 1 / fps;
            let last = 0;
            let peak = 0;
            for (let age = 0; age < DROP_EFFECTS_SECONDS + 1; age += dt) {
                at(age);
                const level = effects.brightness;
                expect(level - last).toBeLessThanOrEqual(0.6 * dt + 1e-9);
                expect(Math.abs(level - last)).toBeLessThan(0.02 * (60 / fps) + 1e-9);
                expect(level).toBeGreaterThanOrEqual(0);
                expect(level).toBeLessThanOrEqual(1);
                peak = Math.max(peak, level);
                last = level;
            }
            expect(peak).toBeGreaterThan(0.4);
            expect(last).toBe(0);
        });
    }

    it('follows the drawn opacity and is zero at the end', () => {
        const { effects, puffs, at } = setup();
        at(0.9);
        expect(effects.brightness).toBeGreaterThan(0);
        expect(puffs.material.opacity).toBe(effects.brightness);
        at(2.5);
        expect(effects.brightness).toBe(0);
        expect(dropBrightnessAt(-1)).toBe(0);
        expect(dropBrightnessAt(NaN)).toBe(0);
        expect(dropBrightnessAt(DROP_EFFECTS_SECONDS)).toBe(0);
    });
});

describe('DropEffects detail', () => {
    it('draws more at the enhanced level, also when switched mid-drop', () => {
        const { effects, puffs, confetti, at } = setup('standard');
        const standard = [puffs.count, confetti.count];
        expect(standard).toEqual([40, 220]);
        at(1);
        effects.setDetail('enhanced');
        at(1);
        expect(puffs.count).toBe(80);
        expect(confetti.count).toBe(450);
        const visibleCount = (mesh: THREE.InstancedMesh): number => {
            let n = 0;
            for (let i = 0; i < mesh.count; i++) if (piece(mesh, i).size > 0) n++;
            return n;
        };
        expect(visibleCount(confetti)).toBeGreaterThan(standard[1] * 0.8);
        expect(visibleCount(puffs)).toBeGreaterThan(standard[0] * 0.8);
        effects.setDetail('standard');
        expect(confetti.count).toBe(220);
        expect(puffs.count).toBe(40);
    });

    it('exposes the self-lit materials', () => {
        const { effects, puffs, confetti } = setup();
        expect(effects.materials).toEqual([puffs.material, confetti.material]);
        expect(puffs.material.depthWrite).toBe(false);
        expect(puffs.material.fog).toBe(false);
        expect(puffs.frustumCulled).toBe(false);
        expect(confetti.frustumCulled).toBe(false);
    });
});

describe('confetti near the camera', () => {
    it('shrinks away before it can fill the picture, and leaves the pieces farther off alone', () => {
        const far = setup();
        far.at(1.5);
        const piece = new THREE.Vector3().fromArray(far.confetti.instanceMatrix.array, 12);
        const near = setup('standard', piece);
        near.at(1.5);
        const size = (mesh: THREE.InstancedMesh, i: number) =>
            new THREE.Vector3().fromArray(mesh.instanceMatrix.array, i * 16).length();
        let untouched = 0;
        expect(size(far.confetti, 0)).toBeGreaterThan(0.9);
        for (let i = 0; i < far.confetti.count; i++) {
            const away = new THREE.Vector3()
                .fromArray(far.confetti.instanceMatrix.array, i * 16 + 12)
                .distanceTo(piece);
            if (away < 1.2) expect(size(near.confetti, i)).toBe(0);
            else if (away > 2.8) {
                expect(size(near.confetti, i)).toBe(size(far.confetti, i));
                untouched++;
            }
        }
        expect(untouched).toBeGreaterThan(0);
    });
});

describe('DropEffects allocation and disposal', () => {
    it('allocates nothing in update', () => {
        const { effects, at } = setup('enhanced');
        effects.setFloorY(0.3);
        at(0.1);
        const before = { ...constructed };
        for (let age = 0; age < 7; age += 0.1) at(age);
        at(Infinity);
        expect(constructed).toEqual(before);
    });

    it('disposes everything, removes the children and is idempotent', () => {
        const { scene, effects, puffs, confetti, at } = setup();
        const disposed = [
            vi.spyOn(puffs.geometry, 'dispose'),
            vi.spyOn(puffs.material, 'dispose'),
            vi.spyOn(confetti.geometry, 'dispose'),
            vi.spyOn(confetti.material, 'dispose'),
            vi.spyOn(puffs, 'dispose'),
            vi.spyOn(confetti, 'dispose'),
        ];
        effects.dispose();
        effects.dispose();
        for (const spy of disposed) expect(spy).toHaveBeenCalledTimes(1);
        expect(scene.children).toHaveLength(0);
        expect(() => at(1)).not.toThrow();
        expect(puffs.visible).toBe(false);
    });
});
