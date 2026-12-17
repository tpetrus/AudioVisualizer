import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';

// The three relief patterns, in the order a section change cycles through them. (The lab's flat tiles are gone: on a
// steel wall seen head-on they read as a checkerboard.)
export const PIN_WALL_PATTERNS = ['ridge', 'spiral', 'rings'] as const;
export const PIN_WALL_PATTERN_COUNT = PIN_WALL_PATTERNS.length;

export interface SectionState {
    // Index into PIN_WALL_PATTERNS that is on show right now.
    pattern: number;
    // 0 when the wall is flat, 1 when the pattern is fully raised.
    amount: number;
}

// The pattern a section count selects. Counts below zero cannot happen, but the modulo stays positive anyway.
export function patternForSection(sectionCount: number): number {
    return ((Math.trunc(sectionCount) % PIN_WALL_PATTERN_COUNT) + PIN_WALL_PATTERN_COUNT) % PIN_WALL_PATTERN_COUNT;
}

function smooth(t: number): number {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
}

// The seconds of one beat, kept in a sane range so a missing or absurd tempo cannot stall the transition.
export function beatSecondsFor(tempo: number): number {
    if (!(tempo > 0)) return 0.5;
    return Math.min(1.2, Math.max(0.3, 60 / tempo));
}

// The wall retracts flat over one beat while the old pattern is still named, then the new pattern rises over the next
// beat. Nothing happens before the first section change (sectionAge reads SIGNAL_NEVER), so mounting mid-song shows the
// current pattern fully raised. Writes into `out`.
export function sectionState(sectionCount: number, sectionAge: number, beatSeconds: number, out: SectionState): void {
    if (sectionAge >= SIGNAL_NEVER * 0.5) {
        out.pattern = patternForSection(sectionCount);
        out.amount = 1;
        return;
    }
    if (sectionAge < beatSeconds) {
        out.pattern = patternForSection(sectionCount - 1);
        out.amount = 1 - smooth(sectionAge / beatSeconds);
        return;
    }
    out.pattern = patternForSection(sectionCount);
    out.amount = smooth((sectionAge - beatSeconds) / beatSeconds);
}
