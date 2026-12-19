// The lazy chunk's entry point. Import this module only through loadSpinningVortexEnhanced: it pulls in the enhanced
// shader and the bloom addon, neither of which the basic look may ship.
import type { ShaderMaterial } from 'three';
import { MARCH_FRAGMENT } from '../spinningVortexShaders';
import { SpinningVortexEnhancedLook, halfFloatRenderable } from './SpinningVortexEnhancedLook';
import { injectEnhancedSurface } from './spinningVortexEnhancedShader';
import type { SpinningVortexEnhancedLoadOptions, SpinningVortexEnhancedLookApi } from './spinningVortexEnhancedTypes';

// The part of three's per-material bookkeeping the program check reads: the WebGLProgram wrapper and its GL program.
interface MaterialProperties {
    currentProgram?: { program: WebGLProgram };
}

// Builds the enhanced look, or resolves null. Every await is followed by an abort check, and any failure or abort frees
// everything built so far, newest first. Only a failure that is not an abort warns.
export async function createSpinningVortexEnhanced(
    signal: AbortSignal,
    { renderer, host, reducedMotion }: SpinningVortexEnhancedLoadOptions,
): Promise<SpinningVortexEnhancedLookApi | null> {
    let material: ShaderMaterial | undefined;
    const cleanup = () => {
        material?.dispose();
    };
    const fail = (error: unknown): null => {
        cleanup();
        if (!signal.aborted) console.warn('Enhanced Spinning Vortex could not be built, using the basic look.', error);
        return null;
    };

    // A half-float target that cannot be rendered into would give black frames.
    if (!halfFloatRenderable(renderer)) return fail(new Error('Half-float color targets are not renderable.'));

    if (signal.aborted) return fail(undefined);

    try {
        // The only uniform of its own is the fade, which the look drives; there are no textures and no environment to load,
        // so there is nothing to wait for before the program is built.
        material = host.createMarchMaterial(
            injectEnhancedSurface(MARCH_FRAGMENT),
            { ENHANCED_SURFACE: 1 },
            {
                uEnhance: { value: 0 },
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
        });
    } catch (error) {
        return fail(error);
    }
}
