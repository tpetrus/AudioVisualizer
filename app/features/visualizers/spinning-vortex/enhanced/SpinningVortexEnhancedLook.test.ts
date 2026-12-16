import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BufferGeometry, HalfFloatType, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three';
import { SpinningVortexDust } from './spinningVortexDust';
import {
    CA_MAX_STRENGTH,
    DUST_MAX_COUNT,
    spinningVortexEnhancedConfig,
    spinningVortexTierEffects,
} from './spinningVortexEnhancedConfig';

// The bloom pass needs a GPU to render; here only how the look drives it matters.
const bloomMock = vi.hoisted(() => ({ instances: [] as unknown[] }));
vi.mock('three/addons/postprocessing/UnrealBloomPass.js', () => ({
    UnrealBloomPass: class {
        enabled = true;
        strength: number;
        setSize = vi.fn();
        render = vi.fn();
        dispose = vi.fn();
        constructor(
            readonly resolution: unknown,
            strength: number,
            readonly radius: number,
            readonly threshold: number,
        ) {
            this.strength = strength;
            bloomMock.instances.push(this);
        }
    },
}));

import {
    BLOOM_STEP_CAP,
    INTENSITY_BLOOM_BASE,
    INTENSITY_BLOOM_GAIN,
    SpinningVortexEnhancedLook,
} from './SpinningVortexEnhancedLook';

interface FakeBloom {
    enabled: boolean;
    strength: number;
    radius: number;
    threshold: number;
    setSize: ReturnType<typeof vi.fn>;
    render: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
}

const CANVAS = { canvas: true };

function fakeRenderer(extensions: readonly string[] = ['EXT_color_buffer_float']) {
    const bound: unknown[] = [CANVAS];
    return {
        extensions: { has: (name: string) => extensions.includes(name) },
        autoClear: true,
        getRenderTarget: vi.fn(() => bound[bound.length - 1]),
        setRenderTarget: vi.fn((target: unknown) => {
            bound.push(target);
        }),
        render: vi.fn(),
    };
}

// The order every resource is freed in, across the look's own and the ones it was handed.
function marchUniforms() {
    return {
        uTan: { value: new Vector2(1.4, 0.7) },
        uRibTravel: { value: 0 },
        uTimePhase: { value: 0 },
        uIntensity: { value: 0 },
        uSway: { value: new Vector2() },
        uEnhance: { value: 0 },
        uShaftStrength: { value: 1 },
    };
}

function create(options: { reducedMotion?: boolean; width?: number; height?: number; extensions?: string[] } = {}) {
    const renderer = fakeRenderer(options.extensions);
    const order: string[] = [];
    const material = new ShaderMaterial({ uniforms: marchUniforms() });
    const host = { setHdrMaterial: vi.fn() };
    vi.spyOn(material, 'dispose').mockImplementation(() => void order.push('material'));
    host.setHdrMaterial.mockImplementation((value: unknown) => void order.push(value ? 'host:set' : 'host:unset'));
    const look = new SpinningVortexEnhancedLook({
        renderer: renderer as never,
        host: host as never,
        width: options.width ?? 640,
        height: options.height ?? 360,
        reducedMotion: options.reducedMotion ?? false,
        material,
    });
    const bloom = bloomMock.instances.at(-1) as FakeBloom;
    bloom.dispose.mockImplementation(() => void order.push('bloom'));
    vi.spyOn(look.target, 'dispose').mockImplementation(() => void order.push('target'));
    const internals = look as unknown as {
        outputMaterial: ShaderMaterial;
        geometry: BufferGeometry;
        dust: SpinningVortexDust;
    };
    vi.spyOn(internals.dust, 'dispose').mockImplementation(() => void order.push('dust'));
    vi.spyOn(internals.outputMaterial, 'dispose').mockImplementation(() => void order.push('output'));
    vi.spyOn(internals.geometry, 'dispose').mockImplementation(() => void order.push('geometry'));
    return { look, renderer, bloom, material, host, order, dust: internals.dust };
}

// A frame with the flash and bloom the old tests used; the fade is driven by dt.
const FADED = 10;

const { bloomBase, bloomFlashGain } = spinningVortexEnhancedConfig;

describe('SpinningVortexEnhancedLook', () => {
    beforeEach(() => {
        bloomMock.instances.length = 0;
    });

    it('owns a half-float target at the march size and builds the bloom from the config', () => {
        const { look, bloom } = create({ width: 640, height: 360 });

        expect(look.target.width).toBe(640);
        expect(look.target.height).toBe(360);
        expect(look.target.texture.type).toBe(HalfFloatType);
        expect(bloom.radius).toBe(spinningVortexEnhancedConfig.bloomRadius);
        expect(bloom.threshold).toBe(spinningVortexEnhancedConfig.bloomThreshold);
        expect(bloom.setSize).toHaveBeenLastCalledWith(640, 360);
    });

    it("sets the shared shaft strength from the tier's row and puts 1 back on dispose (contract C3)", () => {
        const { look, material } = create();
        const shaft = material.uniforms.uShaftStrength as { value: number };
        const frame = { dt: 0.016, flash: 0, intensity: 0 };

        look.update(frame, { bloom: 0.6 });
        expect(shaft.value).toBe(spinningVortexTierEffects.full.shaftStrength);
        look.setTier('medium');
        look.update(frame, { bloom: 0.6 });
        expect(shaft.value).toBe(0.5);
        look.setTier('low');
        look.update(frame, { bloom: 0.6 });
        expect(shaft.value).toBe(0);
        look.dispose();
        expect(shaft.value).toBe(1);
    });

    it('starts on the full tier and follows setTier (contract C3)', () => {
        const { look } = create({ width: 640, height: 360 });

        expect(look.currentTier).toBe('full');
        look.setTier('medium');
        expect(look.currentTier).toBe('medium');
        look.setTier('low');
        expect(look.currentTier).toBe('low');
    });

    it('frees its own target and bloom when the constructor throws part way, and not what it was handed', () => {
        const targetDispose = vi.spyOn(WebGLRenderTarget.prototype, 'dispose').mockImplementation(() => {});
        const material = new ShaderMaterial({ uniforms: marchUniforms() });
        const dustDispose = vi.spyOn(SpinningVortexDust.prototype, 'dispose');
        const materialDispose = vi.spyOn(material, 'dispose');
        const outputDispose = vi.spyOn(ShaderMaterial.prototype, 'dispose').mockImplementation(() => {});
        const geometryDispose = vi.spyOn(BufferGeometry.prototype, 'dispose');
        const host = {
            setHdrMaterial: vi.fn(() => {
                throw new Error('late step');
            }),
        };

        expect(
            () =>
                new SpinningVortexEnhancedLook({
                    renderer: fakeRenderer() as never,
                    host: host as never,
                    width: 64,
                    height: 64,
                    reducedMotion: false,
                    material,
                }),
        ).toThrow('late step');

        const bloom = bloomMock.instances.at(-1) as FakeBloom;
        expect(bloom.dispose).toHaveBeenCalledTimes(1);
        // The look's own target, output material and geometry are freed (AC7); the handed-in material is the caller's.
        expect(targetDispose).toHaveBeenCalledTimes(1);
        // The output material and the dust's own material.
        expect(outputDispose).toHaveBeenCalledTimes(2);
        expect(geometryDispose.mock.calls.length).toBeGreaterThanOrEqual(1);
        expect(dustDispose).toHaveBeenCalledTimes(1);
        expect(materialDispose).not.toHaveBeenCalled();
        targetDispose.mockRestore();
        outputDispose.mockRestore();
        geometryDispose.mockRestore();
        dustDispose.mockRestore();
    });

    it('frees the dust when the constructor fails after building it', () => {
        const dustDispose = vi.spyOn(SpinningVortexDust.prototype, 'dispose');
        const targetDispose = vi.spyOn(WebGLRenderTarget.prototype, 'dispose').mockImplementation(() => {});
        const host = {
            setHdrMaterial: vi.fn(() => {
                throw new Error('late');
            }),
        };
        const material = new ShaderMaterial({ uniforms: marchUniforms() });

        expect(
            () =>
                new SpinningVortexEnhancedLook({
                    renderer: fakeRenderer() as never,
                    host: host as never,
                    width: 64,
                    height: 64,
                    reducedMotion: false,
                    material,
                }),
        ).toThrow('late');

        expect(dustDispose).toHaveBeenCalledTimes(1);
        dustDispose.mockRestore();
        targetDispose.mockRestore();
    });

    it('works with the half-float extension alone, and throws without either', () => {
        expect(() => create({ extensions: ['EXT_color_buffer_half_float'] })).not.toThrow();
        expect(() => create({ extensions: [] })).toThrow(/half-float/i);
    });

    it('bloom strength is bloom * (base + gain * flash) * the intensity factor once the fade is done', () => {
        const { look, bloom } = create();
        settleFade(look);

        settle(look, { flash: 0, intensity: 0.5 }, { bloom: 0.6 });
        expect(bloom.strength).toBeCloseTo(0.6 * bloomBase, 9);
        settle(look, { flash: 1, intensity: 0.5 }, { bloom: 0.6 });
        expect(bloom.strength).toBeCloseTo(0.6 * (bloomBase + bloomFlashGain), 9);
        settle(look, { flash: 0.5, intensity: 0.5 }, { bloom: 1 });
        expect(bloom.strength).toBeCloseTo(bloomBase + bloomFlashGain * 0.5, 9);
        expect(bloom.enabled).toBe(true);
    });

    it('clamps a flash and a bloom outside 0..1', () => {
        const { look, bloom } = create();
        settleFade(look);

        settle(look, { flash: 5, intensity: 0.5 }, { bloom: 3 });
        expect(bloom.strength).toBeCloseTo(bloomBase + bloomFlashGain, 9);
        settle(look, { flash: -2, intensity: 0.5 }, { bloom: -1 });
        expect(bloom.strength).toBe(0);
    });

    it('with reduced motion the flash term is dropped, and the fade is done from the first frame', () => {
        const { look, bloom } = create({ reducedMotion: true });

        settle(look, { flash: 1, intensity: 0.5 }, { bloom: 0.6 });

        expect(look.enhance).toBe(1);
        expect(bloom.strength).toBeCloseTo(0.6 * bloomBase, 9);
    });

    it('only the flash drives the strength: nothing but bloom, flash and intensity is read', () => {
        const { look, bloom } = create();
        settleFade(look);
        settle(look, { flash: 0.3, intensity: 0.5 }, { bloom: 0.5 });
        const first = bloom.strength;

        look.update({ dt: 9, flash: 0.3, intensity: 0.5 }, { bloom: 0.5 });

        expect(bloom.strength).toBe(first);
    });

    it('scales the bloom by 0.7 + 0.6 * intensity, within 0.7 and 1.3 times, and clamps intensity outside 0..1', () => {
        const { look, bloom } = create();
        settleFade(look);
        const at = (intensity: number) => {
            settle(look, { flash: 0, intensity }, { bloom: 1 });
            return bloom.strength;
        };

        expect(at(0)).toBeCloseTo(bloomBase * 0.7, 9);
        expect(at(0.5)).toBeCloseTo(bloomBase, 9);
        expect(at(1)).toBeCloseTo(bloomBase * 1.3, 9);
        expect(at(7)).toBeCloseTo(bloomBase * 1.3, 9);
        expect(at(-3)).toBeCloseTo(bloomBase * 0.7, 9);
        expect(at(NaN)).toBeCloseTo(bloomBase * 0.7, 9);
    });

    it('keeps the intensity term with reduced motion, since it is slow', () => {
        const { look, bloom } = create({ reducedMotion: true });
        settle(look, { flash: 1, intensity: 1 }, { bloom: 1 });
        expect(bloom.strength).toBeCloseTo(bloomBase * 1.3, 9);
    });

    describe('the step limiter (contract C2)', () => {
        it('exports the cap as the flash gain times the largest intensity factor, and keeps the flash cap', () => {
            expect(BLOOM_STEP_CAP).toBeCloseTo(bloomFlashGain * (INTENSITY_BLOOM_BASE + INTENSITY_BLOOM_GAIN), 12);
            expect(bloomFlashGain).toBeLessThanOrEqual(0.25);
            expect(INTENSITY_BLOOM_BASE + INTENSITY_BLOOM_GAIN).toBeLessThanOrEqual(1.3);
        });

        it('never moves the strength by more than the cap in a frame, up or down', () => {
            const { look, bloom } = create({ reducedMotion: true });
            let previous = bloom.strength;
            const frames = [1, 0, 1, 0.5, 0, 1];
            for (const intensity of frames) {
                look.update({ dt: 0.016, flash: 1, intensity }, { bloom: 1 });
                expect(Math.abs(bloom.strength - previous)).toBeLessThanOrEqual(BLOOM_STEP_CAP + 1e-12);
                previous = bloom.strength;
            }
            // A jump from nothing to the full target takes several frames and ends on the target.
            expect(bloom.strength).toBeLessThan(bloomBase * 1.3);
            settle(look, { flash: 1, intensity: 1 }, { bloom: 1 });
            expect(bloom.strength).toBeCloseTo(bloomBase * 1.3, 9);
        });

        it("passes today's flash response through unchanged: a full flash is one step at most", () => {
            const { look, bloom } = create();
            settleFade(look);
            settle(look, { flash: 0, intensity: 1 }, { bloom: 1 });
            const rest = bloom.strength;

            look.update({ dt: 0, flash: 1, intensity: 1 }, { bloom: 1 });

            expect(bloom.strength - rest).toBeCloseTo(bloomFlashGain * 1.3, 9);
            expect(bloom.strength - rest).toBeLessThanOrEqual(BLOOM_STEP_CAP + 1e-12);
        });
    });

    describe('the tier (contract C3)', () => {
        it('multiplies the bloom by the tier bloomStrength', () => {
            const { look, bloom } = create();
            settleFade(look);
            settle(look, { flash: 0, intensity: 0.5 }, { bloom: 1 });
            const full = bloom.strength;

            const original = spinningVortexTierEffects.medium.bloomStrength;
            (spinningVortexTierEffects.medium as { bloomStrength: number }).bloomStrength = 0.5;
            try {
                look.setTier('medium');
                settle(look, { flash: 0, intensity: 0.5 }, { bloom: 1 });
                expect(bloom.strength).toBeCloseTo(full * 0.5, 9);
            } finally {
                (spinningVortexTierEffects.medium as { bloomStrength: number }).bloomStrength = original;
            }
        });
    });

    it('a Bloom of 0 turns the pass off and render only writes the gamma pass to the bound target', () => {
        const { look, bloom, renderer } = create();
        look.update({ dt: 0, flash: 1, intensity: 0.5 }, { bloom: 0 });

        look.render();

        expect(bloom.enabled).toBe(false);
        expect(bloom.render).not.toHaveBeenCalled();
        expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(CANVAS);
        // The dust into the target, then the output pass.
        expect(renderer.render).toHaveBeenCalledTimes(2);
    });

    it('render blooms into the target, then draws to the previously bound target', () => {
        const { look, bloom, renderer } = create();
        settleFade(look);
        look.update({ dt: 0.02, flash: 0, intensity: 0.5 }, { bloom: 0.6 });

        look.render();

        expect(bloom.render).toHaveBeenCalledWith(renderer, null, look.target, 0.02, false);
        expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(CANVAS);
        // The dust into the target, then the output pass.
        expect(renderer.render).toHaveBeenCalledTimes(2);
    });

    it('resize resizes the target and the bloom, and does nothing for an unchanged size', () => {
        const { look, bloom } = create();
        bloom.setSize.mockClear();

        look.resize(640, 360);
        expect(bloom.setSize).not.toHaveBeenCalled();
        look.resize(320.4, 180);

        expect(look.target.width).toBe(320);
        expect(look.target.height).toBe(180);
        expect(bloom.setSize).toHaveBeenCalledWith(320, 180);
    });

    it('turns the bloom off below the minimum side, and back on after a resize up', () => {
        const { look, bloom } = create({ width: 16, height: 16 });
        settleFade(look);
        look.update({ dt: 0, flash: 0, intensity: 0.5 }, { bloom: 1 });
        expect(bloom.enabled).toBe(false);

        look.resize(640, 360);
        look.update({ dt: 0, flash: 0, intensity: 0.5 }, { bloom: 1 });
        expect(bloom.enabled).toBe(true);

        look.resize(16, 360);
        expect(bloom.enabled).toBe(false);
    });

    it('sets the host HDR material in the constructor, from the material it was given', () => {
        const { host, material } = create();

        expect(host.setHdrMaterial).toHaveBeenCalledTimes(1);
        expect(host.setHdrMaterial).toHaveBeenCalledWith(material);
    });

    describe('the fade', () => {
        it('starts at 0: the first update renders at 0 whatever dt it carries, on the march and the output', () => {
            const { look, material } = create();

            look.update({ dt: 5, flash: 0, intensity: 0.5 }, { bloom: 1 });

            expect(look.enhance).toBe(0);
            expect(material.uniforms.uEnhance.value).toBe(0);
            expect(outputUniforms(look).uEnhance.value).toBe(0);
        });

        it('rises linearly, never backwards, and reaches 1 after fadeSeconds', () => {
            const { look, material } = create();
            look.update({ dt: 0.016, flash: 0, intensity: 0.5 }, { bloom: 1 });
            const seen: number[] = [];

            for (let elapsed = 0; elapsed < spinningVortexEnhancedConfig.fadeSeconds - 0.05; elapsed += 0.05) {
                look.update({ dt: 0.05, flash: 0, intensity: 0.5 }, { bloom: 1 });
                seen.push(look.enhance);
            }
            expect(look.enhance).toBeLessThan(1);
            expect(seen.every((value, index) => index === 0 || value > seen[index - 1])).toBe(true);
            expect(seen[0]).toBeCloseTo(0.05 / spinningVortexEnhancedConfig.fadeSeconds, 9);

            look.update({ dt: 0.1, flash: 0, intensity: 0.5 }, { bloom: 1 });
            expect(look.enhance).toBe(1);
            expect(material.uniforms.uEnhance.value).toBe(1);
            expect(outputUniforms(look).uEnhance.value).toBe(1);
            look.update({ dt: 1, flash: 0, intensity: 0.5 }, { bloom: 1 });
            expect(look.enhance).toBe(1);
        });

        it('ignores a negative dt', () => {
            const { look } = create();
            look.update({ dt: 0, flash: 0, intensity: 0.5 }, { bloom: 1 });
            look.update({ dt: 0.1, flash: 0, intensity: 0.5 }, { bloom: 1 });
            const before = look.enhance;

            look.update({ dt: -1, flash: 0, intensity: 0.5 }, { bloom: 1 });

            expect(look.enhance).toBe(before);
        });

        it('snaps to 1 from the first frame under reduced motion', () => {
            const { look, material } = create({ reducedMotion: true });

            look.update({ dt: 0, flash: 0, intensity: 0.5 }, { bloom: 1 });

            expect(look.enhance).toBe(1);
            expect(material.uniforms.uEnhance.value).toBe(1);
        });

        it('scales the bloom strength with the fade and with the flash only', () => {
            const { look, bloom } = create();
            look.update({ dt: 0, flash: 0, intensity: 0.5 }, { bloom: 1 });
            expect(bloom.strength).toBe(0);
            expect(bloom.enabled).toBe(false);

            look.update({ dt: 0.3, flash: 0, intensity: 0.5 }, { bloom: 1 });
            expect(look.enhance).toBeCloseTo(0.5, 9);
            expect(bloom.strength).toBeCloseTo(0.5 * bloomBase, 9);
            expect(bloom.enabled).toBe(true);
            look.update({ dt: 0, flash: 1, intensity: 0.5 }, { bloom: 1 });
            expect(bloom.strength).toBeCloseTo(0.5 * (bloomBase + bloomFlashGain), 9);
        });

        it('gives the output pass the exposure from the config and never touches the renderer tone mapping', () => {
            const { look, renderer } = create();

            expect(outputUniforms(look).uExposure.value).toBe(spinningVortexEnhancedConfig.exposure);
            look.update({ dt: 0.1, flash: 0, intensity: 0.5 }, { bloom: 1 });
            look.render();
            expect('toneMapping' in renderer).toBe(false);
        });
    });

    it('dispose frees exactly the target, bloom, output material, geometry and march material, once each, after the host lets go', () => {
        const { look, host, material, bloom, order } = create();
        order.length = 0;
        host.setHdrMaterial.mockClear();

        look.dispose();

        expect(order).toEqual(['host:unset', 'material', 'bloom', 'target', 'output', 'geometry', 'dust']);
        expect(host.setHdrMaterial).toHaveBeenCalledWith(undefined);
        expect(material.dispose).toHaveBeenCalledTimes(1);
        expect(bloom.dispose).toHaveBeenCalledTimes(1);
    });

    describe('the dust (contract C4, C6)', () => {
        const frame = { dt: 0.016, flash: 0, intensity: 0.5 };

        it("is built at DUST_MAX_COUNT on the material's own uniform objects", () => {
            const { dust, material } = create();
            const dustMaterial = (dust.scene.children[0] as unknown as { material: ShaderMaterial }).material;

            expect(dust.count).toBe(DUST_MAX_COUNT);
            for (const name of ['uTan', 'uRibTravel', 'uTimePhase', 'uIntensity', 'uSway']) {
                expect(dustMaterial.uniforms[name]).toBe(material.uniforms[name]);
            }
        });

        it('follows the tier table through setTier', () => {
            const { look, dust } = create();
            for (const tier of ['full', 'medium', 'low'] as const) {
                look.setTier(tier);
                look.update(frame, { bloom: 1 });
                expect(dust.count).toBe(spinningVortexTierEffects[tier].dustCount);
            }
            expect(spinningVortexTierEffects.full.dustCount).toBe(1200);
            expect(spinningVortexTierEffects.medium.dustCount).toBe(600);
            expect(spinningVortexTierEffects.low.dustCount).toBe(0);
        });

        it('sizes the motes from the target height, on construction and on resize', () => {
            const { look, dust } = create({ height: 720 });
            const scale = () =>
                (dust.scene.children[0] as unknown as { material: ShaderMaterial }).material.uniforms.uPointScale.value;
            expect(scale()).toBe(1);
            look.resize(640, 360);
            expect(scale()).toBe(0.5);
        });

        it('draws march, then dust into the target, then bloom, then the output, and skips the dust at count 0', () => {
            const { look, renderer, bloom, dust } = create();
            settleFade(look);
            look.update({ dt: 0.02, flash: 0, intensity: 0.5 }, { bloom: 0.6 });
            const calls: string[] = [];
            renderer.setRenderTarget.mockImplementation(
                (target: unknown) => void calls.push(target === look.target ? 'bind:target' : 'bind:other'),
            );
            renderer.render.mockImplementation(
                (scene: unknown) => void calls.push(scene === dust.scene ? 'dust' : 'output'),
            );
            bloom.render.mockImplementation(() => void calls.push('bloom'));

            look.render();
            expect(calls).toEqual(['bind:target', 'dust', 'bloom', 'bind:other', 'output']);
            expect(renderer.autoClear).toBe(true);

            calls.length = 0;
            look.setTier('low');
            look.update(frame, { bloom: 0.6 });
            look.render();
            expect(calls).toEqual(['bloom', 'bind:other', 'output']);
        });

        it('restores auto clear even when the dust draw throws', () => {
            const { look, renderer, dust } = create();
            settleFade(look);
            look.update({ dt: 0.02, flash: 0, intensity: 0.5 }, { bloom: 0.6 });
            renderer.render.mockImplementation((scene: unknown) => {
                if (scene === dust.scene) throw new Error('lost context');
            });

            expect(() => look.render()).toThrow('lost context');
            expect(renderer.autoClear).toBe(true);
        });

        it('fades the dust in with the look, so switching on never pops', () => {
            const { look, dust } = create();
            const fadeOf = () =>
                (dust.scene.children[0] as unknown as { material: ShaderMaterial }).material.uniforms.uFade.value;
            look.update({ dt: 0, flash: 0, intensity: 0 }, { bloom: 0.6 });
            expect(fadeOf()).toBe(0);
            look.update({ dt: spinningVortexEnhancedConfig.fadeSeconds / 2, flash: 0, intensity: 0 }, { bloom: 0.6 });
            expect(fadeOf()).toBeCloseTo(look.enhance, 6);
            expect(fadeOf()).toBeGreaterThan(0);
            expect(fadeOf()).toBeLessThan(1);
            settleFade(look);
            look.update({ dt: 0.02, flash: 0, intensity: 0 }, { bloom: 0.6 });
            expect(fadeOf()).toBe(1);
        });

        it('drifts at most a quarter as far under reduced motion', () => {
            const normal = create();
            const reduced = create({ reducedMotion: true });
            expect(reduced.dust.driftScale).toBeLessThanOrEqual(0.25 * normal.dust.driftScale);
        });
    });

    describe('the chromatic aberration (contract C2, C3, AC9)', () => {
        const frame = { dt: 0.016, flash: 1, intensity: 1 };
        const chromatic = (look: SpinningVortexEnhancedLook) => outputUniforms(look).uChromatic.value as number;

        it('is the tier strength once faded in, within CA_MAX_STRENGTH, and never reads the flash', () => {
            const { look } = create();
            settleFade(look);
            look.update(frame, { bloom: 1 });
            expect(chromatic(look)).toBe(spinningVortexTierEffects.full.caStrength);
            expect(chromatic(look)).toBeLessThanOrEqual(CA_MAX_STRENGTH);
            look.update({ ...frame, flash: 0 }, { bloom: 1 });
            expect(chromatic(look)).toBe(spinningVortexTierEffects.full.caStrength);
        });

        it('is 0 at fade 0 and rises with the fade', () => {
            const { look } = create();
            look.update({ dt: 5, flash: 0, intensity: 0.5 }, { bloom: 1 });
            expect(chromatic(look)).toBe(0);
            look.update({ dt: 0.3, flash: 0, intensity: 0.5 }, { bloom: 1 });
            expect(chromatic(look)).toBeCloseTo(0.5 * CA_MAX_STRENGTH, 12);
        });

        it('is 0 on medium and low', () => {
            const { look } = create();
            settleFade(look);
            for (const tier of ['medium', 'low'] as const) {
                look.setTier(tier);
                look.update(frame, { bloom: 1 });
                expect(chromatic(look)).toBe(0);
            }
        });

        it('is exactly 0 under reduced motion', () => {
            const { look } = create({ reducedMotion: true });
            look.update(frame, { bloom: 1 });
            expect(look.enhance).toBe(1);
            expect(chromatic(look)).toBe(0);
        });
    });

    it('dispose is idempotent', () => {
        const { look, host, order } = create();
        look.dispose();
        order.length = 0;
        host.setHdrMaterial.mockClear();

        look.dispose();

        expect(order).toEqual([]);
        expect(host.setHdrMaterial).not.toHaveBeenCalled();
    });
});

// The output pass's uniforms, which are private.
function outputUniforms(look: SpinningVortexEnhancedLook) {
    return (look as unknown as { outputMaterial: ShaderMaterial }).outputMaterial.uniforms;
}

// Runs the fade to its end, so a spec about the bloom starts from the fully enhanced look.
function settleFade(look: SpinningVortexEnhancedLook) {
    look.update({ dt: 0, flash: 0, intensity: 0.5 }, { bloom: 0 });
    look.update({ dt: FADED, flash: 0, intensity: 0.5 }, { bloom: 0 });
}

// Runs the same frame until the step limiter has let the bloom reach its target.
function settle(
    look: SpinningVortexEnhancedLook,
    frame: { flash: number; intensity: number },
    settings: { bloom: number },
) {
    for (let i = 0; i < 12; i++) look.update({ dt: 0, ...frame }, settings);
}
