import type { LabBudget } from '../core/labTypes';

// The numbers the foundry derives from the device budget.
export interface MercuryFoundryBudget {
    // IcosahedronGeometry detail: the sphere has 20 * (detail + 1)^2 triangles, and the vertex shader runs per vertex.
    detail: number;
    // Cells per unit of direction for the hat glints; fewer on a software rasterizer, where fragment work is the cost.
    glintCells: number;
}

const FULL: MercuryFoundryBudget = { detail: 48, glintCells: 36 };
// Software WebGL (e2e and some CI machines) has to draw the same blob in a fraction of the time.
const LOW: MercuryFoundryBudget = { detail: 12, glintCells: 18 };

export function mercuryFoundryBudgetFor(budget: Pick<LabBudget, 'tier'>): MercuryFoundryBudget {
    return budget.tier === 'low' ? LOW : FULL;
}
