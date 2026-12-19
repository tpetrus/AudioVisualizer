import type { SectionPhase } from '../../rhythm/sectionEnergy';

// What the scene tells its page each frame (one preallocated object, written in place).
export interface SectionReadout {
    level: number;
    trend: number;
    phase: SectionPhase;
    coreGate: 0 | 1;
}

export function createSectionReadout(): SectionReadout {
    return { level: 0, trend: 0, phase: 0, coreGate: 0 };
}
