import type { LabBudget } from '../core/labTypes';

// The numbers the choir derives from the device budget.
export interface AlleyChoirBudget {
    // Points per Bezier curve of the silhouettes.
    curveSegments: number;
    // Cross sections of each tail, which are rewritten every frame.
    tailSegments: number;
    stars: number;
}

const FULL: AlleyChoirBudget = { curveSegments: 18, tailSegments: 40, stars: 110 };
const LOW: AlleyChoirBudget = { curveSegments: 7, tailSegments: 20, stars: 40 };

export function alleyChoirBudgetFor(budget: Pick<LabBudget, 'tier'>): AlleyChoirBudget {
    return budget.tier === 'low' ? LOW : FULL;
}
