import { RAY_COUNTER_RATE, RAY_TURN_RATE, REST_MOTION_SCALE } from './spinningVortexConfig';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createLabTestRenderer, createdGpuObjectCount, labTestSignals, undisposedGpuObjects } from '~/test/labThree';
import { KICK_GLOW_MAX, RIB_SPACING } from './spinningVortexConfig';
import { MARCH_FRAGMENT } from './spinningVortexShaders';
import { SpinningVortexView, type SpinningVortexSettings } from './spinningVortexView';

vi.mock('three', async (importOriginal) => {
    const { trackedThree } = await import('~/test/labThree');
    return trackedThree(await importOriginal<typeof import('three')>());
});

const LAB: SpinningVortexSettings = { speed: 1, brightness: 1, glow: 1, intensity: 0, travelRate: 0 };

// The view's private parts a spec has to look at.
interface Inside {
    uniforms: Record<string, { value: number | THREE.Vector2 }>;
    marchMaterial: THREE.ShaderMaterial;
    target: THREE.WebGLRenderTarget;
    hdrMaterial: THREE.ShaderMaterial | undefined;
    quad: THREE.Mesh;
}

function create(tier: 'full' | 'low' = 'full', width = 800, height = 600, pixelRatio = 1, reducedMotion?: boolean) {
    const renderer = createLabTestRenderer();
    const view = new SpinningVortexView(renderer as unknown as THREE.WebGLRenderer, {
        width,
        height,
        pixelRatio,
        tier,
        reducedMotion,
    });
    return { renderer, view, inside: view as unknown as Inside };
}

describe('SpinningVortexView', () => {
    it('starts with the uniform values the lab used', () => {
        const { view, inside } = create();
        view.update(labTestSignals({ beatPosition: 0 }), 0, LAB);

        const { uniforms } = inside;
        expect(uniforms.uBrightness.value).toBe(1);
        expect(uniforms.uGlow.value).toBe(1);
        expect(uniforms.uRibTravel.value).toBe(0);
        expect(uniforms.uBeamPhase.value).toBe(0);
        expect(uniforms.uTimePhase.value).toBe(0);
        expect(uniforms.uGlintTick.value).toBe(0);
        expect(uniforms.uShaftStrength.value).toBe(1);
        expect(uniforms.uTravel).toBeUndefined();
        expect(uniforms.uTime).toBeUndefined();
        expect(uniforms.uSpacing.value).toBe(RIB_SPACING);
        expect(view.camera.fov).toBe(70);
        expect(inside.marchMaterial.defines.STEPS).toBe(96);
    });

    it('moves travel at the travel rate in ribs per second and time one second per second at speed 1', () => {
        const { view, inside } = create();
        const rate = { ...LAB, travelRate: 90 };
        view.update(labTestSignals({ beatPosition: 2, time: 5 }), 1 / 60, rate);
        view.update(labTestSignals({ beatPosition: 9, time: 5 }), 1 / 60, rate);
        view.update(labTestSignals({ beatPosition: 30 }), 1 / 60, LAB);

        // The first call is the baseline, so only the 1.5 ribs of the second call count; the beat position moves
        // nothing (the pace is the aurora drift's, not a rib per beat).
        expect(inside.uniforms.uRibTravel.value).toBeCloseTo((1.5 * RIB_SPACING) % RIB_SPACING, 12);
        expect(inside.uniforms.uBeamPhase.value).toBeCloseTo(1.5 * RIB_SPACING * 0.05, 12);
        expect(inside.uniforms.uTimePhase.value).toBeCloseTo((3 / 60) * 0.3, 12);
        expect(inside.uniforms.uGlintTick.value).toBe(Math.floor((3 / 60) * 8));
    });

    it('scales the increments by speed and never the total, so a mid-run change does not jump', () => {
        const { view, inside } = create();
        const rate = { ...LAB, travelRate: 10 };
        view.update(labTestSignals(), 0, rate);
        view.update(labTestSignals(), 0.1, rate);
        const travelBefore = inside.uniforms.uBeamPhase.value as number;
        const timeBefore = inside.uniforms.uTimePhase.value as number;

        // Speed changes with no time passing: nothing moves.
        view.update(labTestSignals(), 0, { ...rate, speed: 2 });
        expect(inside.uniforms.uBeamPhase.value).toBe(travelBefore);
        expect(inside.uniforms.uTimePhase.value).toBe(timeBefore);

        view.update(labTestSignals(), 0.1, { ...rate, speed: 2 });
        expect(inside.uniforms.uBeamPhase.value).toBeCloseTo(travelBefore + 2 * RIB_SPACING * 0.05, 12);
        expect(inside.uniforms.uTimePhase.value).toBeCloseTo(timeBefore + 0.2 * 0.3, 12);

        view.update(labTestSignals(), 0.1, { ...rate, speed: 0.25 });
        expect(inside.uniforms.uBeamPhase.value).toBeCloseTo(
            travelBefore + (2 * RIB_SPACING + 0.25 * RIB_SPACING) * 0.05,
            12,
        );
    });

    it('reads out the wrapped phases the shader was given, in one object updated in place', () => {
        const { view, inside } = create();
        const readout = view.phaseReadout;
        view.update(labTestSignals(), 0, { ...LAB, travelRate: 3 });
        view.update(labTestSignals(), 0.5, { ...LAB, travelRate: 3 });

        expect(view.phaseReadout).toBe(readout);
        expect(readout.ribTravel).toBeGreaterThan(0);
        expect(readout.ribTravel).toBe(inside.uniforms.uRibTravel.value);
        expect(readout.beamPhase).toBe(inside.uniforms.uBeamPhase.value);
        expect(readout.glintTick).toBe(inside.uniforms.uGlintTick.value);
    });

    it('flies on after a frame with a non-finite time step', () => {
        const { view } = create();
        const moving = { ...LAB, travelRate: 2 };
        view.update(labTestSignals(), 0.1, moving);
        view.update(labTestSignals(), Number.NaN, moving);
        const before = view.phaseReadout.ribTravel;
        expect(Number.isFinite(before)).toBe(true);
        view.update(labTestSignals(), 0.1, moving);
        expect(view.phaseReadout.ribTravel).toBeGreaterThan(before);
    });

    it('never travels backwards on a negative or non-finite rate or time step', () => {
        const { view, inside } = create();
        view.update(labTestSignals(), 0, { ...LAB, travelRate: 5 });
        view.update(labTestSignals(), 1, { ...LAB, travelRate: -5 });
        view.update(labTestSignals(), 1, { ...LAB, travelRate: Number.NaN });
        view.update(labTestSignals(), -1, { ...LAB, travelRate: 5 });
        expect(inside.uniforms.uBeamPhase.value).toBe(0);
        view.update(labTestSignals(), 0.1, { ...LAB, travelRate: 10 });
        expect(inside.uniforms.uBeamPhase.value).toBeCloseTo(RIB_SPACING * 0.05, 12);
        expect(inside.uniforms.uRibTravel.value).toBe(0);
    });

    it('hands brightness and glow to the shader and keeps the camera aspect in the view frustum', () => {
        const { view, inside } = create();
        view.camera.aspect = 2;
        view.update(labTestSignals({ kickStrength: 1, flash: 1 }), 1 / 60, {
            travelRate: 0,
            speed: 1,
            brightness: 0.4,
            glow: 0.25,
            intensity: 0,
        });

        expect(inside.uniforms.uBrightness.value).toBe(0.4);
        expect(inside.uniforms.uGlow.value).toBe(0.25);
        const tan = inside.uniforms.uTan.value as THREE.Vector2;
        expect(tan.x).toBeCloseTo(tan.y * 2, 12);
    });

    it('writes the kick glow only through the limiter (contract C2)', () => {
        const { view, inside } = create();
        view.update(labTestSignals({ kickStrength: 1 }), 1 / 60, LAB);
        expect(inside.uniforms.uKickGlow.value).toBe(KICK_GLOW_MAX);
        // A runaway or non-finite strength can never push the glow past its ceiling or blank the frame.
        view.update(labTestSignals({ kickStrength: 50 }), 1 / 60, LAB);
        expect(inside.uniforms.uKickGlow.value).toBe(KICK_GLOW_MAX);
        view.update(labTestSignals({ kickStrength: Number.NaN }), 1 / 60, LAB);
        expect(inside.uniforms.uKickGlow.value).toBe(0);
    });

    it('hands the music intensity to the shared uIntensity uniform, which every program sees', () => {
        const { view, inside } = create();
        expect(inside.uniforms.uIntensity.value).toBe(0);

        view.update(labTestSignals({}), 1 / 60, { ...LAB, intensity: 0.65 });

        expect(inside.uniforms.uIntensity.value).toBe(0.65);
    });

    it('applies glow to the kick glow, the rib crystal glow and the rib strobe in the shader', () => {
        expect(MARCH_FRAGMENT).toContain('uKickGlow * uGlow');
        expect(MARCH_FRAGMENT).toContain('0.012 * ribMask * uGlow');
        expect(MARCH_FRAGMENT).toContain('uStrobe * uGlow');
        expect(MARCH_FRAGMENT).toContain('col *= uBrightness;');
    });

    it('maps the signals into the reaction uniforms', () => {
        const { view, inside } = create();
        view.update(
            labTestSignals({ sub: 1, kickStrength: 1, snareStrength: 0.5, sectionCount: 1, sectionAge: 0.2 }),
            1 / 60,
            LAB,
        );
        expect(inside.uniforms.uWallHeave.value).toBeGreaterThan(0);
        expect(inside.uniforms.uKickGlow.value).toBeGreaterThan(0);
        expect(inside.uniforms.uFissure.value).toBe(0.5);
        expect(inside.uniforms.uMix.value).toBeGreaterThan(0);
    });

    it('drives the rib strobe from the flash, and holds it at zero under reduced motion', () => {
        const flash = labTestSignals({ flash: 1 });
        const moving = create('full', 800, 600, 1, false);
        const unset = create();
        const reduced = create('full', 800, 600, 1, true);
        for (const { view } of [moving, unset, reduced]) view.update(flash, 1 / 60, LAB);

        expect(moving.inside.uniforms.uStrobe.value).toBeGreaterThan(0);
        expect(unset.inside.uniforms.uStrobe.value).toBe(moving.inside.uniforms.uStrobe.value);
        expect(reduced.inside.uniforms.uStrobe.value).toBe(0);
    });

    it('calms the twist and sway with the music and gives them in full when it is intense', () => {
        const { view, inside } = create();
        const signals = labTestSignals({ beatPosition: 1 });
        view.update(signals, 1 / 60, { ...LAB, intensity: 1 });
        const fullTwist = inside.uniforms.uTwist.value as number;
        const fullSway = (inside.uniforms.uSway.value as THREE.Vector2).x;
        expect(fullTwist).toBeCloseTo(0.06, 9);
        expect(fullSway).toBeCloseTo(0.2, 9);

        view.update(signals, 1 / 60, { ...LAB, intensity: 0.5 });
        expect(inside.uniforms.uTwist.value).toBeCloseTo(fullTwist * REST_MOTION_SCALE, 9);
        expect((inside.uniforms.uSway.value as THREE.Vector2).x).toBeCloseTo(fullSway * REST_MOTION_SCALE, 9);
    });

    it("turns the flare's two ray sets every frame", () => {
        const { view, inside } = create();
        expect(inside.uniforms.uRayPhase.value).toBe(0);
        view.update(labTestSignals({}), 0.5, { ...LAB, intensity: 1 });
        expect(inside.uniforms.uRayPhase.value).toBeCloseTo(0.5 * RAY_TURN_RATE, 9);
        expect(inside.uniforms.uRayCounter.value).toBeCloseTo(0.5 * RAY_COUNTER_RATE, 9);
    });

    it('passes the newest snare onset age to the rib band, parking it for a bad value', () => {
        const { view, inside } = create();
        expect(inside.uniforms.uSnareAge.value).toBe(SIGNAL_NEVER);
        view.update(labTestSignals({ snareStrength: 0.8, snareAge: 0.25 }), 1 / 60, LAB);
        expect(inside.uniforms.uSnareAge.value).toBe(0.25);
        view.update(labTestSignals({ snareAge: -1 }), 1 / 60, LAB);
        expect(inside.uniforms.uSnareAge.value).toBe(0);
        view.update(labTestSignals({ snareAge: Number.NaN }), 1 / 60, LAB);
        expect(inside.uniforms.uSnareAge.value).toBe(SIGNAL_NEVER);
    });

    describe('render', () => {
        it('marches into its target, then blits to the target that was bound before', () => {
            const { renderer, view } = create();
            const before = { before: true };
            renderer.setRenderTarget(before);
            renderer.setRenderTarget.mockClear();

            view.render();

            expect(renderer.render).toHaveBeenCalledTimes(2);
            expect(renderer.setRenderTarget).toHaveBeenCalledTimes(2);
            expect(renderer.setRenderTarget.mock.calls[0][0]).toBeInstanceOf(THREE.WebGLRenderTarget);
            expect(renderer.setRenderTarget.mock.calls[1][0]).toBe(before);
        });
    });

    describe('renderHdr', () => {
        it('marches into the given target with HDR_OUTPUT defined, restores the binding and makes no blit', () => {
            const { renderer, view, inside } = create();
            const hdrTarget = new THREE.WebGLRenderTarget(4, 4);
            expect(inside.hdrMaterial).toBeUndefined();

            view.renderHdr(hdrTarget);

            expect(renderer.render).toHaveBeenCalledTimes(1);
            expect(renderer.setRenderTarget.mock.calls[0][0]).toBe(hdrTarget);
            expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null);
            expect(inside.hdrMaterial?.defines).toMatchObject({ HDR_OUTPUT: 1, STEPS: 96 });
            expect(inside.hdrMaterial?.uniforms).toBe(inside.uniforms);
            expect(MARCH_FRAGMENT).toContain('#ifdef HDR_OUTPUT');
            hdrTarget.dispose();
        });

        it('frees the idle march target once when the HDR path takes over, and again after each return', () => {
            const { renderer, view, inside } = create();
            const free = vi.spyOn(inside.target, 'dispose');
            const hdrTarget = new THREE.WebGLRenderTarget(4, 4);

            view.render();
            expect(free).not.toHaveBeenCalled();
            view.renderHdr(hdrTarget);
            view.renderHdr(hdrTarget);
            expect(free).toHaveBeenCalledTimes(1);

            // Toggling back marches into the same target and blits it, with nothing freed.
            renderer.setRenderTarget.mockClear();
            view.render();
            expect(renderer.setRenderTarget.mock.calls[0][0]).toBe(inside.target);
            expect(free).toHaveBeenCalledTimes(1);

            view.renderHdr(hdrTarget);
            expect(free).toHaveBeenCalledTimes(2);
            hdrTarget.dispose();
        });

        it('also frees a march target that only a compile had bound', async () => {
            const { renderer, view, inside } = create();
            Object.assign(renderer, { compileAsync: vi.fn(() => Promise.resolve()) });
            const free = vi.spyOn(inside.target, 'dispose');
            const hdrTarget = new THREE.WebGLRenderTarget(4, 4);
            const material = view.createMarchMaterial(MARCH_FRAGMENT, {}, {});

            await view.compileMarchMaterial(material);
            view.renderHdr(hdrTarget);

            expect(free).toHaveBeenCalledTimes(1);
            material.dispose();
            hdrTarget.dispose();
        });

        it('creates the HDR material once, and dispose frees it with everything else', () => {
            const { view, inside } = create();
            const hdrTarget = new THREE.WebGLRenderTarget(4, 4);
            view.renderHdr(hdrTarget);
            const created = createdGpuObjectCount();
            const material = inside.hdrMaterial;

            view.renderHdr(hdrTarget);
            expect(createdGpuObjectCount()).toBe(created);
            expect(inside.hdrMaterial).toBe(material);

            view.dispose();
            hdrTarget.dispose();
            expect(undisposedGpuObjects()).toEqual([]);
        });
    });

    describe('setTier', () => {
        it('changes the march steps and the target size and recompiles the material', () => {
            const { view, inside } = create('full', 800, 600, 2);
            expect(view.targetSize).toEqual({ width: 800, height: 600 });
            const version = inside.marchMaterial.version;

            view.setTier('low');

            expect(inside.marchMaterial.defines.STEPS).toBe(40);
            expect(inside.marchMaterial.version).toBeGreaterThan(version);
            expect(view.targetSize).toEqual({ width: Math.floor(1600 * 0.33), height: Math.floor(1200 * 0.33) });
        });

        it('also updates the HDR material once it exists', () => {
            const { view, inside } = create();
            const hdrTarget = new THREE.WebGLRenderTarget(4, 4);
            view.renderHdr(hdrTarget);
            const version = inside.hdrMaterial!.version;

            view.setTier('low');

            expect(inside.hdrMaterial?.defines.STEPS).toBe(40);
            expect(inside.hdrMaterial!.version).toBeGreaterThan(version);
            hdrTarget.dispose();
        });

        it('is a no-op when the tier is unchanged', () => {
            const { view, inside } = create('low');
            const version = inside.marchMaterial.version;
            const size = { ...view.targetSize };

            view.setTier('low');

            expect(inside.marchMaterial.version).toBe(version);
            expect(view.targetSize).toEqual(size);
        });
    });

    describe('the march host for a lazily loaded look', () => {
        const extraUniforms = { uExtra: { value: 3 } };

        it('createMarchMaterial shares the view uniform objects, adds the extras and defines HDR output and the steps', () => {
            const { view, inside } = create();
            view.update(labTestSignals({ beatPosition: 1 }), 1 / 60, LAB);

            const material = view.createMarchMaterial('void main() {}', { ENHANCED_SURFACE: 1 }, extraUniforms);

            expect(material.uniforms.uTan).toBe(inside.uniforms.uTan);
            expect(material.uniforms.uRibTravel).toBe(inside.uniforms.uRibTravel);
            expect(material.uniforms.uExtra).toBe(extraUniforms.uExtra);
            expect(material.defines).toEqual({ STEPS: 96, HDR_OUTPUT: 1, ENHANCED_SURFACE: 1 });
            expect(material.fragmentShader).toBe('void main() {}');
            expect(material.depthTest).toBe(false);
            expect(material.depthWrite).toBe(false);
            // A later update reaches the new material through the shared object.
            view.update(labTestSignals({ beatPosition: 2 }), 1 / 60, LAB);
            expect(material.uniforms.uRibTravel.value).toBe(inside.uniforms.uRibTravel.value);
            material.dispose();
        });

        it('lets the caller override the steps and takes the low tier steps after setTier', () => {
            const { view } = create('low');

            const material = view.createMarchMaterial('x', { STEPS: 7 }, {});

            expect(material.defines.STEPS).toBe(7);
            expect(view.createMarchMaterial('x', {}, {}).defines.STEPS).toBe(40);
        });

        it('renderHdr draws with the lent material in place of the built-in one, and back after it is taken away', () => {
            const { view, inside, renderer } = create();
            const hdrTarget = new THREE.WebGLRenderTarget(4, 4);
            const lent = view.createMarchMaterial('x', {}, {});

            view.setHdrMaterial(lent);
            view.renderHdr(hdrTarget);
            expect(inside.quad.material).toBe(lent);
            expect(inside.hdrMaterial).toBeUndefined();

            view.setHdrMaterial(undefined);
            view.renderHdr(hdrTarget);
            expect(inside.quad.material).toBe(inside.hdrMaterial);
            expect(renderer.render).toHaveBeenCalledTimes(2);
            hdrTarget.dispose();
            lent.dispose();
        });

        it('setTier updates the lent material, and dispose never frees it', () => {
            const { view } = create();
            const lent = view.createMarchMaterial('x', {}, {});
            const dispose = vi.spyOn(lent, 'dispose');
            view.setHdrMaterial(lent);
            const version = lent.version;

            view.setTier('low');
            view.dispose();

            expect(lent.defines.STEPS).toBe(40);
            expect(lent.version).toBeGreaterThan(version);
            expect(dispose).not.toHaveBeenCalled();
        });

        it('setHdrMaterial brings a material made before a tier change up to the current tier, once', () => {
            const { view } = create();
            const material = view.createMarchMaterial('x', {}, {});
            view.setTier('low');
            const version = material.version;

            view.setHdrMaterial(material);

            expect(material.defines.STEPS).toBe(40);
            expect(material.version).toBeGreaterThan(version);
            const lentVersion = material.version;
            view.setHdrMaterial(material);
            expect(material.version).toBe(lentVersion);
            material.dispose();
        });

        it('compileMarchMaterial compiles the pass with the material on the quad, then restores the quad', async () => {
            const { view, inside, renderer } = create();
            const material = view.createMarchMaterial('x', {}, {});
            const before = inside.quad.material;
            let during: unknown;
            const compileAsync = vi.fn(async () => {
                during = inside.quad.material;
            });
            Object.assign(renderer, { compileAsync });

            await view.compileMarchMaterial(material);

            expect(compileAsync).toHaveBeenCalledTimes(1);
            expect(during).toBe(material);
            expect(inside.quad.material).toBe(before);
            material.dispose();
        });

        it('compileMarchMaterial restores the quad even when the compile rejects', async () => {
            const { view, inside, renderer } = create();
            const material = view.createMarchMaterial('x', {}, {});
            const before = inside.quad.material;
            Object.assign(renderer, { compileAsync: vi.fn(() => Promise.reject(new Error('link'))) });

            await expect(view.compileMarchMaterial(material)).rejects.toThrow('link');

            expect(inside.quad.material).toBe(before);
            material.dispose();
        });

        it('compileMarchMaterial compiles with a render target bound and restores the previous one', async () => {
            const { view, renderer } = create();
            const material = view.createMarchMaterial('x', {}, {});
            const canvasTarget = renderer.getRenderTarget();
            let during: unknown = 'unset';
            Object.assign(renderer, {
                compileAsync: vi.fn(() => {
                    during = renderer.getRenderTarget();
                    return Promise.resolve();
                }),
            });

            await view.compileMarchMaterial(material);

            expect(during).not.toBeNull();
            expect(renderer.getRenderTarget()).toBe(canvasTarget);
            material.dispose();
        });

        it('compileMarchMaterial restores the previous render target when the compile rejects', async () => {
            const { view, renderer } = create();
            const material = view.createMarchMaterial('x', {}, {});
            const canvasTarget = renderer.getRenderTarget();
            let during: unknown = 'unset';
            Object.assign(renderer, {
                compileAsync: vi.fn(() => {
                    during = renderer.getRenderTarget();
                    return Promise.reject(new Error('link'));
                }),
            });

            await expect(view.compileMarchMaterial(material)).rejects.toThrow('link');

            expect(during).not.toBeNull();
            expect(renderer.getRenderTarget()).toBe(canvasTarget);
            material.dispose();
        });
    });

    describe('resize and dispose', () => {
        it('follows the canvas size and pixel ratio, never below one pixel', () => {
            const { view } = create();
            view.resize(1000, 500, 2);
            expect(view.targetSize).toEqual({ width: 1000, height: 500 });
            view.resize(0, 0, 1);
            expect(view.targetSize).toEqual({ width: 1, height: 1 });
        });

        it.each(['full', 'low'] as const)('frees everything it created on the %s tier', (tier) => {
            const { view } = create(tier);
            view.update(labTestSignals({ beatPosition: 1 }), 1 / 60, LAB);
            view.render();
            expect(createdGpuObjectCount()).toBeGreaterThan(0);

            view.dispose();

            expect(undisposedGpuObjects()).toEqual([]);
        });
    });
});
