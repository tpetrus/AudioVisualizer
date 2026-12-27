import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ProbeGl, probeOffscreen, readCapability } from './capabilityProbe';

const loseContext = vi.fn();

function fakeGl({ debugInfo = true, lose = true } = {}): ProbeGl {
    return {
        MAX_TEXTURE_SIZE: 1,
        getExtension: (name: string) => {
            if (name === 'WEBGL_debug_renderer_info') {
                return debugInfo ? { UNMASKED_RENDERER_WEBGL: 2 } : null;
            }
            return lose ? { loseContext } : null;
        },
        getParameter: (parameter: number) => (parameter === 1 ? 16384 : 'NVIDIA'),
    };
}

afterEach(() => {
    vi.unstubAllGlobals();
    loseContext.mockClear();
});

describe('readCapability', () => {
    it('reads every field and loses the context', () => {
        expect(readCapability(fakeGl(), { deviceMemory: 8, hardwareConcurrency: 12 })).toEqual({
            webgl2: true,
            maxTextureSize: 16384,
            renderer: 'NVIDIA',
            deviceMemory: 8,
            hardwareConcurrency: 12,
        });
        expect(loseContext).toHaveBeenCalledTimes(1);
    });

    it('omits what the browser does not report', () => {
        expect(readCapability(fakeGl({ debugInfo: false, lose: false }), {})).toEqual({
            webgl2: true,
            maxTextureSize: 16384,
        });
    });

    it('loses the context even when reading throws', () => {
        const gl: ProbeGl = {
            ...fakeGl(),
            getParameter: () => {
                throw new Error('lost');
            },
        };
        expect(() => readCapability(gl, {})).toThrow('lost');
        expect(loseContext).toHaveBeenCalledTimes(1);
    });
});

describe('probeOffscreen', () => {
    it('reads from an OffscreenCanvas', () => {
        vi.stubGlobal(
            'OffscreenCanvas',
            class {
                getContext() {
                    return fakeGl();
                }
            },
        );
        expect(probeOffscreen({})).toMatchObject({ webgl2: true, maxTextureSize: 16384 });
    });

    it('is null without WebGL 2 or when the canvas throws', () => {
        vi.stubGlobal(
            'OffscreenCanvas',
            class {
                getContext() {
                    return null;
                }
            },
        );
        expect(probeOffscreen({})).toBeNull();
        vi.stubGlobal(
            'OffscreenCanvas',
            class {
                getContext(): never {
                    throw new Error('no');
                }
            },
        );
        expect(probeOffscreen({})).toBeNull();
    });
});
