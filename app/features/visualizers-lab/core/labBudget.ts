import { isSoftwareRenderer, rendererContext, type ContextHost } from '~/lib/three/renderBudget';
import type { LabBudget } from './labTypes';

export interface FloatTargets {
    halfFloat: boolean;
    float: boolean;
}

// Contract C3: whether float and half-float color render targets can be drawn to. three.js r186 runs on WebGL2, where
// EXT_color_buffer_float makes both renderable and EXT_color_buffer_half_float only half floats. A renderer without a
// context (lost, or a test fake) reports neither.
export function detectFloatTargets(renderer: ContextHost): FloatTargets {
    const gl = rendererContext(renderer);
    if (!gl) {
        return { halfFloat: false, float: false };
    }
    const float = hasExtension(gl, 'EXT_color_buffer_float');
    const halfFloat = float || hasExtension(gl, 'EXT_color_buffer_half_float');
    return { halfFloat, float };
}

// Contract C3: the base tier every prototype maps to its own numbers.
export function pickLabBudget({ isSoftware, halfFloat, float }: FloatTargets & { isSoftware: boolean }): LabBudget {
    return { tier: isSoftware ? 'low' : 'full', halfFloat, float };
}

// Both facts of the renderer at once, as the lab host needs them.
export function labBudgetFor(renderer: ContextHost): LabBudget {
    return pickLabBudget({ isSoftware: isSoftwareRenderer(renderer), ...detectFloatTargets(renderer) });
}

function hasExtension(gl: { getExtension(name: string): unknown }, name: string): boolean {
    try {
        return Boolean(gl.getExtension(name));
    } catch {
        return false;
    }
}
