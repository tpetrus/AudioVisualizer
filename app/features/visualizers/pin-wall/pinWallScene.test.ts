import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { labTestSignals } from '~/test/labThree';
import { pinWallBudgetFor } from './pinWallBudget';
import { DEPTH_DEFAULT, DEPTH_MAX, REACH, REDUCED_MOTION_DAMPING, STIFFNESS_DEFAULT } from './pinWallConfig';
import { BASS_SHARE, PinWall } from './pinWallScene';
import { KEY_BASE, TIP_BEAT_GAIN, TIP_FLASH_GAIN } from './pinWallSignals';
import type { PinWallSettings } from './pinWallTypes';

const settings = (overrides: Partial<PinWallSettings> = {}): PinWallSettings => ({
    depth: DEPTH_DEFAULT,
    relief: 1,
    stiffness: STIFFNESS_DEFAULT,
    ...overrides,
});

function make(options: { tier?: 'full' | 'low'; aspect?: number; reducedMotion?: boolean } = {}) {
    return new PinWall({
        tier: options.tier ?? 'full',
        aspect: options.aspect ?? 16 / 9,
        settings: settings(),
        reducedMotion: options.reducedMotion ?? false,
    });
}

const matricesOf = (wall: PinWall) => wall.mesh.instanceMatrix.array as Float32Array;

describe('PinWall', () => {
    it('builds one instanced mesh at the full tier capacity with the lab look', () => {
        const wall = make({ tier: 'low' });

        expect(wall.mesh).toBeInstanceOf(THREE.InstancedMesh);
        expect(wall.mesh.instanceMatrix.count).toBe(pinWallBudgetFor('full').cap);
        expect(wall.mesh.count).toBe(wall.layout.count);
        expect(wall.mesh.frustumCulled).toBe(false);
        expect(wall.mesh.instanceColor).not.toBeNull();
        const material = wall.mesh.material as THREE.MeshStandardMaterial;
        expect(material.metalness).toBe(0.55);
        expect(material.roughness).toBe(0.35);
        expect(wall.root.children).toEqual(
            expect.arrayContaining([wall.mesh, wall.backing, wall.lights.key, wall.lights.rim, wall.lights.ambient]),
        );
        expect(wall.layout.count).toBeLessThanOrEqual(pinWallBudgetFor('low').cap);
        expect(wall.grid.count).toBe(wall.layout.count);
        expect(wall.layoutVersion).toBe(0);
    });

    it('lays four backing triangles at the pyramid', () => {
        const wall = make();
        const positions = wall.backing.geometry.getAttribute('position') as THREE.BufferAttribute;

        expect(positions.count).toBe(12);
        expect(wall.backing.geometry.getAttribute('normal').count).toBe(12);
        // The apex is the first vertex of every wedge and sits below the plates' rim by the depth.
        expect(positions.getZ(0)).toBeLessThan(-DEPTH_DEFAULT);
    });

    it('update writes only translations and colors, and the heights move toward the targets', () => {
        const wall = make();
        const before = matricesOf(wall).slice();
        const count = wall.layout.count;

        wall.update(labTestSignals({ bass: 1, sub: 1 }), 1 / 60, settings());

        const after = matricesOf(wall);
        for (let i = 0; i < count; i++) {
            for (const k of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 15])
                expect(after[i * 16 + k]).toBe(before[i * 16 + k]);
        }
        let moved = 0;
        for (let i = 0; i < count; i++) {
            if (wall.heights[i] > 0) moved++;
            // With no bass pulse the zones' heights fill their share of the reach.
            const extension = (1 - BASS_SHARE) * wall.heights[i] * REACH * wall.layout.seam[i];
            expect(after[i * 16 + 14]).toBeCloseTo(
                wall.layout.base[i * 3 + 2] + wall.layout.normal[i * 3 + 2] * extension,
                4,
            );
        }
        expect(moved).toBeGreaterThan(count / 2);
        expect(wall.mesh.instanceColor!.array.slice(0, 3).some((v) => v > 0)).toBe(true);
        expect(wall.mesh.instanceMatrix.version).toBeGreaterThan(0);
    });

    it('relief scales the reach', () => {
        const a = make();
        const b = make();
        a.update(labTestSignals({ bass: 1 }), 1 / 30, settings({ relief: 1 }));
        b.update(labTestSignals({ bass: 1 }), 1 / 30, settings({ relief: 0.5 }));
        const i = a.layout.count - 1;
        const rest = a.layout.base[i * 3 + 2];
        const full = matricesOf(a)[i * 16 + 14] - rest;
        const half = matricesOf(b)[i * 16 + 14] - rest;
        expect(Math.abs(half)).toBeCloseTo(Math.abs(full) / 2, 3);
    });

    it('a depth change keeps the count and flat positions and leaves the heights continuous', () => {
        const wall = make();
        const s = settings();
        for (let i = 0; i < 20; i++) wall.update(labTestSignals({ bass: 1 }), 1 / 60, s);
        const count = wall.layout.count;
        const flatX = wall.layout.flatX.slice(0, count);
        const heights = wall.heights.slice(0, count);
        const baseZ = wall.layout.base.slice(0, count * 3);
        const positions = wall.backing.geometry.getAttribute('position').array.slice();

        // The default is the deepest, so go halfway up.
        wall.update(labTestSignals({ bass: 1 }), 0, settings({ depth: DEPTH_MAX / 2 }));

        expect(wall.layout.count).toBe(count);
        expect(wall.layout.depth).toBe(DEPTH_MAX / 2);
        expect(wall.layout.flatX.slice(0, count)).toEqual(flatX);
        expect(wall.layout.base.slice(0, count * 3)).not.toEqual(baseZ);
        // dt 0 steps no springs, so the heights did not jump.
        expect(wall.heights.slice(0, count)).toEqual(heights);
        expect(wall.backing.geometry.getAttribute('position').array).not.toEqual(positions);
    });

    it('does not rewrite the depth while it is unchanged', () => {
        const wall = make();
        const positions = wall.backing.geometry.getAttribute('position') as THREE.BufferAttribute;
        const version = positions.version;

        wall.update(labTestSignals({}), 1 / 60, settings());
        wall.update(labTestSignals({}), 1 / 60, settings());
        expect(positions.version).toBe(version);

        wall.update(labTestSignals({}), 1 / 60, settings({ depth: 7 }));
        expect(positions.version).toBeGreaterThan(version);
    });

    it('relayout remaps the springs, bumps the version and keeps the instanced mesh', () => {
        const wall = make({ aspect: 16 / 9 });
        const mesh = wall.mesh;
        const s = settings();
        for (let i = 0; i < 30; i++) wall.update(labTestSignals({ bass: 1 }), 1 / 60, s);
        const centerBefore = wall.heights.slice(0, wall.layout.count).reduce((a, b) => a + b, 0) / wall.layout.count;
        const oldGrid = wall.grid;

        wall.relayout(21 / 9, 'full');

        expect(wall.mesh).toBe(mesh);
        expect(wall.grid).toBe(oldGrid);
        expect(wall.layoutVersion).toBe(1);
        expect(wall.mesh.count).toBe(wall.layout.count);
        expect(wall.grid.count).toBe(wall.layout.count);
        expect(wall.layout.depth).toBe(DEPTH_DEFAULT);
        const centerAfter = wall.heights.slice(0, wall.layout.count).reduce((a, b) => a + b, 0) / wall.layout.count;
        expect(centerAfter).toBeGreaterThan(centerBefore / 2);
        // The new pins are lifted onto their wedges already, before the next update.
        expect(matricesOf(wall)[wall.layout.count * 16 - 4]).not.toBe(0);
    });

    it('a tier change swaps the pin geometry only when the radial segments change', () => {
        const wall = make();
        const geometry = wall.mesh.geometry;
        const dispose = vi.spyOn(geometry, 'dispose');

        wall.relayout(16 / 9, 'full');
        expect(wall.mesh.geometry).toBe(geometry);
        expect(dispose).not.toHaveBeenCalled();

        wall.relayout(16 / 9, 'low');
        expect(wall.mesh.geometry).not.toBe(geometry);
        expect(dispose).toHaveBeenCalledTimes(1);
        expect(wall.layout.count).toBeLessThanOrEqual(pinWallBudgetFor('low').cap);
        expect(wall.layoutVersion).toBe(2);
    });

    it('flashes the tips, not the key light, and damps the flash and the ripples under reduced motion', () => {
        const signals = labTestSignals({ flash: 1, beatPhase: 0.5 });
        const normal = make();
        const calm = make({ reducedMotion: true });
        // A band that jumps starts a ripple; reduced motion carries less of it away from its zone.
        const quiet = [0, 0, 0, 0, 0, 0];
        const loud = [0, 0, 0, 0, 0, 1];
        for (let i = 0; i < 45; i++) {
            normal.update(signals, 1 / 60, settings(), undefined, i < 20 ? quiet : loud);
            calm.update(signals, 1 / 60, settings(), undefined, i < 20 ? quiet : loud);
        }

        const flash = TIP_FLASH_GAIN + TIP_BEAT_GAIN * 0.125;
        expect(normal.frame.tipFlash).toBeCloseTo(flash, 6);
        expect(calm.frame.tipFlash).toBeCloseTo(flash * REDUCED_MOTION_DAMPING, 6);
        expect(normal.lights.key.intensity).toBe(KEY_BASE);
        expect(calm.lights.key.intensity).toBe(KEY_BASE);
        // Partway down the funnel, where the highs' ripple has arrived by now.
        const middle = Math.round(((normal.zones.profile.length - 1) * 3) / 5);
        expect(normal.zones.profile[middle]).toBeGreaterThan(calm.zones.profile[middle]);
    });

    it('drives the center with the bass, the middle of each wedge with the mids and the rim with the highs', () => {
        // The mean target-chasing height of the pins in each square-radius band, after a second of one band only.
        const zoneHeights = (bands: number[]) => {
            const wall = make();
            const signals = labTestSignals({});
            // Start quiet, then hold the band, so it rises over its slow average.
            for (let i = 0; i < 60; i++) wall.update(signals, 1 / 60, settings(), undefined, [0, 0, 0, 0, 0, 0]);
            for (let i = 0; i < 12; i++) wall.update(signals, 1 / 60, settings(), undefined, bands);
            const sums = [0, 0, 0];
            const counts = [0, 0, 0];
            for (let i = 0; i < wall.layout.count; i++) {
                const u = wall.grid.u[i];
                const zone = u < 0.2 ? 0 : u > 0.4 && u < 0.6 ? 1 : u > 0.85 ? 2 : -1;
                if (zone < 0) continue;
                sums[zone] += wall.heights[i];
                counts[zone]++;
            }
            return sums.map((sum, z) => sum / counts[z]);
        };
        const bass = zoneHeights([0, 1, 1, 0, 0, 0]);
        const mids = zoneHeights([0, 0, 0, 1, 1, 0]);
        const highs = zoneHeights([0, 0, 0, 0, 0, 1]);
        expect(bass[0]).toBeGreaterThan(bass[1]);
        expect(bass[0]).toBeGreaterThan(bass[2]);
        expect(mids[1]).toBeGreaterThan(mids[0]);
        expect(mids[1]).toBeGreaterThan(mids[2]);
        expect(highs[2]).toBeGreaterThan(highs[0]);
        expect(highs[2]).toBeGreaterThan(highs[1]);
    });

    it('calls the fx before the spring step, with the targets the field wrote', () => {
        const wall = make();
        let heightsAtCall: number | undefined;
        const fx = {
            addTargets: vi.fn((targets: Float32Array, grid: unknown, count: number) => {
                heightsAtCall = wall.heights[0];
                // A target the springs must now chase.
                for (let i = 0; i < count; i++) targets[i] = 1;
            }),
        };

        wall.update(labTestSignals({}), 1 / 60, settings(), fx);

        expect(fx.addTargets).toHaveBeenCalledWith(expect.any(Float32Array), wall.grid, wall.layout.count, 1 / 60);
        expect(heightsAtCall).toBe(0);
        expect(wall.heights[0]).toBeGreaterThan(0);
    });

    it('sets and restores a material override without disposing it', () => {
        const wall = make();
        const base = wall.mesh.material;
        const override = new THREE.MeshBasicMaterial();
        const dispose = vi.spyOn(override, 'dispose');

        wall.setMaterialOverride(override);
        expect(wall.mesh.material).toBe(override);
        wall.setMaterialOverride(null);
        expect(wall.mesh.material).toBe(base);

        wall.setMaterialOverride(override);
        wall.dispose();
        expect(dispose).not.toHaveBeenCalled();
        expect(wall.mesh.material).toBe(base);
    });

    it('dispose frees the geometries and materials', () => {
        const wall = make();
        const pins = vi.spyOn(wall.mesh.geometry, 'dispose');
        const plates = vi.spyOn(wall.backing.geometry, 'dispose');
        const pinMaterial = vi.spyOn(wall.mesh.material as THREE.Material, 'dispose');
        const plateMaterial = vi.spyOn(wall.backing.material as THREE.Material, 'dispose');

        wall.dispose();

        expect(pins).toHaveBeenCalledTimes(1);
        expect(plates).toHaveBeenCalledTimes(1);
        expect(pinMaterial).toHaveBeenCalledTimes(1);
        expect(plateMaterial).toHaveBeenCalledTimes(1);
        expect(wall.root.children).toHaveLength(0);
    });

    it('runs a bass pulse over every pin from the apex to the rim', () => {
        const wall = make();
        const quiet = labTestSignals({});
        for (let i = 0; i < 30; i++) wall.update(quiet, 1 / 60, settings());
        // How far the pins of an inner ring and of the rim stand out of their resting tips, on average. (Right at the
        // apex the seams leave the pins little reach at full Depth, so the inner ring starts a little out.)
        const reachOut = () => {
            const sums = [0, 0];
            const counts = [0, 0];
            const m = matricesOf(wall);
            for (let i = 0; i < wall.layout.count; i++) {
                const u = wall.grid.u[i];
                const band = u > 0.25 && u < 0.4 ? 0 : u > 0.85 ? 1 : -1;
                if (band < 0) continue;
                const o = i * 3;
                sums[band] += Math.hypot(
                    m[i * 16 + 12] - wall.layout.base[o],
                    m[i * 16 + 13] - wall.layout.base[o + 1],
                    m[i * 16 + 14] - wall.layout.base[o + 2],
                );
                counts[band]++;
            }
            return [sums[0] / counts[0], sums[1] / counts[1]];
        };
        const rest = reachOut();
        // One short pulse, then quiet: the crest reaches the inner ring first, then the rim.
        const peak = [0, 0];
        const when = [-1, -1];
        for (let frame = 0; frame < 50; frame++) {
            wall.update(quiet, 1 / 60, settings(), undefined, undefined, frame < 3 ? 1 : 0);
            const out = reachOut();
            for (const band of [0, 1]) {
                if (out[band] - rest[band] > peak[band]) {
                    peak[band] = out[band] - rest[band];
                    when[band] = frame;
                }
            }
        }
        expect(peak[0]).toBeGreaterThan(0.4);
        expect(peak[1]).toBeGreaterThan(0.8);
        expect(when[1]).toBeGreaterThan(when[0] + 10);
    });

    it('breaks the middle apart toward the viewer on a strong bass push, and leaves the rim', () => {
        const wall = make();
        const quiet = labTestSignals({});
        for (let i = 0; i < 30; i++) wall.update(quiet, 1 / 60, settings());
        const zOf = () => {
            const m = matricesOf(wall);
            const z = new Float32Array(wall.layout.count);
            for (let i = 0; i < wall.layout.count; i++) z[i] = m[i * 16 + 14];
            return z;
        };
        const rest = zOf();
        // A sharp rise of the pulse: the push passes the scatter's arm level.
        for (let i = 0; i < 6; i++) wall.update(quiet, 1 / 60, settings(), undefined, undefined, 1);
        expect(wall.scatter.level).toBeGreaterThan(0.4);
        const broken = zOf();
        let center = 0;
        let rim = 0;
        let centerCount = 0;
        let rimCount = 0;
        const lifts: number[] = [];
        for (let i = 0; i < wall.layout.count; i++) {
            const lift = broken[i] - rest[i];
            if (wall.grid.u[i] < 0.15) {
                center += lift;
                centerCount++;
                lifts.push(lift);
            } else if (wall.grid.u[i] > 0.9) {
                rim += lift;
                rimCount++;
            }
        }
        // The middle comes toward the viewer by several units, unevenly; the rim moves by the ripple alone.
        expect(center / centerCount).toBeGreaterThan(2);
        expect(Math.max(...lifts) - Math.min(...lifts)).toBeGreaterThan(1);
        expect(rim / rimCount).toBeLessThan(0.5);
        // And it falls back.
        for (let i = 0; i < 90; i++) wall.update(quiet, 1 / 60, settings(), undefined, undefined, 1);
        expect(wall.scatter.level).toBeLessThan(0.05);
    });
});
