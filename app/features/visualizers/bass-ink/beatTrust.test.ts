import { describe, expect, it } from 'vitest';
import { createRhythmState } from '../../rhythm/types';
import { bassInkConfig } from './bassInkConfig';
import { createBeatTrust, dominantMode, type BounceWeights } from './beatTrust';

const DT = 1 / 60;
const quick = { ...bassInkConfig.bounce.trust, exitHoldSeconds: 0 };

// Drives a trust with a steady beat at `bpm` for `seconds`; returns the weights at the end.
function drive(
    trust: ReturnType<typeof createBeatTrust>,
    rhythm: ReturnType<typeof createRhythmState>,
    out: BounceWeights,
    seconds: number,
    options: { beats?: boolean } = {},
): void {
    const period = rhythm.bpm > 0 ? 60 / rhythm.bpm : 0.5;
    let next = 0;
    for (let t = 0; t < seconds; t += DT) {
        if ((options.beats ?? true) && t >= next) {
            rhythm.beatCount++;
            next += period;
        }
        trust.step(rhythm, DT, out);
    }
}

const sum = (w: BounceWeights) => w.beats + w.phase + w.swell;

function steady(bpm = 120, confidence = 0.9) {
    const rhythm = createRhythmState();
    rhythm.bpm = bpm;
    rhythm.tempoConfidence = confidence;
    rhythm.beatPhase = 0.3;
    return rhythm;
}

describe('createBeatTrust', () => {
    it('starts on the swell and reaches the beats on a steady confident beat', () => {
        const trust = createBeatTrust(quick);
        const out = { beats: 0, phase: 0, swell: 1 };
        const rhythm = steady();
        drive(trust, rhythm, out, 4);
        expect(trust.trusted).toBe(true);
        expect(out.beats).toBeCloseTo(1, 5);
        expect(dominantMode(out)).toBe(0);
    });

    it('uses the swell when there is no tempo and no phase, and phase alone when only the phase is known', () => {
        const trust = createBeatTrust(quick);
        const out = { beats: 0, phase: 0, swell: 1 };
        const rhythm = createRhythmState();
        drive(trust, rhythm, out, 2, { beats: false });
        expect(out.swell).toBeCloseTo(1, 5);
        rhythm.beatPhase = 0.5;
        drive(trust, rhythm, out, 2, { beats: false });
        expect(out.phase).toBeCloseTo(1, 5);
        expect(dominantMode(out)).toBe(1);
    });

    it.each([
        ['bpm 0', (r: ReturnType<typeof steady>) => (r.bpm = 0)],
        ['low confidence', (r: ReturnType<typeof steady>) => (r.tempoConfidence = 0.1)],
        ['NaN bpm', (r: ReturnType<typeof steady>) => (r.bpm = Number.NaN)],
    ])('drops the beats target on %s', (_name, spoil) => {
        const trust = createBeatTrust(quick);
        const out = { beats: 0, phase: 0, swell: 1 };
        const rhythm = steady();
        drive(trust, rhythm, out, 4);
        expect(trust.trusted).toBe(true);
        spoil(rhythm);
        drive(trust, rhythm, out, 3);
        expect(trust.trusted).toBe(false);
        expect(out.beats).toBeCloseTo(0, 5);
    });

    it('stops trusting a counter that stalls, and falls to the phase', () => {
        const trust = createBeatTrust(quick);
        const out = { beats: 0, phase: 0, swell: 1 };
        const rhythm = steady();
        drive(trust, rhythm, out, 4);
        drive(trust, rhythm, out, 3, { beats: false });
        expect(trust.trusted).toBe(false);
        expect(out.phase).toBeCloseTo(1, 5);
    });

    it('does not trust beats whose gaps do not fit the tempo', () => {
        const trust = createBeatTrust(quick);
        const out = { beats: 0, phase: 0, swell: 1 };
        const rhythm = steady(120);
        // Beats at 1 s gaps against an expected 0.5 s, so no stall but a wrong interval.
        for (let t = 0, next = 0; t < 8; t += DT) {
            if (t >= next) {
                rhythm.beatCount++;
                next += 1;
            }
            trust.step(rhythm, DT, out);
        }
        expect(trust.trusted).toBe(false);
    });

    it('needs the known intervals before trusting, and clears them on a counter jump', () => {
        const trust = createBeatTrust(quick);
        const out = { beats: 0, phase: 0, swell: 1 };
        const rhythm = steady();
        rhythm.beatCount = 5;
        trust.step(rhythm, DT, out);
        expect(trust.trusted).toBe(false);
        drive(trust, rhythm, out, 4);
        expect(trust.trusted).toBe(true);
        rhythm.beatCount += 10;
        trust.step(rhythm, DT, out);
        expect(trust.trusted).toBe(false);
        rhythm.beatCount = 0;
        trust.step(rhythm, DT, out);
        expect(trust.trusted).toBe(false);
    });

    it('keeps trust between the exit and enter confidences (hysteresis)', () => {
        const { enterConfidence, exitConfidence } = bassInkConfig.bounce.trust;
        const mid = (enterConfidence + exitConfidence) / 2;
        const out = { beats: 0, phase: 0, swell: 1 };
        const cold = createBeatTrust(quick);
        const coldRhythm = steady(120, mid);
        drive(cold, coldRhythm, out, 4);
        expect(cold.trusted).toBe(false);
        const warm = createBeatTrust({ ...quick, exitHoldSeconds: 8 });
        const warmRhythm = steady(120, 0.9);
        drive(warm, warmRhythm, out, 4);
        warmRhythm.tempoConfidence = mid;
        drive(warm, warmRhythm, out, 2);
        expect(warm.trusted).toBe(true);
    });

    it('crossfades over about one beat with weights that sum to 1 and move no more than 10% a frame', () => {
        const trust = createBeatTrust(quick);
        const out = { beats: 0, phase: 0, swell: 1 };
        const rhythm = steady(120);
        drive(trust, rhythm, out, 4);
        let previous = out.beats;
        let frames = 0;
        rhythm.tempoConfidence = 0;
        while (out.beats > 0.001 && frames < 200) {
            trust.step(rhythm, DT, out);
            expect(sum(out)).toBeCloseTo(1, 9);
            expect(Math.abs(out.beats - previous)).toBeLessThanOrEqual(0.1);
            previous = out.beats;
            frames++;
        }
        // 0.5 s per beat at 120 bpm: about 30 frames, within the 0.8 to 1.2 beat window (plus the stall delay).
        expect(frames).toBeGreaterThanOrEqual(24);
        expect(frames).toBeLessThanOrEqual(40);
    });

    it('waits out a short failure before leaving the beats, but not a lost tempo', () => {
        const trust = createBeatTrust();
        const out = { beats: 0, phase: 0, swell: 1 };
        const rhythm = steady();
        drive(trust, rhythm, out, 4);
        rhythm.tempoConfidence = 0;
        drive(trust, rhythm, out, 3);
        expect(trust.trusted).toBe(true);
        drive(trust, rhythm, out, bassInkConfig.bounce.trust.exitHoldSeconds);
        expect(trust.trusted).toBe(false);
        rhythm.tempoConfidence = 0.9;
        drive(trust, rhythm, out, 4);
        expect(trust.trusted).toBe(true);
        rhythm.bpm = 0;
        trust.step(rhythm, DT, out);
        expect(trust.trusted).toBe(false);
    });

    it('ignores a bad dt and resets to the swell', () => {
        const trust = createBeatTrust(quick);
        const out = { beats: 0, phase: 0, swell: 1 };
        const rhythm = steady();
        drive(trust, rhythm, out, 4);
        trust.step(rhythm, Number.NaN, out);
        trust.step(rhythm, -1, out);
        expect(sum(out)).toBeCloseTo(1, 9);
        trust.reset();
        trust.step(rhythm, 0, out);
        expect(trust.trusted).toBe(false);
        expect(out.swell).toBe(1);
    });
});

describe('dominantMode', () => {
    it('picks the largest weight and breaks ties beats, then phase, then swell', () => {
        expect(dominantMode({ beats: 0.2, phase: 0.3, swell: 0.5 })).toBe(2);
        expect(dominantMode({ beats: 0.2, phase: 0.5, swell: 0.3 })).toBe(1);
        expect(dominantMode({ beats: 0.5, phase: 0.2, swell: 0.3 })).toBe(0);
        expect(dominantMode({ beats: 1 / 3, phase: 1 / 3, swell: 1 / 3 })).toBe(0);
        expect(dominantMode({ beats: 0, phase: 0.5, swell: 0.5 })).toBe(1);
    });

    it('leaves the beats within two periods of a stalled counter with the default hold', () => {
        const trust = createBeatTrust();
        const rhythm = steady();
        const out: BounceWeights = { beats: 0, phase: 0, swell: 1 };
        drive(trust, rhythm, out, 8);
        expect(trust.trusted).toBe(true);
        // The counter stops; 2 periods at 120 bpm is 1 s, far under the 8 s hold.
        drive(trust, rhythm, out, 1.2, { beats: false });
        expect(trust.trusted).toBe(false);
    });
});
