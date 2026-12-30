import type { LabBudget } from '../core/labTypes';

// The numbers Liquid Cat derives from the device budget.
export interface LiquidCatBudget {
    // Points along the tail; the shader measures the distance to every piece between them, per pixel.
    tailPoints: number;
}

const FULL: LiquidCatBudget = { tailPoints: 14 };
// Software WebGL pays for every tail piece in every pixel.
const LOW: LiquidCatBudget = { tailPoints: 7 };

export function liquidCatBudgetFor(budget: Pick<LabBudget, 'tier'>): LiquidCatBudget {
    return budget.tier === 'low' ? LOW : FULL;
}
