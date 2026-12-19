import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShaderMaterial } from 'three';
import { ENHANCED_SHADING_MARKER, MARCH_FRAGMENT } from '../spinningVortexShaders';

// The bloom pass needs a GPU only to render; the look is built here for real, apart from it.
vi.mock('three/addons/postprocessing/UnrealBloomPass.js', () => ({
    UnrealBloomPass: class {
        enabled = false;
        strength = 0;
        setSize = vi.fn();
        render = vi.fn();
        dispose = vi.fn();
    },
}));

import { createSpinningVortexEnhanced } from './createSpinningVortexEnhanced';
import { SpinningVortexEnhancedLook } from './SpinningVortexEnhancedLook';

interface Setup {
    extensions?: string[];
    linked?: boolean;
}

function setup({ extensions = ['EXT_color_buffer_float'], linked = true }: Setup = {}) {
    const materials: ShaderMaterial[] = [];
    const material = { value: undefined as ShaderMaterial | undefined };
    const glProgram = {};
    const properties = { currentProgram: { program: glProgram } };
    const gl = { LINK_STATUS: 0x8b82, getProgramParameter: vi.fn(() => linked) };
    const renderer = {
        extensions: { has: (name: string) => extensions.includes(name) },
        properties: { get: vi.fn(() => properties) },
        getContext: () => gl,
        getRenderTarget: vi.fn(() => null),
        setRenderTarget: vi.fn(),
        render: vi.fn(),
    };
    const host = {
        targetSize: { width: 320, height: 180 },
        createMarchMaterial: vi.fn(
            (fragmentShader: string, defines: Record<string, unknown>, extra: Record<string, { value: unknown }>) => {
                const created = new ShaderMaterial({
                    fragmentShader,
                    defines: defines as never,
                    uniforms: { uTan: { value: { y: 0.7 } }, ...extra },
                });
                vi.spyOn(created, 'dispose');
                materials.push(created);
                material.value = created;
                return created;
            },
        ),
        compileMarchMaterial: vi.fn(() => Promise.resolve()),
        setHdrMaterial: vi.fn(),
    };
    const run = (signal: AbortSignal = new AbortController().signal, reducedMotion = false) =>
        createSpinningVortexEnhanced(signal, { renderer: renderer as never, host: host as never, reducedMotion });
    return { materials, renderer, host, run, properties, gl, glProgram };
}

// Every GPU resource a failed or aborted build made must be freed exactly once.
function expectNothingLeaked(s: ReturnType<typeof setup>) {
    for (const material of s.materials) expect(material.dispose).toHaveBeenCalledTimes(1);
}

describe('createSpinningVortexEnhanced', () => {
    let warn: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
        warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => vi.restoreAllMocks());

    it('builds the look with the enhanced define and only the fade uniform: no texture, no environment (AC4)', async () => {
        const s = setup();

        const look = await s.run();

        expect(look).toBeInstanceOf(SpinningVortexEnhancedLook);
        const [fragment, defines, uniforms] = s.host.createMarchMaterial.mock.calls[0] as unknown as [
            string,
            Record<string, unknown>,
            Record<string, { value: unknown }>,
        ];
        expect(fragment).not.toContain(ENHANCED_SHADING_MARKER);
        expect(fragment).not.toBe(MARCH_FRAGMENT);
        expect(fragment).toContain('#ifdef ENHANCED_SURFACE');
        expect(fragment).not.toMatch(/sampler2D|textureLod|textureCubeUV|cube_uv_reflection_fragment/);
        expect(defines).toEqual({ ENHANCED_SURFACE: 1 });
        expect(Object.keys(uniforms)).toEqual(['uEnhance']);
        expect(uniforms.uEnhance.value).toBe(0);
        expect(s.host.compileMarchMaterial).toHaveBeenCalledWith(s.materials[0]);
        // The look owns what was built, and the view is told to draw with the material.
        expect(s.host.setHdrMaterial).toHaveBeenCalledWith(s.materials[0]);
        expect(warn).not.toHaveBeenCalled();
        expect(s.materials[0].dispose).not.toHaveBeenCalled();
    });

    it('the look it builds owns exactly the material, target, bloom, output material and geometry, and frees them', async () => {
        const s = setup();
        const look = (await s.run()) as SpinningVortexEnhancedLook;
        const owned = look as unknown as {
            target: { dispose(): void };
            bloom: { dispose(): void };
            outputMaterial: { dispose(): void };
            geometry: { dispose(): void };
        };
        const spies = [owned.target, owned.bloom, owned.outputMaterial, owned.geometry].map((resource) =>
            vi.spyOn(resource, 'dispose'),
        );

        look.dispose();
        look.dispose();

        for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
        expect(s.materials).toHaveLength(1);
        expect(s.materials[0].dispose).toHaveBeenCalledTimes(1);
        expect(s.host.setHdrMaterial).toHaveBeenLastCalledWith(undefined);
    });

    it('passes reduced motion on, so the look is faded in from the first frame', async () => {
        const s = setup();

        const look = await s.run(new AbortController().signal, true);
        look!.update({ dt: 0, flash: 0, intensity: 0.5 }, { bloom: 0 });

        expect((look as SpinningVortexEnhancedLook).enhance).toBe(1);
    });

    it('resolves null with a warning, and builds nothing, without a renderable half-float target', async () => {
        const s = setup({ extensions: [] });

        expect(await s.run()).toBeNull();

        expect(s.host.createMarchMaterial).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it('accepts the half-float extension alone', async () => {
        const s = setup({ extensions: ['EXT_color_buffer_half_float'] });

        expect(await s.run()).not.toBeNull();
    });

    it('a program that did not link resolves null and frees everything (AC10)', async () => {
        const s = setup({ linked: false });

        expect(await s.run()).toBeNull();

        expectNothingLeaked(s);
        expect(s.host.setHdrMaterial).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it('a missing program resolves null and frees everything', async () => {
        const s = setup();
        s.properties.currentProgram = undefined as never;

        expect(await s.run()).toBeNull();

        expectNothingLeaked(s);
    });

    it('asks GL for the link status of the material program', async () => {
        const s = setup();

        expect(await s.run()).not.toBeNull();
        expect(s.gl.getProgramParameter).toHaveBeenCalledWith(s.glProgram, s.gl.LINK_STATUS);
    });

    it('a compile that rejects resolves null and frees everything', async () => {
        const s = setup();
        s.host.compileMarchMaterial.mockRejectedValueOnce(new Error('link'));

        expect(await s.run()).toBeNull();

        expectNothingLeaked(s);
    });

    it('a failure to create the material (a missing marker, say) resolves null with one warning and builds nothing', async () => {
        const s = setup();
        s.host.createMarchMaterial.mockImplementationOnce(() => {
            throw new Error('boom');
        });

        expect(await s.run()).toBeNull();

        expect(warn).toHaveBeenCalledTimes(1);
        expect(s.host.compileMarchMaterial).not.toHaveBeenCalled();
    });

    it('a look that cannot be constructed frees everything', async () => {
        const s = setup();
        const gl = s.renderer.extensions;
        // The half-float check passes at the entry and fails inside the constructor.
        let calls = 0;
        gl.has = () => ++calls <= 1;

        expect(await s.run()).toBeNull();

        expectNothingLeaked(s);
    });

    describe('abort', () => {
        it('before anything is built: null, nothing created, no warning', async () => {
            const s = setup();
            const controller = new AbortController();
            controller.abort();

            expect(await s.run(controller.signal)).toBeNull();

            expect(s.host.createMarchMaterial).not.toHaveBeenCalled();
            expect(s.host.compileMarchMaterial).not.toHaveBeenCalled();
            expect(warn).not.toHaveBeenCalled();
        });

        it('during the compile: null, everything freed, no warning', async () => {
            const s = setup();
            const controller = new AbortController();
            s.host.compileMarchMaterial.mockImplementationOnce(() => {
                controller.abort();
                return Promise.resolve();
            });

            expect(await s.run(controller.signal)).toBeNull();

            expectNothingLeaked(s);
            expect(s.host.setHdrMaterial).not.toHaveBeenCalled();
            expect(warn).not.toHaveBeenCalled();
        });
    });
});
