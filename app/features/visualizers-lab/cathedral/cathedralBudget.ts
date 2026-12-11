import type { LabBudget } from '../core/labTypes';

export interface CathedralBudget {
    // The raymarch target's size relative to the canvas in device pixels.
    renderScale: number;
    // The raymarch loop bound.
    steps: number;
}

// Full tier marches at half resolution with about 96 steps; the low tier (software WebGL) at a third with about 40.
export function cathedralBudgetFor(budget: Pick<LabBudget, 'tier'>): CathedralBudget {
    return budget.tier === 'low' ? { renderScale: 0.33, steps: 40 } : { renderScale: 0.5, steps: 96 };
}

export interface TargetSize {
    width: number;
    height: number;
}

// The raymarch target's size for a canvas of width x height CSS pixels, at least 1 x 1.
export function cathedralTargetSize(
    width: number,
    height: number,
    pixelRatio: number,
    scale: number,
    out: TargetSize,
): TargetSize {
    out.width = Math.max(1, Math.floor(width * pixelRatio * scale));
    out.height = Math.max(1, Math.floor(height * pixelRatio * scale));
    return out;
}
