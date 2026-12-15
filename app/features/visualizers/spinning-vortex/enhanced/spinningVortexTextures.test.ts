import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    LinearFilter,
    LinearMipmapLinearFilter,
    NoColorSpace,
    RepeatWrapping,
    SRGBColorSpace,
    Texture,
    TextureLoader,
} from 'three';
import { SPINNING_VORTEX_TEXTURE_URLS, loadSpinningVortexTextures } from './spinningVortexTextures';

function fakeLoader() {
    const textures = new Map<string, Texture>();
    const loader = vi.fn(async (url: string) => {
        const texture = new Texture();
        vi.spyOn(texture, 'dispose');
        textures.set(url, texture);
        return texture;
    });
    return { loader, textures };
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('loadSpinningVortexTextures', () => {
    it('resolves configured textures', async () => {
        const { loader, textures } = fakeLoader();
        const result = await loadSpinningVortexTextures(new AbortController().signal, loader);
        expect(loader).toHaveBeenCalledTimes(3);
        expect(result.stoneAlbedo).toBe(textures.get(SPINNING_VORTEX_TEXTURE_URLS.stoneAlbedo));
        expect(result.stoneNormalRough).toBe(textures.get(SPINNING_VORTEX_TEXTURE_URLS.stoneNormalRough));
        expect(result.iceDetail).toBe(textures.get(SPINNING_VORTEX_TEXTURE_URLS.iceDetail));
        for (const texture of [result.stoneAlbedo, result.stoneNormalRough, result.iceDetail]) {
            expect(texture.wrapS).toBe(RepeatWrapping);
            expect(texture.wrapT).toBe(RepeatWrapping);
            expect(texture.generateMipmaps).toBe(true);
            expect(texture.minFilter).toBe(LinearMipmapLinearFilter);
            expect(texture.magFilter).toBe(LinearFilter);
            expect(texture.anisotropy).toBe(4);
            expect(texture.version).toBeGreaterThan(0);
        }
        expect(result.stoneAlbedo.colorSpace).toBe(SRGBColorSpace);
        expect(result.stoneNormalRough.colorSpace).toBe(NoColorSpace);
        expect(result.iceDetail.colorSpace).toBe(NoColorSpace);
    });

    it('disposes the textures that loaded and rejects with the error when one fails', async () => {
        const { loader, textures } = fakeLoader();
        const error = new Error('boom');
        loader.mockImplementation(async (url: string) => {
            if (url === SPINNING_VORTEX_TEXTURE_URLS.iceDetail) throw error;
            const texture = new Texture();
            vi.spyOn(texture, 'dispose');
            textures.set(url, texture);
            return texture;
        });
        await expect(loadSpinningVortexTextures(new AbortController().signal, loader)).rejects.toBe(error);
        expect(textures.size).toBe(2);
        for (const texture of textures.values()) expect(texture.dispose).toHaveBeenCalledTimes(1);
    });

    it('rejects without loading when already aborted', async () => {
        const { loader } = fakeLoader();
        const controller = new AbortController();
        controller.abort();
        await expect(loadSpinningVortexTextures(controller.signal, loader)).rejects.toMatchObject({
            name: 'AbortError',
        });
        expect(loader).not.toHaveBeenCalled();
    });

    it('disposes everything and rejects with AbortError when aborted during the load', async () => {
        const { loader, textures } = fakeLoader();
        const controller = new AbortController();
        const pending = loadSpinningVortexTextures(controller.signal, loader);
        controller.abort();
        await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
        expect(textures.size).toBe(3);
        for (const texture of textures.values()) expect(texture.dispose).toHaveBeenCalledTimes(1);
    });

    it('disposes each texture once however often dispose is called', async () => {
        const { loader, textures } = fakeLoader();
        const result = await loadSpinningVortexTextures(new AbortController().signal, loader);
        result.dispose();
        result.dispose();
        for (const texture of textures.values()) expect(texture.dispose).toHaveBeenCalledTimes(1);
    });

    it('uses the three.js TextureLoader by default', async () => {
        const spy = vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new Texture());
        const result = await loadSpinningVortexTextures(new AbortController().signal);
        expect(spy.mock.calls.map(([url]) => url).sort()).toEqual(Object.values(SPINNING_VORTEX_TEXTURE_URLS).sort());
        result.dispose();
    });
});

describe('SPINNING_VORTEX_TEXTURE_URLS', () => {
    it('are distinct webp urls', () => {
        const urls = Object.values(SPINNING_VORTEX_TEXTURE_URLS);
        expect(new Set(urls).size).toBe(3);
        for (const url of urls) expect(url).toMatch(/\.webp$/);
    });
});
