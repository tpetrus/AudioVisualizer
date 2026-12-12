import { describe, expect, it } from 'vitest';
import { detectFloatTargets, labBudgetFor, pickLabBudget } from './labBudget';
import { findPrototype } from './prototypes';
import type { LabPrototype } from './labTypes';

function rendererWith(extensions: readonly string[], rendererName = 'ANGLE (NVIDIA)') {
    return {
        getContext: () => ({
            getExtension: (name: string) => {
                if (name === 'WEBGL_debug_renderer_info') return { UNMASKED_RENDERER_WEBGL: 1 };
                return extensions.includes(name) ? {} : null;
            },
            getParameter: () => rendererName,
        }),
    };
}

describe('detectFloatTargets', () => {
    it('reports both with EXT_color_buffer_float', () => {
        expect(detectFloatTargets(rendererWith(['EXT_color_buffer_float']))).toEqual({ halfFloat: true, float: true });
    });

    it('reports half floats only with EXT_color_buffer_half_float', () => {
        expect(detectFloatTargets(rendererWith(['EXT_color_buffer_half_float']))).toEqual({
            halfFloat: true,
            float: false,
        });
    });

    it('reports neither without the extensions, without a context, or when asking throws', () => {
        expect(detectFloatTargets(rendererWith([]))).toEqual({ halfFloat: false, float: false });
        expect(detectFloatTargets({})).toEqual({ halfFloat: false, float: false });
        const throwing = {
            getContext: () => ({
                getExtension: () => {
                    throw new Error('lost');
                },
                getParameter: () => '',
            }),
        };
        expect(detectFloatTargets(throwing)).toEqual({ halfFloat: false, float: false });
    });
});

describe('pickLabBudget', () => {
    it('is the low tier on a software rasterizer and full otherwise, carrying the float facts', () => {
        expect(pickLabBudget({ isSoftware: true, halfFloat: true, float: false })).toEqual({
            tier: 'low',
            halfFloat: true,
            float: false,
        });
        expect(pickLabBudget({ isSoftware: false, halfFloat: false, float: false }).tier).toBe('full');
    });

    it('reads both facts from a renderer', () => {
        expect(labBudgetFor(rendererWith(['EXT_color_buffer_float'], 'Google SwiftShader'))).toEqual({
            tier: 'low',
            halfFloat: true,
            float: true,
        });
    });
});

describe('findPrototype', () => {
    const a = { id: 'a', label: 'A', create: () => undefined as never } satisfies LabPrototype;
    const b = { id: 'b', label: 'B', create: () => undefined as never } satisfies LabPrototype;

    it('finds by id and falls back to the first', () => {
        expect(findPrototype([a, b], 'b')).toBe(b);
        expect(findPrototype([a, b], 'zzz')).toBe(a);
        expect(findPrototype([a, b], null)).toBe(a);
        expect(findPrototype([], 'a')).toBeUndefined();
    });
});
