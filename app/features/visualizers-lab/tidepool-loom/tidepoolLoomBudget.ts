import type { LabBudget } from '~/features/visualizers-lab/core/labTypes';

export interface TidepoolLoomBudget {
    // Cells per side of the square simulation grid.
    grid: number;
    // Jacobi iterations of the pressure solve per frame.
    jacobi: number;
    // True for 32-bit float targets, false for half floats.
    useFloat: boolean;
}

const FULL_GRID = 256;
const FULL_JACOBI = 20;
// Software WebGL (CI and e2e) runs every pass on the CPU, so the low tier is a quarter of the cells and fewer solves.
const LOW_GRID = 128;
const LOW_JACOBI = 8;

// Maps the lab budget to this concept's numbers. Float32 targets are used only when the device draws to them AND can
// filter them linearly (OES_texture_float_linear), because the advection samples the targets with LinearFilter; the
// half float path never needs the extension.
export function tidepoolLoomBudget(budget: LabBudget, floatLinear: boolean): TidepoolLoomBudget {
    const low = budget.tier === 'low';
    return {
        grid: low ? LOW_GRID : FULL_GRID,
        jacobi: low ? LOW_JACOBI : FULL_JACOBI,
        useFloat: budget.float && floatLinear,
    };
}
