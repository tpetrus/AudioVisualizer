import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { EnergyTracker } from './energyEnvelope';
import type { DirectorCue, ReactionRhythm } from './reactionTypes';
import { SetDirector } from './setDirector';

// The longest step a frame may take, so a stalled tab does not jump the envelopes.
const MAX_STEP_SECONDS = 0.1;

// What a scene reads to follow the set director: its cue, and how long ago the latest shape change started.
export interface ShapeChangeState {
    readonly cue: Readonly<DirectorCue>;
    // Seconds since the latest transition started; SIGNAL_NEVER before the first one.
    readonly transitionAge: number;
}

// A resting state, for a scene that runs without a director.
export function createShapeChangeState(): ShapeChangeState {
    return { cue: new SetDirector().cue, transitionAge: SIGNAL_NEVER };
}

// The wiring bass-ink and the cubes have around the set director, for scenes that need only its shape changes: the
// loudness envelopes of the bass level, the director, and the clock both run on. A transition starts on a drop or shortly
// after a song change. It uses the default tuning, so the same input gives the same transitions as bass-ink.
export class ShapeChanges {
    private readonly energy = new EnergyTracker();
    private readonly director = new SetDirector();
    private readonly current: { cue: Readonly<DirectorCue>; transitionAge: number } = {
        cue: this.director.cue,
        transitionAge: SIGNAL_NEVER,
    };
    // Seconds since the start, summed from clamped steps: the director's clock.
    private now = 0;

    get state(): ShapeChangeState {
        return this.current;
    }

    // `level` is the 0..1 bass level of a spectrum read with REACTION_ANALYSER, 0 without a source.
    step(level: number, rhythm: ReactionRhythm, dtSeconds: number): ShapeChangeState {
        const dt = Number.isFinite(dtSeconds) ? Math.min(MAX_STEP_SECONDS, Math.max(0, dtSeconds)) : 0;
        this.now += dt;
        // One bad frame must not stay in the envelopes, so anything that is not finite reads as silence.
        this.energy.update(Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0, dt);
        const cue = this.director.update(rhythm, this.energy, this.now);
        this.current.transitionAge = cue.transitionStart < 0 ? SIGNAL_NEVER : this.now - cue.transitionStart;
        return this.current;
    }

    // A lost or different source is other music: forgets the loudness. The director stays, as in the cubes, so the scene
    // does not change shape because a tab was picked again.
    resetSource(): void {
        this.energy.reset();
    }
}
