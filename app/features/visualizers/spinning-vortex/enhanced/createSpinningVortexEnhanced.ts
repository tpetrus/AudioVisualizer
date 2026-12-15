// The lazy chunk's entry point. Import this module only through loadSpinningVortexEnhanced: it pulls in the textures
// (the ?url images), the PMREM room and the bloom addon, none of which the basic look may ship.
import { PMREMGenerator, type ShaderMaterial, type WebGLRenderTarget, type WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MARCH_FRAGMENT } from '../spinningVortexShaders';
import { TEXTURE_PERIOD } from '../spinningVortexConfig';
import { SpinningVortexEnhancedLook, halfFloatRenderable } from './SpinningVortexEnhancedLook';
import { spinningVortexEnhancedConfig } from './spinningVortexEnhancedConfig';
import { cubeUvDefines, injectEnhancedSurface } from './spinningVortexEnhancedShader';
import type {
    SpinningVortexEnhancedLoadOptions,
    SpinningVortexEnhancedLookApi,
    SpinningVortexTextures,
} from './spinningVortexEnhancedTypes';
import { loadSpinningVortexTextures } from './spinningVortexTextures';

// Injected by tests, so they decide whether and when the images arrive.
export interface CreateSpinningVortexEnhancedDeps {
    loadTextures?: (signal: AbortSignal) => Promise<SpinningVortexTextures>;
}

// The part of three's per-material bookkeeping the program check reads: the WebGLProgram wrapper and its GL program.
interface MaterialProperties {
    currentProgram?: { program: WebGLProgram };
}

// The sigma of the room's blur, as cubes uses it: a little softening so the panels do not alias in the reflection.
const ROOM_BLUR_SIGMA = 0.04;

// A studio-style room as the nave's ambient and reflection light, rendered once into a PMREM target. The room, and the
// generator that rendered it, are freed at once; only the target stays.
function createEnvironment(renderer: WebGLRenderer): WebGLRenderTarget {
    const room = new RoomEnvironment();
    const generator = new PMREMGenerator(renderer);
    try {
        return generator.fromScene(room, ROOM_BLUR_SIGMA);
    } finally {
        generator.dispose();
        room.dispose();
    }
}

// Builds the enhanced look, or resolves null. Every await is followed by an abort check, and any failure or abort frees
// everything built so far, newest first. Only a failure that is not an abort warns.
export async function createSpinningVortexEnhanced(
    signal: AbortSignal,
    { renderer, host, reducedMotion }: SpinningVortexEnhancedLoadOptions,
    { loadTextures = loadSpinningVortexTextures }: CreateSpinningVortexEnhancedDeps = {},
): Promise<SpinningVortexEnhancedLookApi | null> {
    let textures: SpinningVortexTextures | undefined;
    let envTarget: WebGLRenderTarget | undefined;
    let material: ShaderMaterial | undefined;
    const cleanup = () => {
        material?.dispose();
        envTarget?.dispose();
        textures?.dispose();
    };
    const fail = (error: unknown): null => {
        cleanup();
        if (!signal.aborted) console.warn('Enhanced Spinning Vortex could not be built, using the basic look.', error);
        return null;
    };

    // A half-float target that cannot be rendered into would give black frames.
    if (!halfFloatRenderable(renderer)) return fail(new Error('Half-float color targets are not renderable.'));

    try {
        textures = await loadTextures(signal);
        if (signal.aborted) return fail(undefined);
        // The textures ask for anisotropy 4; a device that allows less must not be asked for more.
        const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
        for (const texture of [textures.stoneAlbedo, textures.stoneNormalRough, textures.iceDetail]) {
            texture.anisotropy = Math.min(texture.anisotropy, maxAnisotropy);
        }

        envTarget = createEnvironment(renderer);
        material = host.createMarchMaterial(
            injectEnhancedSurface(MARCH_FRAGMENT),
            { ENHANCED_SURFACE: 1, ENVMAP_TYPE_CUBE_UV: 1, ...cubeUvDefines(envTarget.height) },
            {
                uStoneAlbedo: { value: textures.stoneAlbedo },
                uStoneNormalRough: { value: textures.stoneNormalRough },
                uIceDetail: { value: textures.iceDetail },
                envMap: { value: envTarget.texture },
                uEnvIntensity: { value: spinningVortexEnhancedConfig.envIntensity },
                uSpecular: { value: spinningVortexEnhancedConfig.specular },
                uTexScale: { value: 1 / TEXTURE_PERIOD },
                uEnhance: { value: 0 },
                uPixelFootprint: { value: 0 },
            },
        );

        // Compiling now, off the first enhanced frame, is what keeps the toggle from stalling the page.
        await host.compileMarchMaterial(material);
        if (signal.aborted) return fail(undefined);
        // three fills a program's `diagnostics` only on its first use, so right after compileAsync it is always empty.
        // The link status is asked of GL instead: compileAsync has waited for the compile, so this does not stall, and
        // a program that failed is never used, so three never logs its error to the console.
        const program = (renderer.properties.get(material) as MaterialProperties).currentProgram;
        const gl = renderer.getContext();
        if (!program || gl.getProgramParameter(program.program, gl.LINK_STATUS) !== true) {
            return fail(new Error('The enhanced march program did not compile.'));
        }

        const { width, height } = host.targetSize;
        return new SpinningVortexEnhancedLook({
            renderer,
            host,
            width,
            height,
            reducedMotion,
            material,
            textures,
            envTarget,
        });
    } catch (error) {
        return fail(error);
    }
}
