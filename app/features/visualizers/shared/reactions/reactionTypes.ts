import type { RhythmState } from '~/features/rhythm/types';

// The shapes the shared reaction steps are written against. `nowSeconds` is always the calling scene's own clock: seconds
// since it was built, summed from frame deltas, never AudioContext time.

// What the reactions read from the rhythm tracker: only what it hears now. Beat, bar and tempo are left out on purpose, so
// a reaction cannot follow a beat the tracker has wrong.
export type ReactionRhythm = Pick<RhythmState, 'bandOnsets' | 'novelty' | 'chroma' | 'songChangeCount'>;

// The phases of a set as the director sees them. A build tightens the cloud, a drop releases it into the next
// formation, and the afterglow is the settling time after a drop before another build can start.
export type DirectorPhase = 'groove' | 'build' | 'drop' | 'afterglow';

// Number of distinct formations the director picks among: bass-ink's rest shapes (sphere, lissajous knot, armillary rings,
// nested shells) and the cubes' grid patterns. A visualizer that follows the director needs exactly this many.
export const FORMATION_COUNT = 4;

// Level-independent loudness: fast and slow envelopes of the analyser RMS and their ratio. The ratio is about 1 for
// steady music, rises above 1 when the music gets louder than its recent past (a build or a drop) and falls below 1 in
// a breakdown, whatever the master level or capture gain.
export interface EnergyEnvelope {
    readonly fast: number;
    readonly slow: number;
    readonly ratio: number;
}

// C1: what the SetDirector decides, one mutable object reused every frame.
export interface DirectorCue {
    phase: DirectorPhase;
    // 0..1 build tension: 0 at rest, 1 at the build peak. Eases back to 0 after a drop.
    tension: number;
    // Scene time of the latest drop, or -1 before the first.
    dropAt: number;
    // The formation the cloud shows (or is fading from while a transition runs).
    formationIndex: number;
    // The formation the next transition goes to. Picked when a build starts (or when a transition is triggered with no
    // build before it), so the cloud can fill it in chunks before it is needed.
    nextFormationIndex: number;
    // Dominant pitch class 0..11 latched at the start of the latest transition; the palette follows it.
    paletteIndex: number;
    // Scene time the latest transition started, or -1 before the first.
    transitionStart: number;
    // Always the configured fixed length (2 s), not bar-relative, so a transition looks the same in every genre.
    transitionSeconds: number;
    // Monotonic: increases by one each time a transition starts, so the scene notices a new one by comparing counters.
    transitionCount: number;
}
