import type { LabBudget } from '../core/labTypes';

// The numbers Yarn Chase derives from the device budget.
export interface YarnChaseBudget {
    // Segments of the yarn ribbon; the vertex shader runs the path three times per vertex.
    segments: number;
    // Whether the thread casts a soft shadow, which draws the whole ribbon a second time.
    shadow: boolean;
}

const FULL: YarnChaseBudget = { segments: 600, shadow: true };
const LOW: YarnChaseBudget = { segments: 200, shadow: false };

export function yarnChaseBudgetFor(budget: Pick<LabBudget, 'tier'>): YarnChaseBudget {
    return budget.tier === 'low' ? LOW : FULL;
}
