import { DETAIL_COUNT, type ReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import type { LabFrame } from './labTypes';

// The usual ways a concept reads the shared reactions, so no concept repeats what each mode supplies. Pure and
// allocation-free.

// 0..1, the swell for the concept's main body: bass ink's shell takes the direct one when focused and the smoother one in
// the full-spectrum mode.
export function bodySwell({ reactions, settings }: Readonly<LabFrame>): number {
    return settings.focused ? reactions.swell : reactions.shellSwell;
}

// 0..1, the newest kick as a hit that dies away at `decayPerSecond`. The rig holds a kick's strength, so the decay is the
// concept's choice; it is 0 before the first kick and after a source change.
export function kickLevel(reactions: ReactionSignals, decayPerSecond: number): number {
    return reactions.kickStrength * Math.exp(-reactions.kickAge * decayPerSecond);
}

// 0..1, the pulse for a second, inner element: big at the set's peak and small in a warm-up, as bass ink's core is.
export function innerPulse(reactions: ReactionSignals): number {
    return reactions.corePulse * reactions.phaseScale;
}

// 0..1, how busy the fine layers are, for small quick motion: the larger of the followed highs and the single texture
// layers, because the full-spectrum mode has no detail. Under reduced motion the detail is 0 and the slow highs remain.
export function fineMotion(reactions: ReactionSignals): number {
    let level = reactions.high;
    for (let i = 0; i < DETAIL_COUNT; i++) level = Math.max(level, reactions.detail[i]);
    return level;
}

// 0.5..1, how lively everything is, for the size of idle and beat motion: 0.75 in a warm-up or a cool-down, 1 at the
// set's peak. It never goes low enough to freeze a concept.
export function liveliness(reactions: ReactionSignals): number {
    return 0.5 + 0.5 * reactions.phaseScale;
}
