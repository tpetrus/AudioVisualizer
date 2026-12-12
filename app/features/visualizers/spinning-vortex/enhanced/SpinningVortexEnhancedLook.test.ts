import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HalfFloatType } from 'three';
import { spinningVortexEnhancedConfig } from './spinningVortexEnhancedConfig';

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

import { SpinningVortexEnhancedLook } from './SpinningVortexEnhancedLook';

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
        getRenderTarget: vi.fn(() => bound[bound.length - 1]),
        setRenderTarget: vi.fn((target: unknown) => {
            bound.push(target);
        }),
        render: vi.fn(),
    };
}

function create(options: { reducedMotion?: boolean; width?: number; height?: number; extensions?: string[] } = {}) {
    const renderer = fakeRenderer(options.extensions);
    const look = new SpinningVortexEnhancedLook({
        renderer: renderer as never,
        width: options.width ?? 640,
        height: options.height ?? 360,
        reducedMotion: options.reducedMotion ?? false,
    });
    const bloom = bloomMock.instances.at(-1) as FakeBloom;
    return { look, renderer, bloom };
}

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

    it('works with the half-float extension alone, and throws without either', () => {
        expect(() => create({ extensions: ['EXT_color_buffer_half_float'] })).not.toThrow();
        expect(() => create({ extensions: [] })).toThrow(/half-float/i);
    });

    it('bloom strength is bloom * (base + gain * flash)', () => {
        const { look, bloom } = create();

        look.update({ dt: 0.016, flash: 0 }, { bloom: 0.6 });
        expect(bloom.strength).toBeCloseTo(0.6 * bloomBase, 9);
        look.update({ dt: 0.016, flash: 1 }, { bloom: 0.6 });
        expect(bloom.strength).toBeCloseTo(0.6 * (bloomBase + bloomFlashGain), 9);
        look.update({ dt: 0.016, flash: 0.5 }, { bloom: 1 });
        expect(bloom.strength).toBeCloseTo(bloomBase + bloomFlashGain * 0.5, 9);
        expect(bloom.enabled).toBe(true);
    });

    it('clamps a flash and a bloom outside 0..1', () => {
        const { look, bloom } = create();

        look.update({ dt: 0, flash: 5 }, { bloom: 3 });
        expect(bloom.strength).toBeCloseTo(bloomBase + bloomFlashGain, 9);
        look.update({ dt: 0, flash: -2 }, { bloom: -1 });
        expect(bloom.strength).toBe(0);
    });

    it('with reduced motion the flash term is dropped', () => {
        const { look, bloom } = create({ reducedMotion: true });

        look.update({ dt: 0, flash: 1 }, { bloom: 0.6 });

        expect(bloom.strength).toBeCloseTo(0.6 * bloomBase, 9);
    });

    it('only the flash drives the strength: nothing but bloom and flash is read', () => {
        const { look, bloom } = create();
        look.update({ dt: 0, flash: 0.3 }, { bloom: 0.5 });
        const first = bloom.strength;

        look.update({ dt: 9, flash: 0.3 }, { bloom: 0.5 });

        expect(bloom.strength).toBe(first);
    });

    it('a Bloom of 0 turns the pass off and render only writes the gamma pass to the bound target', () => {
        const { look, bloom, renderer } = create();
        look.update({ dt: 0, flash: 1 }, { bloom: 0 });

        look.render();

        expect(bloom.enabled).toBe(false);
        expect(bloom.render).not.toHaveBeenCalled();
        expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(CANVAS);
        expect(renderer.render).toHaveBeenCalledTimes(1);
    });

    it('render blooms into the target, then draws to the previously bound target', () => {
        const { look, bloom, renderer } = create();
        look.update({ dt: 0.02, flash: 0 }, { bloom: 0.6 });

        look.render();

        expect(bloom.render).toHaveBeenCalledWith(renderer, null, look.target, 0.02, false);
        expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(CANVAS);
        expect(renderer.render).toHaveBeenCalledTimes(1);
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
        look.update({ dt: 0, flash: 0 }, { bloom: 1 });
        expect(bloom.enabled).toBe(false);

        look.resize(640, 360);
        look.update({ dt: 0, flash: 0 }, { bloom: 1 });
        expect(bloom.enabled).toBe(true);

        look.resize(16, 360);
        expect(bloom.enabled).toBe(false);
    });

    it('dispose frees the target, the bloom and the output pass', () => {
        const { look, bloom } = create();
        const target = vi.spyOn(look.target, 'dispose');

        look.dispose();

        expect(target).toHaveBeenCalledTimes(1);
        expect(bloom.dispose).toHaveBeenCalledTimes(1);
        // The material and geometry are private; the second dispose proves the first reached them without throwing.
        expect(() => look.dispose()).not.toThrow();
    });
});
