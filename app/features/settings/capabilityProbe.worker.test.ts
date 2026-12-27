import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

it('answers a message with the probe result', async () => {
    const scope: { onmessage?: () => void; postMessage: ReturnType<typeof vi.fn> } = { postMessage: vi.fn() };
    vi.stubGlobal('self', scope);
    vi.stubGlobal('navigator', {});
    vi.stubGlobal(
        'OffscreenCanvas',
        class {
            getContext() {
                return null;
            }
        },
    );
    await import('./capabilityProbe.worker');

    scope.onmessage?.();

    expect(scope.postMessage).toHaveBeenCalledWith(null);
});
