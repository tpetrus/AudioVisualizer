import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { labTestSignals } from '~/test/labThree';
import { calmTick, fixtureTrack, loudTick, mean, meanBetween, play, risesOver, TICK } from '~/test/pinWallSet';
import { pinWallBudgetFor } from './pinWallBudget';
import { DEPTH_DEFAULT, DEPTH_MAX, REACH, STIFFNESS_DEFAULT, STIFFNESS_MIN } from './pinWallConfig';
import { createPinWallDriveFrame } from './pinWallDrive';
import { PinWall } from './pinWallScene';
import { createPinWallHitInput } from './pinWallHits';
import { KEY_CALM, KEY_PEAK } from './pinWallSignals';
import type { PinWallDriveFrame, PinWallSettings } from './pinWallTypes';

const settings = (overrides: Partial<PinWallSettings> = {}): PinWallSettings => ({
    depth: DEPTH_DEFAULT,
    relief: 1,
    stiffness: STIFFNESS_DEFAULT,
    ...overrides,
});

// The drive with no music, and at full intensity in a steady peak.
const rest = createPinWallDriveFrame();
const driven = (overrides: Partial<PinWallDriveFrame> = {}): PinWallDriveFrame => ({
    ...createPinWallDriveFrame(),
    intensity: 1,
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

// The hit input `frame` frames after a kick: the low end it leaves behind.
const low = (frame: number) => ({ ...createPinWallHitInput(), presence: 1, gateInput: 0.3 * Math.exp(-frame / 6) });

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

        wall.update(labTestSignals({ bass: 1, sub: 1 }), 1 / 60, settings(), rest);

        const after = matricesOf(wall);
        for (let i = 0; i < count; i++) {
            for (const k of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 15])
                expect(after[i * 16 + k]).toBe(before[i * 16 + k]);
        }
        let moved = 0;
        for (let i = 0; i < count; i++) {
            if (wall.heights[i] > 0) moved++;
            const extension = wall.shown[i] * REACH * wall.layout.seam[i];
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
        a.update(labTestSignals({ bass: 1 }), 1 / 30, settings({ relief: 1 }), rest);
        b.update(labTestSignals({ bass: 1 }), 1 / 30, settings({ relief: 0.5 }), rest);
        const i = a.layout.count - 1;
        const still = a.layout.base[i * 3 + 2];
        const full = matricesOf(a)[i * 16 + 14] - still;
        const half = matricesOf(b)[i * 16 + 14] - still;
        expect(Math.abs(half)).toBeCloseTo(Math.abs(full) / 2, 3);
    });

    it('a depth change keeps the count and flat positions and leaves the heights continuous', () => {
        const wall = make();
        const s = settings();
        for (let i = 0; i < 20; i++) wall.update(labTestSignals({ bass: 1 }), 1 / 60, s, rest);
        const count = wall.layout.count;
        const flatX = wall.layout.flatX.slice(0, count);
        const heights = wall.heights.slice(0, count);
        const baseZ = wall.layout.base.slice(0, count * 3);
        const positions = wall.backing.geometry.getAttribute('position').array.slice();

        // The default is the deepest, so go halfway up.
        wall.update(labTestSignals({ bass: 1 }), 0, settings({ depth: DEPTH_MAX / 2 }), rest);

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

        wall.update(labTestSignals({}), 1 / 60, settings(), rest);
        wall.update(labTestSignals({}), 1 / 60, settings(), rest);
        expect(positions.version).toBe(version);

        wall.update(labTestSignals({}), 1 / 60, settings({ depth: 7 }), rest);
        expect(positions.version).toBeGreaterThan(version);
    });

    it('relayout remaps the springs, bumps the version and keeps the instanced mesh', () => {
        const wall = make({ aspect: 16 / 9 });
        const mesh = wall.mesh;
        const s = settings();
        for (let i = 0; i < 30; i++) wall.update(labTestSignals({ bass: 1 }), 1 / 60, s, rest);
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

    it('keeps the key light steady through a flash and damps the ripples under reduced motion', () => {
        const signals = labTestSignals({ flash: 1, beatPhase: 0.5 });
        const normal = make();
        const calm = make({ reducedMotion: true });
        // A band that jumps starts a ripple; reduced motion carries less of it away from its zone.
        const quiet = [0, 0, 0, 0, 0, 0];
        const loud = [0, 0, 0, 0, 0, 1];
        for (let i = 0; i < 45; i++) {
            normal.update(signals, 1 / 60, settings(), rest, undefined, i < 20 ? quiet : loud);
            calm.update(signals, 1 / 60, settings(), rest, undefined, i < 20 ? quiet : loud);
        }

        expect(normal.lights.key.intensity).toBe(KEY_CALM);
        expect(calm.lights.key.intensity).toBe(KEY_CALM);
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
            for (let i = 0; i < 60; i++) wall.update(signals, 1 / 60, settings(), rest, undefined, [0, 0, 0, 0, 0, 0]);
            for (let i = 0; i < 12; i++) wall.update(signals, 1 / 60, settings(), rest, undefined, bands);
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

        wall.update(labTestSignals({}), 1 / 60, settings(), rest, fx);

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

    it('throws the whole wall out on a bass hit, nearly all at once, and drops it again', () => {
        const wall = make();
        const full = driven();
        const quiet = labTestSignals({});
        for (let i = 0; i < 30; i++) wall.update(quiet, 1 / 60, settings(), full);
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
        const still = reachOut();
        // One kick, then quiet.
        const peak = [0, 0];
        const when = [-1, -1];
        for (let frame = 0; frame < 50; frame++) {
            wall.update(quiet, 1 / 60, settings(), full, undefined, undefined, low(frame));
            const out = reachOut();
            for (const band of [0, 1]) {
                if (out[band] - still[band] > peak[band]) {
                    peak[band] = out[band] - still[band];
                    when[band] = frame;
                }
            }
        }
        // Several pin spacings of travel, the rim within a tenth of a second of the center.
        expect(peak[0]).toBeGreaterThan(1.2);
        expect(peak[1]).toBeGreaterThan(3);
        expect(when[1]).toBeGreaterThanOrEqual(when[0]);
        expect(when[1]).toBeLessThanOrEqual(when[0] + 6);
        for (const band of [0, 1]) expect(reachOut()[band]).toBeLessThan(still[band] + 0.15 * peak[band]);
    });

    describe('the drive', () => {
        // A wall held by one drive frame until everything has settled, over the same bands.
        const settled = (drive: PinWallDriveFrame, stiffness = STIFFNESS_DEFAULT) => {
            const wall = make({ tier: 'low' });
            const bands = [0.8, 0.8, 0.8, 0.7, 0.7, 0.6];
            for (let i = 0; i < 240; i++) {
                wall.update(labTestSignals({}), 1 / 60, settings({ stiffness }), drive, undefined, bands);
            }
            return wall;
        };
        const meanShown = (wall: PinWall) => mean(wall.shown, 0, wall.layout.count);

        it('gives a calm part a small share of the travel and a peak all of it', () => {
            const calm = meanShown(settled(rest));
            const peak = meanShown(settled(driven()));
            expect(calm).toBeGreaterThan(0);
            // Without a bass hit; the bass's own share is on top.
            expect(peak / calm).toBeGreaterThan(1.5);
        });

        it('throws a shape out with the bass: it sinks between hits and stands in full without any', () => {
            const shape = driven({ shapeWeight: 1, shapeIndex: 3 });
            const spread = (wall: PinWall) => {
                const shown = wall.shown.slice(0, wall.layout.count);
                return Math.max(...shown) - Math.min(...shown);
            };
            const wall = settled(shape);
            const held = spread(wall);
            const beat: number[] = [];
            for (let i = 0; i < 150; i++) {
                wall.update(labTestSignals({}), 1 / 60, settings(), shape, undefined, [], low(i % 30));
                if (i >= 120) beat.push(spread(wall));
            }
            expect(Math.max(...beat)).toBeGreaterThan(Math.min(...beat) * 1.5);
            expect(held).toBeGreaterThan(Math.min(...beat) * 1.5);
        });

        it('shortens the bass travel under reduced motion', () => {
            const thrown = [false, true].map((reducedMotion) => {
                const wall = make({ tier: 'low', reducedMotion });
                let most = 0;
                wall.update(labTestSignals({}), 1 / 60, settings(), driven());
                for (let i = 0; i < 20; i++) {
                    wall.update(labTestSignals({}), 1 / 60, settings(), driven(), undefined, [], low(i));
                    most = Math.max(most, meanShown(wall));
                }
                return most;
            });
            expect(thrown[0]).toBeGreaterThan(0.45);
            expect(thrown[1]).toBeLessThan(thrown[0] * 0.5);
        });

        it('lights the core and turns the fill light from neutral steel to red with the intensity', () => {
            const calm = settled(rest);
            const peak = settled(driven());
            expect(calm.core.glow).toBe(0);
            expect(peak.core.glow).toBeGreaterThan(0.5);
            const { r, g, b } = calm.lights.rim.color;
            expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0.15);
            expect(peak.lights.rim.color.r).toBeGreaterThan(peak.lights.rim.color.b * 5);
        });

        it('presses a shape out in full at any Stiffness, and quiets the music under it', () => {
            const shape = driven({ shapeWeight: 1, shapeIndex: 3 });
            const spread = [STIFFNESS_MIN, STIFFNESS_DEFAULT].map((stiffness) => {
                const wall = settled(shape, stiffness);
                const shown = wall.shown.slice(0, wall.layout.count);
                return Math.max(...shown) - Math.min(...shown);
            });
            expect(spread[0]).toBeGreaterThan(0.6);
            expect(spread[0]).toBeCloseTo(spread[1], 1);
            // Never past the end of the reach, whatever is stacked on it.
            const all = settled(driven({ shapeWeight: 1, momentAge: 0.6, momentStrength: 1 }));
            expect(Math.max(...all.shown)).toBeLessThan(1);
            expect(Math.min(...all.shown)).toBeGreaterThanOrEqual(0);
        });

        it('adds a shape without a height jump while its weight ramps (AC6)', () => {
            const wall = settled(driven());
            let last = wall.shown.slice();
            let largest = 0;
            for (let i = 1; i <= 72; i++) {
                const drive = driven({ shapeWeight: i / 72, pace: i * 0.004 });
                wall.update(labTestSignals({}), 1 / 60, settings(), drive, undefined, [0.8, 0.8, 0.8, 0.7, 0.7, 0.6]);
                for (let p = 0; p < wall.layout.count; p++) {
                    largest = Math.max(largest, Math.abs(wall.shown[p] - last[p]));
                }
                last = wall.shown.slice();
            }
            // A spring at the default stiffness covers more than this of a full step in one frame.
            expect(largest).toBeLessThan(0.08);
        });

        it('sends the shockwave from the apex to the rim', () => {
            const ringAt = (age: number) => {
                const quiet = make({ tier: 'low' });
                quiet.update(labTestSignals({}), 1 / 60, settings(), driven({ momentAge: age, momentStrength: 1 }));
                let best = 0;
                for (let i = 0; i < quiet.layout.count; i++) if (quiet.shown[i] > quiet.shown[best]) best = i;
                return quiet.grid.u[best];
            };
            expect(ringAt(0.35)).toBeLessThan(0.35);
            expect(ringAt(0.9)).toBeGreaterThan(0.8);
        });

        it('carries the heat and the shown heights over a relayout', () => {
            const wall = settled(driven());
            const before = [meanShown(wall), mean(wall.heat, 0, wall.layout.count)];
            wall.relayout(21 / 9, 'full');
            // The wider wall has more of some rings than the old one, so the means move a little.
            expect(meanShown(wall) / before[0]).toBeGreaterThan(0.6);
            expect(mean(wall.heat, 0, wall.layout.count) / before[1]).toBeGreaterThan(0.6);
        });

        it('sweeps and brightens the key light slowly, always raking and at one distance (AC3)', () => {
            const wall = make({ tier: 'low' });
            const direction = wall.lights.key.position.clone().normalize();
            let turned = 0;
            for (let i = 0; i < 1200; i++) {
                // Faster than the pace ever runs, with the intensity on its way up.
                const drive = driven({ pace: i * 0.005, intensity: Math.min(1, i / 72) });
                const before = wall.lights.key.intensity;
                wall.update(labTestSignals({ flash: 1 }), 1 / 60, settings(), drive);
                const { position, intensity } = wall.lights.key;
                expect(Math.abs(intensity - before)).toBeLessThan((KEY_PEAK - KEY_CALM) / 60);
                expect(position.length()).toBeCloseTo(60, 6);
                const now = position.clone().normalize();
                expect(now.angleTo(direction)).toBeLessThan(0.02);
                expect(Math.asin(now.z)).toBeLessThan(Math.PI / 5);
                expect(Math.asin(now.z)).toBeGreaterThan(0.2);
                turned += now.angleTo(direction);
                direction.copy(now);
            }
            expect(turned).toBeGreaterThan(3);
            expect(wall.lights.key.intensity).toBeCloseTo(KEY_PEAK, 6);
        });
    });

    describe('a whole set', () => {
        it('stands at least twice as far out in the peak as in the calm part of the reference tracks (AC1)', () => {
            for (const [name, calm, peak] of [
                ['fredagain1', [46, 52], [61, 68]],
                ['fredagain2', [57, 64], [45, 52]],
            ] as const) {
                const track = fixtureTrack(name);
                const wallFrom = Math.min(calm[0], peak[0]) - 5;
                const { shown } = play(Math.max(calm[1], peak[1]), track.at, { wall: true, wallFrom });
                expect(
                    meanBetween(shown, peak[0], peak[1]) / meanBetween(shown, calm[0], calm[1]),
                    name,
                ).toBeGreaterThanOrEqual(2);
            }
        });

        it.each([STIFFNESS_MIN, STIFFNESS_DEFAULT])(
            'still shows every hit in a steady loud section at Stiffness %s (AC2)',
            (stiffness) => {
                const { shown } = play(30, (t) => (t < 10 ? calmTick(t) : loudTick(t)), {
                    wall: true,
                    wallFrom: 15,
                    stiffness,
                });
                const loud = shown.slice(Math.round(20 / TICK));
                const beat = Math.round(60 / 128 / TICK);
                for (let k = 0; k + beat <= loud.length; k += beat) {
                    const one = loud.slice(k, k + beat);
                    expect(Math.max(...one) - Math.min(...one)).toBeGreaterThan(0.03);
                    expect(Math.max(...one)).toBeLessThan(0.95);
                }
            },
        );

        it('spreads from steel to hot color as the intensity rises (AC3)', () => {
            // How much redder than blue the raised half of the pins is, and the mean heat.
            const warmth = (wall: PinWall) => {
                const colors = wall.mesh.instanceColor!.array;
                let sum = 0;
                let count = 0;
                for (let i = 0; i < wall.layout.count; i++) {
                    if (wall.shown[i] < 0.35) continue;
                    sum += (colors[i * 3] - colors[i * 3 + 2]) / Math.max(colors[i * 3], colors[i * 3 + 2]);
                    count++;
                }
                return count > 0 ? sum / count : 0;
            };
            const calm = play(20, calmTick, { wall: true, wallFrom: 12 });
            const loud = play(30, (t) => (t < 10 ? calmTick(t) : loudTick(t)), { wall: true, wallFrom: 20 });
            expect(calm.heat.at(-1)).toBeLessThan(0.05);
            expect(loud.heat.at(-1)).toBeGreaterThan(0.2);
            expect(warmth(loud.wall!)).toBeGreaterThan(0.4);
        });

        it('lands its movement and its light together on the kick, with nothing on the offbeat', () => {
            const shown: number[] = [];
            const luma: number[] = [];
            const beat = 30;
            play(30, (t) => ({ ...loudTick(t, 120), onsets: [(t * 2) % 1 < 0.08 ? 1 : 0, 0, 0] }), {
                wall: true,
                wallFrom: 20,
                bpm: 120,
                onTick: (k, _frame, wall) => {
                    if (k < 25 / TICK) return;
                    const at = k % beat;
                    const colors = wall!.mesh.instanceColor!.array.subarray(0, wall!.layout.count * 3);
                    shown[at] = (shown[at] ?? 0) + mean(wall!.shown, 0, wall!.layout.count);
                    luma[at] = (luma[at] ?? 0) + mean(colors);
                },
            });
            // Averaged over the beat: one rise each, at its top within 0.12 s of the kick and downhill from there on.
            for (const series of [shown, luma]) {
                const top = series.indexOf(Math.max(...series));
                expect(top * TICK).toBeLessThanOrEqual(0.12);
                const swing = series[top] - Math.min(...series);
                for (let k = top + 2; k < beat; k++) {
                    expect(series[k] - series[k - 1]).toBeLessThan(0.03 * swing);
                }
                expect(series[beat / 2]).toBeLessThan(series[top] - 0.4 * swing);
            }
        });

        it.each([128, 180, 200])(
            'swings the mean brightness of the pins and the core at most 3 times a second at %s BPM (AC11)',
            (bpm) => {
                const luma: number[] = [];
                play(35, (t) => (t < 10 ? calmTick(t) : loudTick(t, bpm)), {
                    wall: true,
                    wallFrom: 20,
                    bpm,
                    onTick: (k, _frame, wall) => {
                        if (k < 25 / TICK) return;
                        const colors = wall!.mesh.instanceColor!.array;
                        const count = wall!.layout.count;
                        let sum = 0;
                        for (let i = 0; i < count; i++) {
                            sum += 0.2126 * colors[i * 3] + 0.7152 * colors[i * 3 + 1] + 0.0722 * colors[i * 3 + 2];
                        }
                        // The plates' glow shows between the pins: about a third of the view at a third of its strength.
                        luma.push(sum / count + 0.1 * wall!.core.glow);
                    },
                });
                expect(luma).toHaveLength(600);
                const rises = risesOver(luma, 0.1);
                for (const from of rises) {
                    expect(rises.filter((k) => k >= from && k < from + 1 / TICK).length).toBeLessThanOrEqual(3);
                }
            },
        );
    });
});
