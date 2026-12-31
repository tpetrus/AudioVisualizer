import type { SectionPhase } from '~/features/rhythm/sectionEnergy';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import type { BandLevels } from '~/features/visualizers/shared/bandLevels';
import type { EnergyEnvelope } from '~/features/visualizers/shared/reactions/reactionTypes';
import { createShapeChangeState, type ShapeChangeState } from '~/features/visualizers/shared/reactions/shapeChanges';
import { rigConfig } from './rigConfig';

// Contract C2 of docs/plans/lab-bass-ink-data (frozen by the orchestrator): what a visualizer reads from the reaction rig
// each frame. One object, reused every frame and written only by the rig; hold on to it, never copy it into React state.
// Every value is finite, and every level reads 0 at rest.
//
// The two modes fill it differently. Focused: the kicks, texture, bands and detail come from the hub's musical layers, and
// `spectrum` belongs to the host or settles to 0. Full spectrum: the kicks come from the bass gate, the texture from the
// tracker's onsets, the bands and `spectrum` from the analyser, and `detail` is 0. So fine motion must read the larger of
// `detail` and `high`, or `spectrum`, or it stops in the full-spectrum mode.
export interface ReactionSignals {
    // 0..1, the shaped bass swell that sizes the main body: focused, and the smoother one for the full-spectrum shell
    // (gated by a presence without frame-to-frame jitter).
    readonly swell: number;
    readonly shellSwell: number;
    // 0..1, the unshaped bass pulse behind a glow, and the same pulse for triggers. A local accent only: it has no
    // flash limit, so it must never drive a scene-wide brightness.
    readonly glow: number;
    readonly rawSwell: number;
    // 0..1 how much of the music is bass now.
    readonly presence: number;
    // True for the one frame a kick starts; how many have started (it never falls); the newest kick's 0..1 strength, which
    // follows the hit up to its peak for a moment and is then held (it does not decay); and the seconds since it started
    // (SIGNAL_NEVER before the first).
    readonly kickFired: boolean;
    readonly kickCount: number;
    readonly kickStrength: number;
    readonly kickAge: number;
    // 0..1, the pulse on high-band hits and sweeps, calmed under reduced motion; 0..1, how big the section phase lets it get
    // (multiply the two); and whether the music is loud enough for the pulse at all.
    readonly corePulse: number;
    readonly phaseScale: number;
    readonly coreGate: boolean;
    // 0..1, how busy the mid and high bands are, followed slowly: swirl and glints.
    readonly mid: number;
    readonly high: number;
    // 0..1 band levels.
    readonly bands: Readonly<BandLevels>;
    // 0..1 per DETAIL index: the texture layers one by one. 0 in the full-spectrum mode and under reduced motion.
    readonly detail: ArrayLike<number>;
    // 0..1 per log-spaced frequency column (SpectrumLevels). Hold motion it drives under reduced motion.
    readonly spectrum: ArrayLike<number>;
    // The bass loudness envelopes; `ratio` is about 1 for steady music and is not limited to 1.
    readonly energy: EnergyEnvelope;
    // 0..1 breathing phase, one breath per bar on a trusted tempo in the full-spectrum mode and free-running when focused;
    // and the 0..1 punch on every beat, which only the full-spectrum mode has.
    readonly breath: number;
    readonly beatPunch: number;
    // Where the set is: 0..1 level, -1..1 trend and the phase (SECTION_PHASE).
    readonly section: { readonly level: number; readonly trend: number; readonly phase: SectionPhase };
    // The set director's cue and the seconds since its latest shape change.
    readonly shape: ShapeChangeState;
}

// Indexes into ReactionSignals.detail.
export const DETAIL = { hats: 0, high: 1, mid: 2, lead: 3 } as const;
export const DETAIL_COUNT = 4;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

// What the rig writes and a spec scripts: the same shape with its own buffers, all writable.
export interface MutableReactionSignals extends Omit<
    Mutable<ReactionSignals>,
    'bands' | 'detail' | 'spectrum' | 'energy' | 'section' | 'shape'
> {
    bands: BandLevels;
    detail: Float32Array;
    spectrum: Float32Array;
    energy: Mutable<EnergyEnvelope>;
    section: { level: number; trend: number; phase: SectionPhase };
    shape: Mutable<ShapeChangeState>;
}

// The signals at rest: no source, nothing learned, no shape change yet.
export function createReactionSignals(): MutableReactionSignals {
    return {
        swell: 0,
        shellSwell: 0,
        glow: 0,
        rawSwell: 0,
        presence: 0,
        kickFired: false,
        kickCount: 0,
        kickStrength: 0,
        kickAge: SIGNAL_NEVER,
        corePulse: 0,
        phaseScale: 1,
        coreGate: false,
        mid: 0,
        high: 0,
        bands: { bass: 0, mids: 0, highs: 0, combined: 0 },
        detail: new Float32Array(DETAIL_COUNT),
        spectrum: new Float32Array(rigConfig.spectrum.columns),
        energy: { fast: 0, slow: 0, ratio: 1 },
        breath: 0,
        beatPunch: 0,
        section: { level: 0, trend: 0, phase: 0 },
        shape: createShapeChangeState(),
    };
}
