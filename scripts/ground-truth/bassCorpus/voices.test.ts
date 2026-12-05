import { createRandom } from '../../../app/features/rhythm/testSignals';
import { describe, expect, it } from 'vitest';
import { CORPUS_RECIPES } from './recipes';
import {
    KICK_SECONDS,
    render808,
    renderHat,
    renderKick,
    renderLead,
    renderPad,
    renderRiser,
    renderSnare,
    renderSub,
    type SynthParams,
} from './voices';

const RATE = 44100;
const tuning = CORPUS_RECIPES.find((recipe) => recipe.split === 'tuning')!.synth;
const heldout = CORPUS_RECIPES.find((recipe) => recipe.split === 'heldout')!.synth;

// Zero crossings per second halved, over a slice of the signal.
function roughHz(signal: Float32Array, from: number, to: number): number {
    let crossings = 0;
    for (let i = Math.round(from * RATE) + 1; i < Math.round(to * RATE); i++) {
        if (signal[i - 1] < 0 !== signal[i] < 0) crossings++;
    }
    return crossings / 2 / (to - from);
}

const peak = (signal: Float32Array, from = 0, to = signal.length / RATE): number => {
    let result = 0;
    for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++)
        result = Math.max(result, Math.abs(signal[i]));
    return result;
};

describe('renderKick', () => {
    it('sweeps down in pitch and decays', () => {
        const kick = renderKick(tuning, RATE);
        expect(kick.length).toBe(Math.round(KICK_SECONDS * RATE));
        expect(roughHz(kick, 0, 0.02)).toBeGreaterThan(roughHz(kick, 0.1, 0.2));
        expect(peak(kick, 0, 0.05)).toBeGreaterThan(5 * peak(kick, 0.3, 0.4));
    });

    it('is a different sound with the held-out parameters', () => {
        expect(Array.from(renderKick(heldout, RATE))).not.toEqual(Array.from(renderKick(tuning, RATE)));
    });
});

describe('render808', () => {
    it('glides down to the note and rings long', () => {
        const note = render808(50, 1, tuning, RATE);
        expect(roughHz(note, 0, 0.04)).toBeGreaterThan(57);
        expect(roughHz(note, 0.3, 0.45)).toBeCloseTo(50, -1);
        // Still sounding 400 ms in.
        expect(peak(note, 0.4, 0.5)).toBeGreaterThan(0.1);
        expect(note[note.length - 1]).toBeCloseTo(0, 2);
    });

    it('glides further and rings longer with the held-out parameters', () => {
        const a = render808(50, 1, tuning, RATE);
        const b = render808(50, 1, heldout, RATE);
        expect(roughHz(b, 0, 0.04)).toBeGreaterThan(roughHz(a, 0, 0.04));
        expect(peak(b, 0.6, 0.7)).toBeGreaterThan(peak(a, 0.6, 0.7));
    });

    it('is tuned by the detune', () => {
        const sharp: SynthParams = { ...tuning, detuneCents: 100, glideSemitones: 0 };
        const flat: SynthParams = { ...tuning, detuneCents: 0, glideSemitones: 0 };
        expect(roughHz(render808(60, 0.8, sharp, RATE), 0.2, 0.6)).toBeGreaterThan(
            roughHz(render808(60, 0.8, flat, RATE), 0.2, 0.6) * 1.04,
        );
    });
});

describe('renderSub', () => {
    it('sustains a near-pure tone at the note with a short attack and release', () => {
        const note = renderSub(55, 0.6, tuning, RATE);
        expect(roughHz(note, 0.1, 0.5)).toBeCloseTo(55, -1);
        expect(note[0]).toBeCloseTo(0, 2);
        expect(note[note.length - 1]).toBeCloseTo(0, 2);
        // Level stays up through the note, unlike an 808.
        expect(peak(note, 0.4, 0.5)).toBeGreaterThan(0.5);
    });
});

describe('the other voices', () => {
    it('the riser grows louder and brighter', () => {
        const riser = renderRiser(2, createRandom(1), RATE);
        expect(peak(riser, 1.5, 2)).toBeGreaterThan(4 * peak(riser, 0, 0.5));
    });

    it('snare and hat are seeded noise bursts', () => {
        expect(Array.from(renderSnare(createRandom(3), RATE))).toEqual(Array.from(renderSnare(createRandom(3), RATE)));
        expect(Array.from(renderSnare(createRandom(3), RATE))).not.toEqual(
            Array.from(renderSnare(createRandom(4), RATE)),
        );
        expect(peak(renderHat(createRandom(3), RATE))).toBeGreaterThan(0.05);
    });

    it('pad and lead sustain for the requested beats', () => {
        const pad = renderPad([220, 262, 330], 4, 0.5, createRandom(1), RATE);
        expect(pad.length).toBeGreaterThan(Math.round(2 * RATE));
        const lead = renderLead(660, 1.1, 0.5, createRandom(1), RATE);
        expect(roughHz(lead, 0.2, 0.5)).toBeGreaterThan(600);
    });
});
