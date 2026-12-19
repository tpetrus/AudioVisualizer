import type { SectionPhase } from '~/features/rhythm/sectionEnergy';
import { reactionConfig } from './reactionConfig';

// The section phase's scale for the high-band pulse. Pure and allocation-free.

// The pulse size of a section phase; 1 when the switch is off or the phase is unknown.
export function phaseScaleFor(phase: SectionPhase | undefined, enabled: boolean): number {
    if (!enabled || phase === undefined) return 1;
    return reactionConfig.bounce.phaseScale[phase] ?? 1;
}

// One step of the glide of the shown scale toward its target; the same one-pole for every caller.
export function glidePhaseScale(shown: number, target: number, dtSeconds: number): number {
    const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
    return shown + (target - shown) * (1 - Math.exp(-dt / reactionConfig.bounce.phaseGlideSeconds));
}
