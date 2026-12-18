import {
    FULL_RENDER_SCALE,
    FULL_STEPS,
    LOW_RENDER_SCALE,
    LOW_STEPS,
    MEDIUM_RENDER_SCALE,
    MEDIUM_STEPS,
} from './spinningVortexConfig';

// 'low' on a software rasterizer (SwiftShader, llvmpipe: e2e and some CI machines), 'full' otherwise. 'medium' is never
// picked up front: the enhanced look steps 'full' down to it when the slow-frame signal fires (contract C3 in
// docs/plans/spinning-vortex/enhance-contracts.md).
export type SpinningVortexTier = 'full' | 'medium' | 'low';

export interface SpinningVortexBudget {
    // The raymarch target's size relative to the canvas in device pixels.
    renderScale: number;
    // The raymarch loop bound.
    steps: number;
}

// Full tier marches at half resolution with about 96 steps, medium at 0.42 with 72, and the low tier (software WebGL)
// at a third with about 40.
export function spinningVortexBudgetFor(tier: SpinningVortexTier): SpinningVortexBudget {
    switch (tier) {
        case 'full':
            return { renderScale: FULL_RENDER_SCALE, steps: FULL_STEPS };
        case 'medium':
            return { renderScale: MEDIUM_RENDER_SCALE, steps: MEDIUM_STEPS };
        case 'low':
            return { renderScale: LOW_RENDER_SCALE, steps: LOW_STEPS };
    }
}

// One step down for the slow-frame signal: only 'full' has a cheaper tier to go to without leaving the visitor's
// choice, so 'medium' and 'low' stay as they are.
export function stepDownTier(tier: SpinningVortexTier): SpinningVortexTier {
    return tier === 'full' ? 'medium' : tier;
}

// The Quality control's value to a tier: `auto` follows the device, `low` and `high` force it (`high` is the full tier).
export function resolveTier(quality: string, isSoftware: boolean): SpinningVortexTier {
    if (quality === 'low') {
        return 'low';
    }
    if (quality === 'high') {
        return 'full';
    }
    return isSoftware ? 'low' : 'full';
}

export interface TargetSize {
    width: number;
    height: number;
}

// The raymarch target's size for a canvas of width x height CSS pixels, at least 1 x 1.
export function spinningVortexTargetSize(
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
