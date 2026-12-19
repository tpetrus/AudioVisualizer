import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHubSignals } from '~/features/visualizers/hub-signals/hubSignals';
import { DEPTH_MAX, BACKING_OFFSET, REACH } from '../pinWallConfig';
import { createPinWallDriveFrame } from '../pinWallDrive';
import { createPinGrid } from '../pinWallField';
import { PinWall } from '../pinWallScene';
import type { PinWallDriveFrame, PinWallEnhancedContext, PinWallEnhancedSettings, PinWallLike } from '../pinWallTypes';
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

// No music, and a steady peak at full intensity.
const rest: PinWallDriveFrame = createPinWallDriveFrame();
const peak: PinWallDriveFrame = { ...createPinWallDriveFrame(), intensity: 1 };

const COUNT = 6;
const CAPACITY = 8;

function setup(
    options: {
        tier?: 'full' | 'low';
        reducedMotion?: boolean;
        // A real wall and its lights instead of the stand-ins.
        wall?: PinWallLike;
        lights?: PinWallEnhancedContext['lights'];
    } = {},
) {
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
    const heat = new Float32Array(CAPACITY);
    const wall = {
        mesh,
        backing,
        layout,
        // Three rows so a pin sits at the apex (u = 0), where a fresh kick ring is.
        grid: createPinGrid(3, 3),
        heights: new Float32Array(CAPACITY),
        // What the look lights: how far the pins stand out and how hot they are.
        shown: heights,
        lift: 0,
        heat,
        layoutVersion: 1,
        setMaterialOverride: vi.fn(),
    };
    const context: PinWallEnhancedContext = {
        renderer,
        scene,
        camera,
        wall: options.wall ?? (wall as unknown as PinWallLike),
        lights: options.lights ?? lights,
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
        heat,
        apexLight: scene.children.find((child) => child instanceof THREE.PointLight)!,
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
    look.update(0.016, signals, cfg, peak);
    signals.kickAge = 0;
    signals.kickStrength = strength;
    look.update(0.016, signals, cfg, peak);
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
        it('adds the glow attribute, installs the override and builds the composer, and adds no seam light', () => {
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
            // The seam lines are gone: the flash they carried is on the raised tips now.
            expect(scene.children.filter((child) => child instanceof THREE.Mesh && child !== mesh)).toHaveLength(1);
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
            expect(shader.fragmentShader).toContain(
                'totalEmissiveRadiance += mix(uGlowColor, min(vColor.rgb, vec3(1.0)),',
            );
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
                shown: new Float32Array(2),
                lift: 0,
                heat: new Float32Array(2),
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
            look.update(0.016, createHubSignals(), settings(), peak);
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
            look.update(0.016, signals, settings({ glow: 1 }), peak);
            const full = Float32Array.from(glowValues(mesh));
            expect(full[0]).toBe(0);
            expect(full[1]).toBeGreaterThan(0);
            expect(full[2]).toBeGreaterThan(full[1]);
            expect(full[3]).toBeGreaterThan(full[2]);
            look.update(0.016, signals, settings({ glow: 0.5 }), peak);
            expect(glowValues(mesh)[3]).toBeCloseTo(full[3] * 0.5);
            look.update(0.016, signals, settings({ glow: 0 }), peak);
            expect(glowValues(mesh)[3]).toBe(0);
            // The bloom glides down with it.
            for (let k = 0; k < 60; k++) look.update(0.016, signals, settings({ glow: 0 }), peak);
            expect(blooms()[0].strength).toBe(0);
        });

        it('pulses with the flash, less under reduced motion', () => {
            const normal = setup();
            const reduced = setup({ reducedMotion: true });
            for (const s of [normal, reduced]) s.heights.fill(1);
            const signals = createHubSignals();
            signals.flash = 1;
            normal.look.update(0.016, signals, settings(), peak);
            reduced.look.update(0.016, signals, settings(), peak);
            const quiet = createHubSignals();
            normal.look.update(0.016, quiet, settings(), peak);
            const resting = glowValues(normal.mesh)[0];
            normal.look.update(0.016, signals, settings(), peak);
            const flashed = glowValues(normal.mesh)[0];
            reduced.look.update(0.016, signals, settings(), peak);
            const damped = glowValues(reduced.mesh)[0];
            expect(flashed).toBeGreaterThan(resting);
            expect(damped).toBeLessThan(flashed);
            expect(damped).toBeGreaterThan(0);
        });

        it('gives off light from a hot pin even when it stands low', () => {
            const { look, heat, mesh } = setup();
            heat.set([0, 0.5, 1]);
            look.update(0.016, createHubSignals(), settings(), rest);
            const values = glowValues(mesh);
            expect(values[0]).toBe(0);
            expect(values[1]).toBeGreaterThan(0);
            expect(values[2]).toBeCloseTo(pinWallEnhancedConfig.glow.heatGain, 6);
            look.update(0.016, createHubSignals(), settings({ glow: 0 }), rest);
            expect(glowValues(mesh)[2]).toBe(0);
        });
    });

    describe('following the drive (AC7, AC11)', () => {
        const hold = (look: ReturnType<typeof setup>['look'], drive: PinWallDriveFrame, seconds = 3) => {
            for (let k = 0; k < seconds * 60; k++) look.update(1 / 60, createHubSignals(), settings(), drive);
        };

        it('raises the bloom, the tip glow and the apex light with the intensity and again on a moment', () => {
            const { look, heights, mesh, apexLight } = setup();
            heights.fill(0.8);
            const read = () => [blooms()[0].strength, glowValues(mesh)[0], (apexLight as THREE.PointLight).intensity];
            hold(look, rest);
            const calm = read();
            hold(look, { ...rest, intensity: 0.5 });
            const middle = read();
            hold(look, peak);
            const loud = read();
            hold(look, { ...peak, momentStrength: 1, momentSwell: 1 });
            const moment = read();
            expect(calm[2]).toBe(0);
            for (let i = 0; i < 3; i++) {
                expect(middle[i]).toBeGreaterThan(calm[i]);
                expect(loud[i]).toBeGreaterThan(middle[i]);
                expect(moment[i]).toBeGreaterThan(loud[i]);
            }
            expect(loud[0]).toBeCloseTo(pinWallEnhancedConfig.bloom.strengthMax, 6);
        });

        it('limits how fast the bloom and the apex light move, however the drive jumps', () => {
            const { look, apexLight } = setup();
            const light = apexLight as THREE.PointLight;
            let last = [0, 0];
            for (let k = 0; k < 240; k++) {
                const drive = Math.floor(k / 20) % 2 ? rest : { ...peak, momentStrength: 1, momentSwell: 1 };
                look.update(1 / 60, createHubSignals(), settings(), drive);
                const now = [blooms()[0].strength, light.intensity];
                expect(Math.abs(now[0] - last[0])).toBeLessThanOrEqual(
                    pinWallEnhancedConfig.bloom.slewPerSecond / 60 + 1e-9,
                );
                expect(Math.abs(now[1] - last[1])).toBeLessThanOrEqual(
                    pinWallEnhancedConfig.apexLight.slewPerSecond / 60 + 1e-9,
                );
                last = now;
            }
            const before = last;
            look.update(0, createHubSignals(), settings(), peak);
            expect([blooms()[0].strength, light.intensity]).toEqual(before);
        });

        it('keeps one apex light in front of the funnel from creation to dispose, at any intensity and Depth', () => {
            const { look, scene, layout, apexLight } = setup();
            const lights = () => scene.children.filter((child) => child instanceof THREE.PointLight);
            expect(lights()).toEqual([apexLight]);
            hold(look, rest, 0.1);
            expect(lights()).toEqual([apexLight]);
            for (const depth of [0, 12, DEPTH_MAX]) {
                layout.depth = depth;
                hold(look, peak, 0.1);
                expect(apexLight.position.z).toBeGreaterThan(-depth);
            }
            const free = vi.spyOn(apexLight as THREE.PointLight, 'dispose');
            look.dispose();
            expect(lights()).toEqual([]);
            expect(free).toHaveBeenCalledTimes(1);
        });
    });

    describe('re-attaching', () => {
        it('moves the attribute to a replaced geometry and drops the old one', () => {
            const { look, mesh, heights } = setup();
            const old = mesh.geometry;
            mesh.geometry = new THREE.BoxGeometry(2, 2, 2);
            heights.fill(1);
            look.update(0.016, createHubSignals(), settings(), peak);
            expect(old.getAttribute('instanceGlow')).toBeUndefined();
            expect(glowValues(mesh)[0]).toBeGreaterThan(0);
        });

        it('keeps the same attribute across a relayout that keeps the geometry and the capacity', () => {
            const { look, mesh, wall, heights } = setup();
            const first = mesh.geometry.getAttribute('instanceGlow');
            wall.layoutVersion = 2;
            heights.fill(1);
            look.update(0.016, createHubSignals(), settings(), peak);
            expect(mesh.geometry.getAttribute('instanceGlow')).toBe(first);
            expect(glowValues(mesh)[0]).toBeGreaterThan(0);
        });

        it('re-creates the attribute when the layout version and capacity change', () => {
            const { look, mesh, wall, layout } = setup();
            const first = mesh.geometry.getAttribute('instanceGlow');
            layout.capacity = 12;
            wall.layoutVersion = 2;
            look.update(0.016, createHubSignals(), settings(), peak);
            const second = mesh.geometry.getAttribute('instanceGlow');
            expect(second).not.toBe(first);
            expect(second.count).toBe(12);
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
            look.update(0.016, createHubSignals(), settings(), peak);
            expect(lights.key.shadow.camera.right).toBeCloseTo(
                Math.hypot(8, 4.5) + pinWallEnhancedConfig.shadow.margin,
            );
        });

        it('cover every pin and plate at each end of the key light sweep and every Depth (AC7)', () => {
            for (const aspect of [9 / 16, 16 / 9, 21 / 9]) {
                for (const depth of [0, DEPTH_MAX]) {
                    const wallSettings = { depth, relief: 1, stiffness: 600 };
                    const wall = new PinWall({ tier: 'low', aspect, settings: wallSettings, reducedMotion: false });
                    const { look } = setup({ wall, lights: wall.lights });
                    const shadow = wall.lights.key.shadow;
                    for (let pace = 0; pace < 12; pace += 0.4) {
                        wall.update(createHubSignals(), 0.016, wallSettings, { ...peak, pace });
                        look.update(0.016, createHubSignals(), settings(), { ...peak, pace });
                        wall.root.updateMatrixWorld(true);
                        shadow.updateMatrices(wall.lights.key);
                        const { halfWidth, halfHeight } = wall.layout.extent;
                        const points = [new THREE.Vector3(0, 0, -depth - BACKING_OFFSET)];
                        for (const x of [-halfWidth, halfWidth]) {
                            for (const y of [-halfHeight, halfHeight]) {
                                points.push(new THREE.Vector3(x, y, -BACKING_OFFSET), new THREE.Vector3(x, y, 0));
                            }
                        }
                        for (let i = 0; i < wall.layout.count; i += 97) {
                            points.push(
                                new THREE.Vector3()
                                    .fromArray(wall.layout.base, i * 3)
                                    .addScaledVector(new THREE.Vector3().fromArray(wall.layout.normal, i * 3), REACH),
                            );
                        }
                        for (const point of points) {
                            point
                                .applyMatrix4(shadow.camera.matrixWorldInverse)
                                .applyMatrix4(shadow.camera.projectionMatrix);
                            expect(Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z))).toBeLessThan(1);
                        }
                    }
                    look.dispose();
                    wall.dispose();
                }
            }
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
            look.update(0.016, createHubSignals(), settings(), peak);
            expect(composers()[0].render).toHaveBeenCalledTimes(1);
            expect(composers()[0].setSize).toHaveBeenLastCalledWith(400, 300);
        });
    });

    describe('dispose', () => {
        it('puts back every saved property and frees everything', () => {
            const { look, renderer, scene, lights, mesh, backing, wall, sceneEnvironment } = setup({ tier: 'full' });
            const materialDispose = vi.spyOn(wall.setMaterialOverride.mock.calls[0][0] as THREE.Material, 'dispose');
            const mapDispose = vi.fn();
            lights.key.shadow.map = { dispose: mapDispose } as never;

            look.dispose();

            expect(wall.setMaterialOverride).toHaveBeenLastCalledWith(null);
            expect(mesh.geometry.getAttribute('instanceGlow')).toBeUndefined();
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
