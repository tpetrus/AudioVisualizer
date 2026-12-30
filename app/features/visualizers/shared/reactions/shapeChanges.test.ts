import { describe, expect, it } from 'vitest';
import { createRhythmState } from '~/features/rhythm/types';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { EnergyTracker } from './energyEnvelope';
import { SetDirector } from './setDirector';
import { createShapeChangeState, ShapeChanges } from './shapeChanges';

const DT = 1 / 60;

// Steady four-on-the-floor music; the bass drops out between `cutFrom` and `cutTo`, and the song changes at `songAt`.
function levelAt(t: number, cutFrom = Infinity, cutTo = Infinity): number {
    return t >= cutFrom && t < cutTo ? 0.1 : 0.5 + 0.1 * Math.exp(-(t % 0.5) / 0.15);
}

function run(seconds: number, { cutFrom = Infinity, cutTo = Infinity, songAt = Infinity } = {}) {
    const changes = new ShapeChanges();
    const rhythm = createRhythmState();
    const ages: number[] = [];
    for (let frame = 0; frame < seconds * 60; frame++) {
        const t = frame * DT;
        const cut = t >= cutFrom && t < cutTo;
        rhythm.bandOnsets[0] = cut ? 0 : Math.exp(-(t % 0.5) / 0.08);
        rhythm.songChangeCount = t >= songAt ? 1 : 0;
        ages.push(changes.step(levelAt(t, cutFrom, cutTo), rhythm, DT).transitionAge);
    }
    return { changes, ages };
}

describe('ShapeChanges', () => {
    it('rests until the first transition', () => {
        const { changes, ages } = run(40);
        expect(changes.state.cue.transitionCount).toBe(0);
        expect(ages.every((age) => age === SIGNAL_NEVER)).toBe(true);
    });

    it('starts a transition when the bass is cut and comes back', () => {
        const { changes } = run(40, { cutFrom: 24, cutTo: 32 });
        expect(changes.state.cue.transitionCount).toBe(1);
        expect(changes.state.transitionAge).toBeGreaterThan(5);
        expect(changes.state.transitionAge).toBeLessThan(8.5);
    });

    it('starts a transition after a song change, its age counting from 0', () => {
        const { changes, ages } = run(40, { songAt: 25 });
        expect(changes.state.cue.transitionCount).toBe(1);
        expect(Math.min(...ages)).toBe(0);
    });

    it('matches a directly wired energy tracker and director', () => {
        const changes = new ShapeChanges();
        const energy = new EnergyTracker();
        const director = new SetDirector();
        const rhythm = createRhythmState();
        let now = 0;
        for (let frame = 0; frame < 60 * 60; frame++) {
            const t = frame * DT;
            const level = levelAt(t, 20, 28);
            rhythm.bandOnsets[0] = t >= 20 && t < 28 ? 0 : Math.exp(-(t % 0.5) / 0.08);
            rhythm.songChangeCount = t >= 45 ? 1 : 0;
            now += DT;
            energy.update(level, DT);
            director.update(rhythm, energy, now);
            expect(changes.step(level, rhythm, DT).cue).toEqual(director.cue);
        }
        expect(director.cue.transitionCount).toBe(2);
    });

    it('stays finite through bad levels and deltas', () => {
        const changes = new ShapeChanges();
        const rhythm = createRhythmState();
        for (const [level, dt] of [
            [NaN, DT],
            [0.5, NaN],
            [Infinity, 5],
            [-1, -1],
        ]) {
            const { cue, transitionAge } = changes.step(level, rhythm, dt);
            expect(Number.isFinite(transitionAge)).toBe(true);
            expect(Number.isFinite(cue.tension)).toBe(true);
        }
    });

    it('forgets the loudness on a new source but keeps the shape', () => {
        const { changes } = run(40, { cutFrom: 24, cutTo: 32 });
        const count = changes.state.cue.transitionCount;
        changes.resetSource();
        // Far quieter music from the new source: against the old loudness this would read as a bass cut.
        const rhythm = createRhythmState();
        rhythm.bandOnsets[0] = 1;
        for (let frame = 0; frame < 60; frame++) changes.step(0.1, rhythm, DT);
        expect(changes.state.cue.phase).not.toBe('build');
        expect(changes.state.cue.transitionCount).toBe(count);
    });
});

describe('createShapeChangeState', () => {
    it('has no tension and no transition', () => {
        const state = createShapeChangeState();
        expect(state.transitionAge).toBe(SIGNAL_NEVER);
        expect(state.cue).toMatchObject({ tension: 0, transitionCount: 0, formationIndex: 0 });
    });
});
