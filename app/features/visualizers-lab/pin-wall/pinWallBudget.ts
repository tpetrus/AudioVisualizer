import type { LabBudget } from '../core/labTypes';

export interface PinWallBudget {
    // Pins across and down the wall.
    cols: number;
    rows: number;
    // Sides of each pin's cylinder.
    radialSegments: number;
}

// The low tier is software WebGL (CI and e2e), so it gets under half the pins and thinner pin geometry.
export function pinWallBudgetFor(budget: LabBudget): PinWallBudget {
    if (budget.tier === 'low') return { cols: 64, rows: 40, radialSegments: 5 };
    return { cols: 96, rows: 64, radialSegments: 6 };
}
