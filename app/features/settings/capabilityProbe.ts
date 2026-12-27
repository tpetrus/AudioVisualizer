import type { CapabilityProbe } from './capability';

// The part of a WebGL 2 context the probe reads, so a spec can fake it and the worker and the main-thread fallback
// read exactly the same things.
export interface ProbeGl {
    MAX_TEXTURE_SIZE: number;
    getParameter(parameter: number): unknown;
    getExtension(name: string): unknown;
}

interface ProbeNavigator {
    deviceMemory?: number;
    hardwareConcurrency?: number;
}

interface DebugRendererInfo {
    UNMASKED_RENDERER_WEBGL: number;
}

interface LoseContext {
    loseContext(): void;
}

// Reads the capability fields and always frees the GPU context right away instead of waiting for garbage collection.
export function readCapability(gl: ProbeGl, nav: ProbeNavigator): CapabilityProbe {
    try {
        const debugInfo = gl.getExtension('WEBGL_debug_renderer_info') as DebugRendererInfo | null;
        const renderer = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : undefined;
        const { deviceMemory, hardwareConcurrency } = nav;
        return {
            webgl2: true,
            maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
            ...(typeof renderer === 'string' && { renderer }),
            ...(typeof deviceMemory === 'number' && { deviceMemory }),
            ...(typeof hardwareConcurrency === 'number' && { hardwareConcurrency }),
        };
    } finally {
        (gl.getExtension('WEBGL_lose_context') as LoseContext | null)?.loseContext();
    }
}

// Runs inside the worker: null when this browser has no WebGL 2 on an OffscreenCanvas (the page then falls back to
// its own thread), and also when anything throws, since the page's fallback is the better second opinion.
export function probeOffscreen(nav: ProbeNavigator): CapabilityProbe | null {
    try {
        const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
        return gl ? readCapability(gl, nav) : null;
    } catch {
        return null;
    }
}
