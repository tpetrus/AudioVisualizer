// Loads and configures the three generated stone and ice textures (contract C2). Import this module only from the lazy
// enhanced chunk: the `?url` imports below make the build emit the images, and standard mode must never fetch them.
import {
    LinearFilter,
    LinearMipmapLinearFilter,
    NoColorSpace,
    RepeatWrapping,
    SRGBColorSpace,
    TextureLoader,
    type Texture,
} from 'three';
import iceDetailUrl from './assets/ice-detail.webp?url';
import stoneAlbedoUrl from './assets/stone-albedo.webp?url';
import stoneNormalRoughUrl from './assets/stone-normal-rough.webp?url';
import type { SpinningVortexTextures } from './spinningVortexEnhancedTypes';

export const SPINNING_VORTEX_TEXTURE_URLS = {
    stoneAlbedo: stoneAlbedoUrl,
    stoneNormalRough: stoneNormalRoughUrl,
    iceDetail: iceDetailUrl,
} as const;

const ANISOTROPY = 4;

function createAbortError(): DOMException {
    return new DOMException('Loading the spinning vortex textures was aborted.', 'AbortError');
}

// The stone and ice are sampled across a large, repeating surface, so every map tiles and is mipmapped to avoid shimmer
// at grazing angles. Only the albedo is color data; the other two hold vectors and masks, which must not be decoded.
function configure(texture: Texture, colorSpace: string): Texture {
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.anisotropy = ANISOTROPY;
    texture.colorSpace = colorSpace;
    texture.needsUpdate = true;
    return texture;
}

export async function loadSpinningVortexTextures(
    signal: AbortSignal,
    loader: (url: string) => Promise<Texture> = (url) => new TextureLoader().loadAsync(url),
): Promise<SpinningVortexTextures> {
    if (signal.aborted) throw createAbortError();
    const results = await Promise.allSettled([
        loader(SPINNING_VORTEX_TEXTURE_URLS.stoneAlbedo),
        loader(SPINNING_VORTEX_TEXTURE_URLS.stoneNormalRough),
        loader(SPINNING_VORTEX_TEXTURE_URLS.iceDetail),
    ]);
    // Wait for every load to settle before deciding, so a failure or an abort can still free the textures that arrived.
    const loaded: Texture[] = [];
    let failure: { reason: unknown } | null = null;
    for (const result of results) {
        if (result.status === 'fulfilled') loaded.push(result.value);
        else failure ??= { reason: result.reason };
    }
    if (failure !== null || signal.aborted) {
        for (const texture of loaded) texture.dispose();
        throw failure !== null ? failure.reason : createAbortError();
    }
    const [stoneAlbedo, stoneNormalRough, iceDetail] = loaded;
    configure(stoneAlbedo, SRGBColorSpace);
    configure(stoneNormalRough, NoColorSpace);
    configure(iceDetail, NoColorSpace);
    let disposed = false;
    return {
        stoneAlbedo,
        stoneNormalRough,
        iceDetail,
        dispose() {
            if (disposed) return;
            disposed = true;
            stoneAlbedo.dispose();
            stoneNormalRough.dispose();
            iceDetail.dispose();
        },
    };
}
