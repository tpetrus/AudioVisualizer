import type { SpinningVortexEnhancedLoadOptions, SpinningVortexEnhancedLookApi } from './spinningVortexEnhancedTypes';

export type SpinningVortexEnhancedModule = typeof import('./createSpinningVortexEnhanced');

// The only importer of the lazy chunk, so the look, its textures, the PMREM room and the bloom addon are requested only
// when the visitor chose enhanced graphics. Resolves the look, or null when anything failed or the signal aborted, and
// never rejects, so the caller keeps the basic look. A look that finishes after an abort is freed here. `importer` is
// for tests only.
export function loadSpinningVortexEnhanced(
    signal: AbortSignal,
    options: SpinningVortexEnhancedLoadOptions,
    importer: () => Promise<SpinningVortexEnhancedModule> = () => import('./createSpinningVortexEnhanced'),
): Promise<SpinningVortexEnhancedLookApi | null> {
    if (signal.aborted) return Promise.resolve(null);

    return new Promise<SpinningVortexEnhancedLookApi | null>((resolve) => {
        const onAbort = () => resolve(null);
        signal.addEventListener('abort', onAbort, { once: true });
        // Settled by whichever comes first: resolving twice is harmless, so an abort during the build is answered at once
        // and the build frees itself when it notices.
        importer()
            .then((module) => module.createSpinningVortexEnhanced(signal, options))
            .then(
                (look) => {
                    signal.removeEventListener('abort', onAbort);
                    if (signal.aborted) look?.dispose();
                    resolve(signal.aborted ? null : look);
                },
                (error: unknown) => {
                    signal.removeEventListener('abort', onAbort);
                    if (!signal.aborted) {
                        console.warn('Enhanced Spinning Vortex could not be loaded, using the basic look.', error);
                    }
                    resolve(null);
                },
            );
    });
}
