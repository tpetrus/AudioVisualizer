import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSpinningVortexEnhanced, type SpinningVortexEnhancedModule } from './loadSpinningVortexEnhanced';
import type { SpinningVortexEnhancedLoadOptions, SpinningVortexEnhancedLookApi } from './spinningVortexEnhancedTypes';

const OPTIONS = { renderer: {}, host: {}, reducedMotion: false } as unknown as SpinningVortexEnhancedLoadOptions;

function fakeLook() {
    return { dispose: vi.fn() } as unknown as SpinningVortexEnhancedLookApi & { dispose: ReturnType<typeof vi.fn> };
}

function moduleOf(create: SpinningVortexEnhancedModule['createSpinningVortexEnhanced']) {
    return { createSpinningVortexEnhanced: create } as SpinningVortexEnhancedModule;
}

afterEach(() => vi.restoreAllMocks());

describe('loadSpinningVortexEnhanced', () => {
    it('imports the real entry module when no importer is given, and resolves null without a GPU', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const renderer = { extensions: { has: () => false } };

        const result = await loadSpinningVortexEnhanced(new AbortController().signal, {
            ...OPTIONS,
            renderer: renderer as never,
        });

        expect(result).toBeNull();
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it('resolves the look the entry point builds, handing it the signal and the options', async () => {
        const look = fakeLook();
        const create = vi.fn(() => Promise.resolve(look));
        const controller = new AbortController();

        const result = await loadSpinningVortexEnhanced(controller.signal, OPTIONS, () =>
            Promise.resolve(moduleOf(create)),
        );

        expect(result).toBe(look);
        expect(create).toHaveBeenCalledWith(controller.signal, OPTIONS);
    });

    it('resolves null when the entry point does', async () => {
        const result = await loadSpinningVortexEnhanced(new AbortController().signal, OPTIONS, () =>
            Promise.resolve(moduleOf(() => Promise.resolve(null))),
        );

        expect(result).toBeNull();
    });

    it('resolves null without importing when the signal is already aborted', async () => {
        const importer = vi.fn();
        const controller = new AbortController();
        controller.abort();

        expect(await loadSpinningVortexEnhanced(controller.signal, OPTIONS, importer)).toBeNull();
        expect(importer).not.toHaveBeenCalled();
    });

    it('resolves null as soon as it is aborted, stays quiet, and frees a look that arrives later', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const look = fakeLook();
        let finish!: (look: SpinningVortexEnhancedLookApi) => void;
        const controller = new AbortController();
        const pending = loadSpinningVortexEnhanced(controller.signal, OPTIONS, () =>
            Promise.resolve(moduleOf(() => new Promise((resolve) => (finish = resolve)))),
        );
        await Promise.resolve();

        controller.abort();
        expect(await pending).toBeNull();
        finish(look);
        await new Promise((resolve) => setTimeout(resolve));

        expect(look.dispose).toHaveBeenCalledTimes(1);
        expect(warn).not.toHaveBeenCalled();
    });

    it('resolves null when the signal aborts in the same turn the build settles, and frees the look', async () => {
        const look = fakeLook();
        const controller = new AbortController();

        const result = await loadSpinningVortexEnhanced(controller.signal, OPTIONS, () =>
            Promise.resolve(
                moduleOf(async () => {
                    controller.abort();
                    return look;
                }),
            ),
        );

        expect(result).toBeNull();
        await new Promise((resolve) => setTimeout(resolve));
        expect(look.dispose).toHaveBeenCalledTimes(1);
    });

    it('resolves null when it aborts the same turn the build resolves null', async () => {
        const controller = new AbortController();

        const result = await loadSpinningVortexEnhanced(controller.signal, OPTIONS, () =>
            Promise.resolve(
                moduleOf(async () => {
                    controller.abort();
                    return null;
                }),
            ),
        );

        expect(result).toBeNull();
    });

    it('never rejects: an import failure is null with one warning', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const result = await loadSpinningVortexEnhanced(new AbortController().signal, OPTIONS, () =>
            Promise.reject(new Error('chunk')),
        );

        expect(result).toBeNull();
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it('never rejects: a build that throws is null with one warning', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const result = await loadSpinningVortexEnhanced(new AbortController().signal, OPTIONS, () =>
            Promise.resolve(moduleOf(() => Promise.reject(new Error('boom')))),
        );

        expect(result).toBeNull();
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it('does not warn about an import failure that arrives after an abort', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const controller = new AbortController();
        const result = loadSpinningVortexEnhanced(controller.signal, OPTIONS, async () => {
            controller.abort();
            throw new Error('chunk');
        });

        expect(await result).toBeNull();
        expect(warn).not.toHaveBeenCalled();
    });
});
