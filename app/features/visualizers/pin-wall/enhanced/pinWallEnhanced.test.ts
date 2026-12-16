import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHubSignals } from '~/features/visualizers/hub-signals/hubSignals';
import { DEPTH_MAX } from '../pinWallConfig';
import { createPinGrid } from '../pinWallField';
import type { PinWallEnhancedContext, PinWallEnhancedSettings, PinWallLike } from '../pinWallTypes';
import { createPinWallEnhanced } from './pinWallEnhanced';
import { pinWallEnhancedConfig } from './pinWallEnhancedConfig';

// The passes and the PMREM pipeline run shaders, so they are replaced by recorders. vi.mock is hoisted, hence the
// hoisted record the factories write to.
const rec = vi.hoisted(() => {
    class Pass {
        enabled = true;
        dispose = vi.fn();
    }
    return {
        Pass,
        failOnAddPass: false,
        failOnPmrem: false,
        composers: [] as unknown[],
        blooms: [] as unknown[],
        pmremTextures: [] as { dispose: ReturnType<typeof vi.fn> }[],
    };
});

vi.mock('three/addons/postprocessing/EffectComposer.js', () => ({
    EffectComposer: class {
        passes: unknown[] = [];
        render = vi.fn();
        dispose = vi.fn();
        setPixelRatio = vi.fn();
        setSize = vi.fn();
        addPass = vi.fn((pass: unknown) => {
            if (rec.failOnAddPass) throw new Error('addPass failed');
            this.passes.push(pass);
        });
        constructor() {
            rec.composers.push(this);
        }
    },
}));
vi.mock('three/addons/postprocessing/RenderPass.js', () => ({ RenderPass: class extends rec.Pass {} }));
vi.mock('three/addons/postprocessing/OutputPass.js', () => ({ OutputPass: class extends rec.Pass {} }));
vi.mock('three/addons/postprocessing/UnrealBloomPass.js', () => ({
    UnrealBloomPass: class extends rec.Pass {
        strength: number;
        constructor(
            public resolution: { x: number; y: number },
            strength: number,
        ) {
            super();
            this.strength = strength;
            rec.blooms.push(this);
        }
    },
}));
vi.mock('three/addons/environments/RoomEnvironment.js', () => ({
    RoomEnvironment: class {
        dispose = vi.fn();
    },
}));
vi.mock('three', async (importOriginal) => {
    const actual = await importOriginal<typeof import('three')>();
    return {
        ...actual,
        PMREMGenerator: class {
            dispose = vi.fn();
            fromScene() {
                if (rec.failOnPmrem) throw new Error('pmrem failed');
                const texture = { dispose: vi.fn() };
                rec.pmremTextures.push(texture);
                return { texture };
            }
        },
    };
});

type Composer = {
    render: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
    setSize: ReturnType<typeof vi.fn>;
    setPixelRatio: ReturnType<typeof vi.fn>;
};
type Bloom = InstanceType<typeof rec.Pass> & { strength: number; resolution: { x: number; y: number } };
const composers = () => rec.composers as Composer[];
const blooms = () => rec.blooms as Bloom[];

const COUNT = 6;
const CAPACITY = 8;

function setup(options: { tier?: 'full' | 'low'; reducedMotion?: boolean } = {}) {
    const renderer = {
        shadowMap: { enabled: false, type: THREE.BasicShadowMap as THREE.ShadowMapType },
        render: vi.fn(),
    } as unknown as THREE.WebGLRenderer;
    const scene = new THREE.Scene();
    const sceneEnvironment = new THREE.Texture();
    scene.environment = sceneEnvironment;
    scene.environmentIntensity = 0.25;
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 120);
    const lights = {
        key: new THREE.DirectionalLight(0xffffff, 3),
        rim: new THREE.DirectionalLight(0xffffff, 1),
        ambient: new THREE.AmbientLight(0xffffff, 1),
    };
    scene.add(lights.key, lights.rim, lights.ambient);
    const baseMaterial = new THREE.MeshStandardMaterial();
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), baseMaterial, CAPACITY);
    const backing = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    scene.add(mesh, backing);
    const layout = {
        capacity: CAPACITY,
        count: COUNT,
        extent: { halfWidth: 16, halfHeight: 9 },
        depth: 4,
    };
    const heights = new Float32Array(CAPACITY);
    const wall = {
        mesh,
        backing,
        layout,
        grid: createPinGrid(3, 2),
        heights,
        layoutVersion: 1,
        setMaterialOverride: vi.fn(),
    };
    const context: PinWallEnhancedContext = {
        renderer,
        scene,
        camera,
        wall: wall as unknown as PinWallLike,
        lights,
        tier: options.tier ?? 'full',
        width: 800,
        height: 450,
        pixelRatio: 2,
        reducedMotion: options.reducedMotion ?? false,
    };
    const look = createPinWallEnhanced(context);
    return {
        look,
        renderer,
        scene,
        camera,
        lights,
        mesh,
        backing,
        wall,
        layout,
        heights,
        sceneEnvironment,
        baseMaterial,
    };
}

const settings = (overrides: Partial<PinWallEnhancedSettings> = {}): PinWallEnhancedSettings => ({
    glow: 1,
    ripples: 1,
    ...overrides,
});

function kick(look: ReturnType<typeof setup>['look'], strength = 1, cfg = settings()) {
    const signals = createHubSignals();
    look.update(0.016, signals, cfg);
    signals.kickAge = 0;
    signals.kickStrength = strength;
    look.update(0.016, signals, cfg);
    return signals;
}

function glowValues(mesh: THREE.InstancedMesh): Float32Array {
    return mesh.geometry.getAttribute('instanceGlow').array as Float32Array;
}

beforeEach(() => {
    rec.composers.length = 0;
    rec.blooms.length = 0;
    rec.pmremTextures.length = 0;
    rec.failOnAddPass = false;
    rec.failOnPmrem = false;
});

describe('createPinWallEnhanced', () => {
    describe('creation', () => {
        it('adds the glow attribute, installs the override and builds the composer and the seam light', () => {
            const { mesh, wall, scene } = setup();
            const attribute = mesh.geometry.getAttribute('instanceGlow');
            expect(attribute.count).toBe(CAPACITY);
            const override = wall.setMaterialOverride.mock.calls[0][0] as THREE.MeshStandardMaterial;
            expect(override).toBeInstanceOf(THREE.MeshStandardMaterial);
            expect(override.metalness).toBe(pinWallEnhancedConfig.material.metalness);
            expect(composers()).toHaveLength(1);
            expect(composers()[0].setPixelRatio).toHaveBeenCalledWith(2);
            expect(composers()[0].setSize).toHaveBeenCalledWith(800, 450);
            expect(blooms()[0].resolution).toMatchObject({ x: 1600, y: 900 });
            expect(scene.children.some((child) => child.type === 'Mesh' && child !== mesh)).toBe(true);
            // The room lights only the pins; the backing plates keep the scene's own environment.
            expect(override.envMap).toBe(rec.pmremTextures[0]);
            expect(override.envMapIntensity).toBe(pinWallEnhancedConfig.environment.intensity);
            expect(scene.environmentIntensity).toBe(0.25);
        });

        it('patches the material shader to add the glow to the emissive term', () => {
            const { wall } = setup();
            const override = wall.setMaterialOverride.mock.calls[0][0] as THREE.MeshStandardMaterial;
            const shader = {
                uniforms: {} as Record<string, { value: unknown }>,
                vertexShader: '#include <common>\n#include <begin_vertex>',
                fragmentShader: '#include <common>\n#include <emissivemap_fragment>',
            };
            override.onBeforeCompile(shader as never, null as never);
            expect(shader.vertexShader).toContain('attribute float instanceGlow;');
            expect(shader.vertexShader).toContain('vGlow = instanceGlow;');
            expect(shader.fragmentShader).toContain('totalEmissiveRadiance += uGlowColor * vGlow;');
            expect(shader.uniforms.uGlowColor).toBeDefined();
            expect(override.customProgramCacheKey()).toBe('pin-wall-enhanced');
        });

        it('hands everything back and rethrows when the composer cannot be built', () => {
            rec.failOnAddPass = true;
            const renderer = { shadowMap: { enabled: false, type: THREE.BasicShadowMap }, render: vi.fn() };
            const scene = new THREE.Scene();
            const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
            const backing = new THREE.Mesh(new THREE.PlaneGeometry(), [new THREE.MeshBasicMaterial()]);
            const setMaterialOverride = vi.fn();
            const wall = {
                mesh,
                backing,
                layout: { capacity: 2, count: 2, extent: { halfWidth: 4, halfHeight: 3 }, depth: 1 },
                grid: createPinGrid(2, 2),
                heights: new Float32Array(2),
                layoutVersion: 0,
                setMaterialOverride,
            };
            const lights = {
                key: new THREE.DirectionalLight(),
                rim: new THREE.DirectionalLight(),
                ambient: new THREE.AmbientLight(),
            };
            expect(() =>
                createPinWallEnhanced({
                    renderer: renderer as never,
                    scene,
                    camera: new THREE.PerspectiveCamera(),
                    wall: wall as never,
                    lights,
                    tier: 'full',
                    width: 10,
                    height: 10,
                    pixelRatio: 1,
                    reducedMotion: false,
                }),
            ).toThrow('addPass failed');
            expect(setMaterialOverride).toHaveBeenLastCalledWith(null);
            expect(mesh.geometry.getAttribute('instanceGlow')).toBeUndefined();
            expect(scene.children).toHaveLength(0);
            expect(renderer.shadowMap.enabled).toBe(false);
            expect(lights.key.castShadow).toBe(false);
        });
    });

    it('rethrows when the environment cannot be built, before anything else exists', () => {
        rec.failOnPmrem = true;
        expect(() => setup()).toThrow('pmrem failed');
    });

    describe('ripples', () => {
        it('adds the summed rings to the targets and clamps to 1', () => {
            const { look, wall } = setup();
            kick(look, 1);
            const grid = wall.grid;
            const targets = new Float32Array(COUNT).fill(0.2);
            look.addTargets(targets, grid, COUNT, 0.016);
            expect(targets.some((v) => v > 0.2)).toBe(true);
            const high = new Float32Array(COUNT).fill(0.99);
            look.addTargets(high, grid, COUNT, 0.016);
            expect(Math.max(...high)).toBeLessThanOrEqual(1);
        });

        it('adds nothing before any kick, with ripples at 0, or after dispose', () => {
            const { look, wall } = setup();
            const targets = new Float32Array(COUNT).fill(0.2);
            look.update(0.016, createHubSignals(), settings());
            look.addTargets(targets, wall.grid, COUNT, 0.016);
            expect(Array.from(targets)).toEqual(new Array(COUNT).fill(Math.fround(0.2)));
            kick(look, 1, settings({ ripples: 0 }));
            look.addTargets(targets, wall.grid, COUNT, 0.016);
            expect(Math.max(...targets)).toBeCloseTo(0.2);
            kick(look, 1, settings({ ripples: 1 }));
            look.dispose();
            look.addTargets(targets, wall.grid, COUNT, 0.016);
            expect(Math.max(...targets)).toBeCloseTo(0.2);
        });

        it('lifts less under reduced motion', () => {
            const normal = setup();
            const reduced = setup({ reducedMotion: true });
            kick(normal.look);
            kick(reduced.look);
            const a = new Float32Array(COUNT);
            const b = new Float32Array(COUNT);
            normal.look.addTargets(a, normal.wall.grid, COUNT, 0);
            reduced.look.addTargets(b, reduced.wall.grid, COUNT, 0);
            const total = (values: Float32Array) => values.reduce((sum, v) => sum + v, 0);
            expect(total(a)).toBeGreaterThan(0);
            expect(total(b)).toBeCloseTo(total(a) * pinWallEnhancedConfig.reducedMotionFactor);
        });
    });

    describe('tip glow', () => {
        it('grows with pin height and with the Glow setting', () => {
            const { look, heights, mesh } = setup();
            heights.set([0, 0.25, 0.5, 1]);
            const signals = createHubSignals();
            look.update(0.016, signals, settings({ glow: 1 }));
            const full = Float32Array.from(glowValues(mesh));
            expect(full[0]).toBe(0);
            expect(full[1]).toBeGreaterThan(0);
            expect(full[2]).toBeGreaterThan(full[1]);
            expect(full[3]).toBeGreaterThan(full[2]);
            look.update(0.016, signals, settings({ glow: 0.5 }));
            expect(glowValues(mesh)[3]).toBeCloseTo(full[3] * 0.5);
            look.update(0.016, signals, settings({ glow: 0 }));
            expect(glowValues(mesh)[3]).toBe(0);
            expect(blooms()[0].strength).toBe(0);
        });

        it('sets the bloom strength from Glow and pulses with the flash, less under reduced motion', () => {
            const normal = setup();
            const reduced = setup({ reducedMotion: true });
            for (const s of [normal, reduced]) s.heights.fill(1);
            const signals = createHubSignals();
            signals.flash = 1;
            normal.look.update(0.016, signals, settings());
            reduced.look.update(0.016, signals, settings());
            expect(blooms()[0].strength).toBe(pinWallEnhancedConfig.bloom.strengthMax);
            const rest = createHubSignals();
            normal.look.update(0.016, rest, settings());
            const resting = glowValues(normal.mesh)[0];
            normal.look.update(0.016, signals, settings());
            const flashed = glowValues(normal.mesh)[0];
            reduced.look.update(0.016, signals, settings());
            const damped = glowValues(reduced.mesh)[0];
            expect(flashed).toBeGreaterThan(resting);
            expect(damped).toBeLessThan(flashed);
            expect(damped).toBeGreaterThan(0);
        });

        it('clamps heights outside 0..1', () => {
            const { look, heights, mesh } = setup();
            heights.set([-1, 5]);
            look.update(0.016, createHubSignals(), settings());
            expect(glowValues(mesh)[0]).toBe(0);
            heights.fill(1);
            look.update(0.016, createHubSignals(), settings());
            const one = glowValues(mesh)[1];
            heights[1] = 5;
            look.update(0.016, createHubSignals(), settings());
            expect(glowValues(mesh)[1]).toBe(one);
        });
    });

    describe('re-attaching', () => {
        it('moves the attribute to a replaced geometry and drops the old one', () => {
            const { look, mesh, heights } = setup();
            const old = mesh.geometry;
            mesh.geometry = new THREE.BoxGeometry(2, 2, 2);
            heights.fill(1);
            look.update(0.016, createHubSignals(), settings());
            expect(old.getAttribute('instanceGlow')).toBeUndefined();
            expect(glowValues(mesh)[0]).toBeGreaterThan(0);
        });

        it('keeps the same attribute across a relayout that keeps the geometry and the capacity', () => {
            const { look, mesh, wall, heights } = setup();
            const first = mesh.geometry.getAttribute('instanceGlow');
            wall.layoutVersion = 2;
            heights.fill(1);
            look.update(0.016, createHubSignals(), settings());
            expect(mesh.geometry.getAttribute('instanceGlow')).toBe(first);
            expect(glowValues(mesh)[0]).toBeGreaterThan(0);
        });

        it('re-creates the attribute when the layout version and capacity change', () => {
            const { look, mesh, wall, layout } = setup();
            const first = mesh.geometry.getAttribute('instanceGlow');
            layout.capacity = 12;
            wall.layoutVersion = 2;
            look.update(0.016, createHubSignals(), settings());
            const second = mesh.geometry.getAttribute('instanceGlow');
            expect(second).not.toBe(first);
            expect(second.count).toBe(12);
        });

        it('rebuilds the seam light in place when the depth or extent changes', () => {
            const { look, scene, mesh, backing, layout } = setup();
            const strips = scene.children.find(
                (c) => c instanceof THREE.Mesh && c !== mesh && c !== backing,
            ) as THREE.Mesh;
            const positions = strips.geometry.getAttribute('position');
            const before = positions.getZ(0);
            layout.depth = 9;
            layout.extent = { halfWidth: 20, halfHeight: 11 };
            look.update(0.016, createHubSignals(), settings());
            expect(strips.geometry.getAttribute('position')).toBe(positions);
            expect(positions.getZ(0)).not.toBe(before);
            expect(positions.getX(2)).not.toBe(0);
        });

        it('lifts each seam strip along the bisector of the two wedge normals that meet there, at the deepest Depth', () => {
            const { look, scene, mesh, backing, layout } = setup();
            const strips = scene.children.find(
                (c) => c instanceof THREE.Mesh && c !== mesh && c !== backing,
            ) as THREE.Mesh;
            layout.depth = DEPTH_MAX;
            look.update(0.016, createHubSignals(), settings());
            const { halfWidth: w, halfHeight: h } = layout.extent;
            const apex = new THREE.Vector3(0, 0, -DEPTH_MAX);
            // A wedge's normal from three of its points, turned to face the camera.
            const normalOf = (a: THREE.Vector3, b: THREE.Vector3) => {
                const n = new THREE.Plane().setFromCoplanarPoints(apex, a, b).normal.clone();
                return n.z < 0 ? n.negate() : n;
            };
            const positions = strips.geometry.getAttribute('position');
            for (let corner = 0; corner < 4; corner++) {
                const sx = corner & 1 ? 1 : -1;
                const sy = corner & 2 ? 1 : -1;
                const vertical = normalOf(new THREE.Vector3(-w, sy * h, 0), new THREE.Vector3(w, sy * h, 0));
                const side = normalOf(new THREE.Vector3(sx * w, -h, 0), new THREE.Vector3(sx * w, h, 0));
                const expected = vertical.add(side).normalize().multiplyScalar(pinWallEnhancedConfig.seam.lift);
                // The apex end's midpoint is the apex plus the lift.
                const v = corner * 4;
                const offset = new THREE.Vector3(
                    (positions.getX(v) + positions.getX(v + 1)) / 2,
                    (positions.getY(v) + positions.getY(v + 1)) / 2,
                    (positions.getZ(v) + positions.getZ(v + 1)) / 2,
                ).sub(apex);
                expect(offset.x).toBeCloseTo(expected.x, 5);
                expect(offset.y).toBeCloseTo(expected.y, 5);
                expect(offset.z).toBeCloseTo(expected.z, 5);
                // At this depth the lift leans visibly toward the center, not straight along z.
                expect(Math.sign(offset.x)).toBe(-sx);
                expect(Math.sign(offset.y)).toBe(-sy);
                // The rim end carries the same lift.
                const rim = new THREE.Vector3(
                    (positions.getX(v + 2) + positions.getX(v + 3)) / 2 - sx * w,
                    (positions.getY(v + 2) + positions.getY(v + 3)) / 2 - sy * h,
                    (positions.getZ(v + 2) + positions.getZ(v + 3)) / 2,
                );
                expect(rim.distanceTo(offset)).toBeCloseTo(0, 5);
            }
        });

        it('pulses the seam light with the beat, less under reduced motion', () => {
            const normal = setup();
            const reduced = setup({ reducedMotion: true });
            const colors = [normal, reduced].map((s) => {
                const strips = s.scene.children.find(
                    (c) => c instanceof THREE.Mesh && c !== s.mesh && c !== s.backing,
                ) as THREE.Mesh;
                return (strips.material as THREE.MeshBasicMaterial).color;
            });
            const signals = createHubSignals();
            signals.beatPhase = 0;
            signals.flash = 1;
            normal.look.update(0.016, signals, settings());
            reduced.look.update(0.016, signals, settings());
            expect(colors[0].r).toBeGreaterThan(colors[1].r);
            expect(colors[1].r).toBeGreaterThan(0);
        });
    });

    describe('shadows', () => {
        it('stay off on the low tier', () => {
            const { renderer, lights, mesh, backing } = setup({ tier: 'low' });
            expect(renderer.shadowMap.enabled).toBe(false);
            expect(lights.key.castShadow).toBe(false);
            expect(mesh.castShadow).toBe(false);
            expect(backing.receiveShadow).toBe(false);
        });

        it('turn on for the full tier, fit to the wall and follow its extent', () => {
            const { look, renderer, lights, mesh, backing, layout } = setup({ tier: 'full' });
            expect(renderer.shadowMap.enabled).toBe(true);
            expect(renderer.shadowMap.type).toBe(THREE.PCFShadowMap);
            expect(lights.key.castShadow).toBe(true);
            expect(lights.key.shadow.mapSize.width).toBe(pinWallEnhancedConfig.shadow.mapSize);
            expect(mesh.castShadow).toBe(true);
            expect(mesh.receiveShadow).toBe(true);
            expect(backing.receiveShadow).toBe(true);
            const radius = Math.hypot(16, 9) + pinWallEnhancedConfig.shadow.margin;
            expect(lights.key.shadow.camera.right).toBeCloseTo(radius);
            layout.extent = { halfWidth: 8, halfHeight: 4.5 };
            look.update(0.016, createHubSignals(), settings());
            expect(lights.key.shadow.camera.right).toBeCloseTo(
                Math.hypot(8, 4.5) + pinWallEnhancedConfig.shadow.margin,
            );
        });

        it('follow a tier change on a live look, and put back the saved state when turned off', () => {
            const { look, renderer, lights, mesh, backing, wall } = setup({ tier: 'full' });
            const override = wall.setMaterialOverride.mock.calls[0][0] as THREE.MeshStandardMaterial;
            const plates = backing.material as THREE.Material;

            const versions = [override.version, plates.version];
            look.setTier('low');
            expect(renderer.shadowMap.enabled).toBe(false);
            expect(renderer.shadowMap.type).toBe(THREE.BasicShadowMap);
            expect(lights.key.castShadow).toBe(false);
            expect(mesh.castShadow).toBe(false);
            expect(mesh.receiveShadow).toBe(false);
            expect(backing.receiveShadow).toBe(false);
            expect(lights.key.shadow.map).toBeNull();
            // Both materials recompile for the new shadow state.
            expect(override.version).toBeGreaterThan(versions[0]);
            expect(plates.version).toBeGreaterThan(versions[1]);

            const again = override.version;
            look.setTier('low');
            expect(override.version).toBe(again);

            look.setTier('full');
            expect(renderer.shadowMap.enabled).toBe(true);
            expect(lights.key.castShadow).toBe(true);
            expect(mesh.castShadow).toBe(true);
            expect(backing.receiveShadow).toBe(true);
            expect(lights.key.shadow.camera.right).toBeCloseTo(Math.hypot(16, 9) + pinWallEnhancedConfig.shadow.margin);
        });

        it('turn on when a low-tier look moves to the full tier, and nothing changes after dispose', () => {
            const { look, renderer, lights } = setup({ tier: 'low' });
            look.setTier('full');
            expect(renderer.shadowMap.enabled).toBe(true);
            expect(lights.key.castShadow).toBe(true);

            look.dispose();
            expect(renderer.shadowMap.enabled).toBe(false);
            look.setTier('full');
            expect(renderer.shadowMap.enabled).toBe(false);
        });
    });

    describe('resize and render', () => {
        it('resizes the composer and renders it, and stops after dispose', () => {
            const { look } = setup();
            look.resize(400, 300);
            expect(composers()[0].setSize).toHaveBeenLastCalledWith(400, 300);
            look.render();
            expect(composers()[0].render).toHaveBeenCalledTimes(1);
            look.dispose();
            look.resize(10, 10);
            look.render();
            look.update(0.016, createHubSignals(), settings());
            expect(composers()[0].render).toHaveBeenCalledTimes(1);
            expect(composers()[0].setSize).toHaveBeenLastCalledWith(400, 300);
        });
    });

    describe('dispose', () => {
        it('puts back every saved property and frees everything', () => {
            const { look, renderer, scene, lights, mesh, backing, wall, sceneEnvironment } = setup({ tier: 'full' });
            const stripsMesh = scene.children.find(
                (c) => c instanceof THREE.Mesh && c !== mesh && c !== backing,
            ) as THREE.Mesh;
            const stripDispose = vi.spyOn(stripsMesh.geometry, 'dispose');
            const materialDispose = vi.spyOn(wall.setMaterialOverride.mock.calls[0][0] as THREE.Material, 'dispose');
            const stripMaterialDispose = vi.spyOn(stripsMesh.material as THREE.Material, 'dispose');
            const mapDispose = vi.fn();
            lights.key.shadow.map = { dispose: mapDispose } as never;

            look.dispose();

            expect(wall.setMaterialOverride).toHaveBeenLastCalledWith(null);
            expect(mesh.geometry.getAttribute('instanceGlow')).toBeUndefined();
            expect(scene.children).not.toContain(stripsMesh);
            expect(scene.environment).toBe(sceneEnvironment);
            expect(scene.environmentIntensity).toBe(0.25);
            expect(rec.pmremTextures[0].dispose).toHaveBeenCalled();
            expect(renderer.shadowMap.enabled).toBe(false);
            expect(renderer.shadowMap.type).toBe(THREE.BasicShadowMap);
            expect(lights.key.castShadow).toBe(false);
            expect(lights.key.shadow.mapSize.width).toBe(512);
            expect(lights.key.shadow.camera.right).toBe(5);
            expect(lights.key.shadow.map).toBeNull();
            expect(mapDispose).toHaveBeenCalled();
            expect(mesh.castShadow).toBe(false);
            expect(mesh.receiveShadow).toBe(false);
            expect(backing.receiveShadow).toBe(false);
            expect(composers()[0].dispose).toHaveBeenCalled();
            expect(stripDispose).toHaveBeenCalled();
            expect(stripMaterialDispose).toHaveBeenCalled();
            expect(materialDispose).toHaveBeenCalled();

            // Idempotent: a second call frees nothing twice.
            look.dispose();
            expect(composers()[0].dispose).toHaveBeenCalledTimes(1);
            expect(materialDispose).toHaveBeenCalledTimes(1);
        });

        it('leaves a geometry that already lost the attribute alone', () => {
            const { look, mesh } = setup();
            mesh.geometry.deleteAttribute('instanceGlow');
            mesh.geometry.setAttribute('instanceGlow', new THREE.BufferAttribute(new Float32Array(3), 1));
            look.dispose();
            expect(mesh.geometry.getAttribute('instanceGlow')).toBeDefined();
        });
    });
});
