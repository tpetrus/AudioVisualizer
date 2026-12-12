import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShaderMaterial } from 'three';
import { TEXTURE_PERIOD } from '../spinningVortexConfig';
import { ENHANCED_SHADING_MARKER, MARCH_FRAGMENT } from '../spinningVortexShaders';
import { spinningVortexEnhancedConfig } from './spinningVortexEnhancedConfig';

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

// PMREM and the room need a GPU too: the fake generator hands out a target of the real PMREM height.
const pmrem = vi.hoisted(() => ({
    targets: [] as { texture: object; height: number; dispose: ReturnType<typeof vi.fn> }[],
    generators: [] as { dispose: ReturnType<typeof vi.fn> }[],
    rooms: [] as { dispose: ReturnType<typeof vi.fn> }[],
    throwOnFromScene: false,
}));
vi.mock('three', async (importOriginal) => ({
    ...(await importOriginal<typeof import('three')>()),
    PMREMGenerator: class {
        dispose = vi.fn();
        constructor() {
            pmrem.generators.push(this);
        }
        fromScene(_room: unknown, sigma: number) {
            if (pmrem.throwOnFromScene) throw new Error('pmrem');
            expect(sigma).toBe(0.04);
            const target = { texture: { isEnv: true }, height: 1024, dispose: vi.fn() };
            pmrem.targets.push(target);
            return target;
        }
    },
}));
vi.mock('three/addons/environments/RoomEnvironment.js', () => ({
    RoomEnvironment: class {
        dispose = vi.fn();
        constructor() {
            pmrem.rooms.push(this);
        }
    },
}));

import { createSpinningVortexEnhanced } from './createSpinningVortexEnhanced';
import { SpinningVortexEnhancedLook } from './SpinningVortexEnhancedLook';

function fakeTextures() {
    return {
        stoneAlbedo: { anisotropy: 4 },
        stoneNormalRough: { anisotropy: 4 },
        iceDetail: { anisotropy: 4 },
        dispose: vi.fn(),
    };
}

interface Setup {
    maxAnisotropy?: number;
    extensions?: string[];
    linked?: boolean;
}

function setup({ maxAnisotropy = 16, extensions = ['EXT_color_buffer_float'], linked = true }: Setup = {}) {
    const textures = fakeTextures();
    const materials: ShaderMaterial[] = [];
    const material = { value: undefined as ShaderMaterial | undefined };
    const glProgram = {};
    const properties = { currentProgram: { program: glProgram } };
    const gl = { LINK_STATUS: 0x8b82, getProgramParameter: vi.fn(() => linked) };
    const renderer = {
        extensions: { has: (name: string) => extensions.includes(name) },
        capabilities: { getMaxAnisotropy: () => maxAnisotropy },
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
    const loadTextures = vi.fn(() => Promise.resolve(textures));
    const run = (signal: AbortSignal = new AbortController().signal, reducedMotion = false) =>
        createSpinningVortexEnhanced(
            signal,
            { renderer: renderer as never, host: host as never, reducedMotion },
            { loadTextures: loadTextures as never },
        );
    return { textures, materials, renderer, host, loadTextures, run, properties, gl, glProgram };
}

// Every GPU resource a failed or aborted build made must be freed exactly once.
function expectNothingLeaked(s: ReturnType<typeof setup>) {
    expect(s.textures.dispose).toHaveBeenCalledTimes(1);
    for (const target of pmrem.targets) expect(target.dispose).toHaveBeenCalledTimes(1);
    for (const material of s.materials) expect(material.dispose).toHaveBeenCalledTimes(1);
}

describe('createSpinningVortexEnhanced', () => {
    let warn: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
        pmrem.targets.length = 0;
        pmrem.generators.length = 0;
        pmrem.rooms.length = 0;
        pmrem.throwOnFromScene = false;
        warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => vi.restoreAllMocks());

    it('builds the look with the enhanced defines and every contract C3 uniform bound (AC3, AC4)', async () => {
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
        expect(defines).toEqual({
            ENHANCED_SURFACE: 1,
            ENVMAP_TYPE_CUBE_UV: 1,
            CUBEUV_TEXEL_WIDTH: 1 / (3 * Math.max(2 ** 8, 112)),
            CUBEUV_TEXEL_HEIGHT: 1 / 1024,
            CUBEUV_MAX_MIP: '8.0',
        });
        expect(uniforms.uStoneAlbedo.value).toBe(s.textures.stoneAlbedo);
        expect(uniforms.uStoneNormalRough.value).toBe(s.textures.stoneNormalRough);
        expect(uniforms.uIceDetail.value).toBe(s.textures.iceDetail);
        expect(uniforms.envMap.value).toBe(pmrem.targets[0].texture);
        expect(uniforms.uEnvIntensity.value).toBe(spinningVortexEnhancedConfig.envIntensity);
        expect(uniforms.uEnvIntensity.value).toBeGreaterThan(0);
        expect(uniforms.uSpecular.value).toBe(spinningVortexEnhancedConfig.specular);
        expect(uniforms.uSpecular.value).toBeGreaterThan(0);
        expect(uniforms.uTexScale.value).toBe(1 / TEXTURE_PERIOD);
        expect(uniforms.uEnhance.value).toBe(0);
        expect(uniforms.uPixelFootprint.value).toBe(0);
        expect(s.host.compileMarchMaterial).toHaveBeenCalledWith(s.materials[0]);
        // The look owns what was built, and the view is told to draw with the material.
        expect(s.host.setHdrMaterial).toHaveBeenCalledWith(s.materials[0]);
        expect(warn).not.toHaveBeenCalled();
        expect(s.textures.dispose).not.toHaveBeenCalled();
    });

    it('frees the room and the generator right away and keeps only the target', async () => {
        const s = setup();

        await s.run();

        expect(pmrem.rooms[0].dispose).toHaveBeenCalledTimes(1);
        expect(pmrem.generators[0].dispose).toHaveBeenCalledTimes(1);
        expect(pmrem.targets[0].dispose).not.toHaveBeenCalled();
    });

    it('clamps the anisotropy to what the device allows', async () => {
        const s = setup({ maxAnisotropy: 2 });

        await s.run();

        expect(s.textures.stoneAlbedo.anisotropy).toBe(2);
        expect(s.textures.stoneNormalRough.anisotropy).toBe(2);
        expect(s.textures.iceDetail.anisotropy).toBe(2);
    });

    it('keeps the anisotropy when the device allows more', async () => {
        const s = setup({ maxAnisotropy: 16 });

        await s.run();

        expect(s.textures.iceDetail.anisotropy).toBe(4);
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

        expect(s.loadTextures).not.toHaveBeenCalled();
        expect(s.host.createMarchMaterial).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it('accepts the half-float extension alone', async () => {
        const s = setup({ extensions: ['EXT_color_buffer_half_float'] });

        expect(await s.run()).not.toBeNull();
    });

    it('a texture failure resolves null with one warning and nothing built', async () => {
        const s = setup();
        s.loadTextures.mockRejectedValueOnce(new Error('404') as never);

        expect(await s.run()).toBeNull();

        expect(warn).toHaveBeenCalledTimes(1);
        expect(s.host.createMarchMaterial).not.toHaveBeenCalled();
        expect(pmrem.targets).toHaveLength(0);
    });

    it('a failure while building the environment frees the textures', async () => {
        const s = setup();
        pmrem.throwOnFromScene = true;

        expect(await s.run()).toBeNull();

        expect(s.textures.dispose).toHaveBeenCalledTimes(1);
        // The generator and the room are freed even though the render threw.
        expect(pmrem.generators[0].dispose).toHaveBeenCalledTimes(1);
        expect(pmrem.rooms[0].dispose).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledTimes(1);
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

    it('a failure to create the material (a missing marker, say) frees the target and the textures', async () => {
        const s = setup();
        s.host.createMarchMaterial.mockImplementationOnce(() => {
            throw new Error('boom');
        });

        expect(await s.run()).toBeNull();

        expect(s.textures.dispose).toHaveBeenCalledTimes(1);
        expect(pmrem.targets[0].dispose).toHaveBeenCalledTimes(1);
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
        it('before the textures arrive: null, textures freed, no warning', async () => {
            const s = setup();
            const controller = new AbortController();
            s.loadTextures.mockImplementationOnce((() => {
                controller.abort();
                return Promise.resolve(s.textures);
            }) as never);

            expect(await s.run(controller.signal)).toBeNull();

            expect(s.textures.dispose).toHaveBeenCalledTimes(1);
            expect(s.host.createMarchMaterial).not.toHaveBeenCalled();
            expect(warn).not.toHaveBeenCalled();
        });

        it('while the textures resolve: the PMREM environment and the material are never built, nothing leaks', async () => {
            const s = setup();
            const controller = new AbortController();
            s.loadTextures.mockImplementationOnce((() => {
                controller.abort();
                return Promise.resolve(s.textures);
            }) as never);

            expect(await s.run(controller.signal)).toBeNull();

            expect(pmrem.generators).toHaveLength(0);
            expect(pmrem.rooms).toHaveLength(0);
            expect(pmrem.targets).toHaveLength(0);
            expect(s.host.createMarchMaterial).not.toHaveBeenCalled();
            expect(s.host.compileMarchMaterial).not.toHaveBeenCalled();
            expectNothingLeaked(s);
        });

        it('when the texture load rejects after an abort: null and no warning', async () => {
            const s = setup();
            const controller = new AbortController();
            s.loadTextures.mockImplementationOnce((() => {
                controller.abort();
                return Promise.reject(new DOMException('aborted', 'AbortError'));
            }) as never);

            expect(await s.run(controller.signal)).toBeNull();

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
