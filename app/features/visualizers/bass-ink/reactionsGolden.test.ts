import { describe, expect, it } from 'vitest';
import { createOnsetRate, createSectionEnergyTracker } from '~/features/rhythm/sectionEnergy';
import { createRhythmState } from '~/features/rhythm/types';
import { createBassInkBump, createBassInkSwellBump, swellFromBump, type BassSwell } from './bassInkBass';
import { glidePhaseScale, phaseScaleFor } from './bassInkBounce';
import { createCorePulse } from './bassInkCorePulse';
import { EnergyTracker } from './energyEnvelope';
import golden from './reactionsGolden.json';
import { SetDirector } from './setDirector';

// One scripted minute of music (groove, breakdown, drop, song change, silence) through every shared reaction step, wired
// as the visualizers wire them. The expected rows were written before the steps moved out of bass-ink, so a change here
// is a change of behavior in every visualizer that uses them: regenerate them only on purpose.

const FPS = 60;
const DT = 1 / FPS;
const SECONDS = 60;
// One row a second, off the beat grid so the rows land at different points of the hits.
const ROW_FRAMES = 61;

// Kicks on every half second, hats between them; the bass drops out from 20 to 28 s and everything stops from 48 to 52 s.
function inputs(frame: number) {
    const t = frame * DT;
    const silent = t >= 48 && t < 52;
    const bassOut = t >= 20 && t < 28;
    const beat = t % 0.5;
    const hat = (t + 0.25) % 0.5;
    const on = silent ? 0 : 1;
    const kick = bassOut ? 0 : on * Math.exp(-beat / 0.08);
    return {
        gate: on * (bassOut ? 0.01 : 0.06 + 0.2 * Math.exp(-beat / 0.1)),
        presence: on * (bassOut ? 0.03 : 0.8),
        bassLevel: on * (bassOut ? 0.15 : 0.45 + 0.15 * Math.exp(-beat / 0.15)),
        mids: on * 0.4,
        highs: on * (0.25 + (t > 22 && t < 28 ? 0.06 * (t - 22) : 0)),
        kick,
        snare: on * Math.exp(-((t + 0.5) % 1) / 0.1),
        hat: on * Math.exp(-hat / 0.06),
        novelty: t > 21 && t < 24 ? 0.7 : 0.1,
        songChanges: t >= 40 ? 1 : 0,
        pitch: t >= 40 ? 7 : 2,
    };
}

function play(): number[][] {
    const presence = { presence: 0 };
    const gateBump = createBassInkBump(presence);
    const swellBump = createBassInkSwellBump(presence);
    const swell: BassSwell = { swell: 0, glow: 0, raw: 0 };
    const energy = new EnergyTracker();
    const section = createSectionEnergyTracker();
    const onsetRate = createOnsetRate();
    const core = createCorePulse();
    const director = new SetDirector();
    const rhythm = createRhythmState();
    let scale = 1;
    const rows: number[][] = [];
    for (let frame = 0; frame < SECONDS * FPS; frame++) {
        const input = inputs(frame);
        presence.presence = input.presence;
        rhythm.bandOnsets.set([input.kick, input.snare, input.hat]);
        rhythm.novelty = input.novelty;
        rhythm.songChangeCount = input.songChanges;
        rhythm.chroma.fill(0.1);
        rhythm.chroma[input.pitch] = 0.9;
        energy.update(input.bassLevel, DT);
        swellFromBump(gateBump.step(input.gate, DT), swellBump.step(input.gate, DT), input.presence, swell);
        section.step(
            {
                bassLevel: input.bassLevel,
                mid: input.mids,
                high: input.highs,
                bassPresent: input.presence,
                onsetRate: onsetRate.step(rhythm.bandOnsets, DT),
                songChangeCount: input.songChanges,
                drop: director.cue.phase === 'drop',
            },
            DT,
        );
        scale = glidePhaseScale(scale, phaseScaleFor(section.state.phase, true), DT);
        const pulse = core.step(DT, input.hat, input.highs, energy.fast, 0, false);
        const cue = director.update(rhythm, energy, (frame + 1) * DT);
        if (frame % ROW_FRAMES === 0) {
            rows.push([
                swell.swell,
                swell.glow,
                pulse,
                scale,
                energy.ratio,
                section.state.phase,
                director.phaseCode,
                cue.tension,
                cue.transitionCount,
                cue.nextFormationIndex,
                cue.paletteIndex,
            ]);
        }
    }
    return rows;
}

describe('the shared reactions over one scripted minute', () => {
    it('gives the frozen sequence', () => {
        const rows = play();
        expect(rows).toHaveLength(golden.length);
        rows.forEach((row, i) =>
            row.forEach((value, column) =>
                expect(value, `row ${i}, column ${column}`).toBeCloseTo(golden[i][column], 9),
            ),
        );
    });

    it('covers a drop, a song change and more than one section phase', () => {
        const column = (index: number) => new Set(golden.map((row) => row[index]));
        expect(Math.max(...column(8))).toBeGreaterThanOrEqual(2);
        expect(column(5).size).toBeGreaterThan(1);
        expect(column(6).size).toBeGreaterThan(2);
        expect(Math.max(...column(0))).toBeGreaterThan(0.5);
    });
});
