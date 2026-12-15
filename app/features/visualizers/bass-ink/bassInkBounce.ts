import type { SectionPhase } from '../../rhythm/sectionEnergy';
import { bassInkConfig } from './bassInkConfig';

// The section phase's scale for the core's pulse, and what the scene tells its page about the section. Pure and
// allocation-free.

// The core pulse size of a section phase; 1 when the switch is off or the phase is unknown.
export function phaseScaleFor(phase: SectionPhase | undefined, enabled: boolean): number {
    if (!enabled || phase === undefined) return 1;
    return bassInkConfig.bounce.phaseScale[phase] ?? 1;
}

// One step of the glide of the shown scale toward its target; the same one-pole for every caller.
export function glidePhaseScale(shown: number, target: number, dtSeconds: number): number {
    const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
    return shown + (target - shown) * (1 - Math.exp(-dt / bassInkConfig.bounce.phaseGlideSeconds));
}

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
