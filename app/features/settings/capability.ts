import { readCapability } from './capabilityProbe';

export interface CapabilityProbe {
    webgl2: boolean;
    maxTextureSize: number;
    renderer?: string;
    deviceMemory?: number;
    hardwareConcurrency?: number;
}

// The enhanced look uses 2K to 4K textures, soft shadows and a reflector, so these are the least a device should have
// to be told it can "likely handle" it. Optional signals only count against a device when the browser reports them:
// Safari and Firefox hide deviceMemory, and many browsers mask the renderer string.
const MIN_TEXTURE_SIZE = 8192;
const MIN_DEVICE_MEMORY_GB = 8;
const MIN_HARDWARE_CONCURRENCY = 8;
// Software rasterizers are far too slow for the enhanced look.
const SOFTWARE_RENDERER = /swiftshader|llvmpipe/i;

export function detectCapability(probe: CapabilityProbe): boolean {
    if (!probe.webgl2 || probe.maxTextureSize < MIN_TEXTURE_SIZE) {
        return false;
    }
    if (probe.deviceMemory !== undefined && probe.deviceMemory < MIN_DEVICE_MEMORY_GB) {
        return false;
    }
    if (probe.hardwareConcurrency !== undefined && probe.hardwareConcurrency < MIN_HARDWARE_CONCURRENCY) {
        return false;
    }
    if (probe.renderer !== undefined && SOFTWARE_RENDERER.test(probe.renderer)) {
        return false;
    }
    return true;
}

const WORKER_TIMEOUT_MS = 5000;

// Creating a WebGL 2 context is a synchronous call into the GPU process (very slow under software rendering), so the
// probe makes it in a worker: on the main thread it showed up as a 250 to 360 ms long task on the landing page and
// cost Lighthouse its total blocking time score. Resolves null when the worker cannot answer with a probe, so the
// caller can fall back to the main thread, and undefined when it did not answer in time. The worker is terminated in
// every case.
function probeInWorker(): Promise<CapabilityProbe | null | undefined> {
    return new Promise((resolve) => {
        let worker: Worker | undefined;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const finish = (result: CapabilityProbe | null | undefined) => {
            clearTimeout(timer);
            worker?.terminate();
            resolve(result);
        };
        try {
            worker = new Worker(new URL('./capabilityProbe.worker.ts', import.meta.url), { type: 'module' });
            worker.onmessage = (event: MessageEvent<CapabilityProbe | null>) => finish(event.data);
            worker.onerror = () => finish(null);
            timer = setTimeout(() => finish(undefined), WORKER_TIMEOUT_MS);
            worker.postMessage(null);
        } catch {
            finish(null);
        }
    });
}

// The fallback for browsers where a worker cannot give WebGL 2. It waits until the browser is idle instead of
// competing with the first paint.
function whenIdle(): Promise<void> {
    return new Promise((resolve) => {
        if (typeof requestIdleCallback === 'function') {
            requestIdleCallback(() => resolve());
        } else {
            setTimeout(resolve, 0);
        }
    });
}

async function probeOnMainThread(): Promise<CapabilityProbe | undefined> {
    await whenIdle();
    // Never attached to the DOM. Some browsers have an OffscreenCanvas but no WebGL 2 on it, so a detached
    // ordinary canvas gets a second chance before the probe gives up.
    let gl = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1).getContext('webgl2') : null;
    gl ??= document.createElement('canvas').getContext('webgl2');
    return gl ? readCapability(gl, navigator) : undefined;
}

// Resolves undefined on any failure: no hint is better than a wrong one, and the probe must never break the page.
export async function probeCapability(): Promise<CapabilityProbe | undefined> {
    try {
        if (typeof Worker === 'function' && typeof OffscreenCanvas === 'function') {
            const fromWorker = await probeInWorker();
            if (fromWorker !== null) {
                return fromWorker;
            }
        }
        return await probeOnMainThread();
    } catch {
        return undefined;
    }
}
