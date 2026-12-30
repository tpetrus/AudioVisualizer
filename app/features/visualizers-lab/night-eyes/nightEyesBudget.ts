import type { LabBudget } from '../core/labTypes';

export interface NightEyesBudget {
    // The most cats the slider can show: the instance buffers are made this big once.
    maxCats: number;
}

export const NIGHT_EYES_MAX_CATS = 48;

const FULL: NightEyesBudget = { maxCats: NIGHT_EYES_MAX_CATS };
// Software WebGL pays for every head pixel, so it gets half the crowd.
const LOW: NightEyesBudget = { maxCats: 24 };

export function nightEyesBudgetFor(budget: Pick<LabBudget, 'tier'>): NightEyesBudget {
    return budget.tier === 'low' ? LOW : FULL;
}
