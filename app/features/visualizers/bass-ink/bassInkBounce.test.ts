import { describe, expect, it } from 'vitest';
import { SECTION_PHASE } from '../../rhythm/sectionEnergy';
import { bassInkConfig } from './bassInkConfig';
import {
    composeBassInkBounce,
    createBeatPulse,
    createSectionReadout,
    glidePhaseScale,
    phasePulseFrom,
    phaseScaleFor,
} from './bassInkBounce';

describe('composeBassInkBounce', () => {
    it('blends the three sources by their weights, weights the phase by presence and clamps', () => {
        const w = { beats: 0.5, phase: 0.25, swell: 0.25 };
        expect(composeBassInkBounce(w, 1, 1, 1, 1, 1)).toBeCloseTo(1, 9);
        expect(composeBassInkBounce(w, 0.4, 0.8, 0.5, 0.2, 1)).toBeCloseTo(0.2 + 0.1 + 0.05, 9);
        expect(composeBassInkBounce({ beats: 1, phase: 0, swell: 0 }, 2, 0, 0, 0, 1)).toBe(1);
        expect(composeBassInkBounce({ beats: 1, phase: 0, swell: 0 }, -1, 0, 0, 0, 1)).toBe(0);
    });

    it('differs between sections by exactly the ratio of the phase scales for the same beat input (AC7)', () => {
        const w = { beats: 1, phase: 0, swell: 0 };
        const warm = composeBassInkBounce(w, 0.8, 0, 1, 0, phaseScaleFor(SECTION_PHASE.warmUp, true));
        const cool = composeBassInkBounce(w, 0.8, 0, 1, 0, phaseScaleFor(SECTION_PHASE.coolDown, true));
        const peak = composeBassInkBounce(w, 0.8, 0, 1, 0, phaseScaleFor(SECTION_PHASE.peak, true));
        expect(warm / peak).toBeCloseTo(bassInkConfig.bounce.phaseScale[0] / bassInkConfig.bounce.phaseScale[2], 9);
        expect(cool / peak).toBeCloseTo(bassInkConfig.bounce.phaseScale[3] / bassInkConfig.bounce.phaseScale[2], 9);
        expect(warm).toBeLessThan(peak);
    });

    it('moves at most a tenth of full scale per 60 Hz frame across the mode switch and the scale glide, with the beat pulse held constant (AC5; beat hits themselves are not bounded)', () => {
        // A realistic 60 Hz run: the weights cross over one beat from beats to phase while the phase scale glides from the
        // peak to cool-down, with the beat pulse at its full height and the phase pulse at its worst.
        const frames = 120;
        let previous = Number.NaN;
        let scale = 1;
        const target = phaseScaleFor(SECTION_PHASE.coolDown, true);
        let worst = 0;
        for (let i = 0; i <= frames; i++) {
            const share = Math.min(1, i / 30);
            const weights = { beats: 1 - share, phase: share, swell: 0 };
            scale = glidePhaseScale(scale, target, 1 / 60);
            const value = composeBassInkBounce(weights, 1, 0.5, 1, 0, scale);
            if (!Number.isNaN(previous)) worst = Math.max(worst, Math.abs(value - previous));
            previous = value;
        }
        expect(worst).toBeLessThanOrEqual(0.1);
    });
});

describe('phasePulseFrom', () => {
    it('peaks at the beat, falls half a beat away and is 0 without a phase', () => {
        expect(phasePulseFrom(0)).toBeCloseTo(1, 9);
        expect(phasePulseFrom(1)).toBeCloseTo(1, 9);
        expect(phasePulseFrom(0.5)).toBeCloseTo(0, 9);
        expect(phasePulseFrom(0.1)).toBeGreaterThan(phasePulseFrom(0.25));
        expect(phasePulseFrom(undefined)).toBe(0);
        expect(phasePulseFrom(Number.NaN)).toBe(0);
    });
});

describe('createBeatPulse', () => {
    const DT = 1 / 60;

    it('treats the first counter as a start, expands over an eased attack and decays without a period', () => {
        const pulse = createBeatPulse();
        expect(pulse.step(7, DT)).toBe(0);
        expect(pulse.step(7, DT)).toBe(0);
        // An eased expand, not a one-frame jump: the first frame is part of the way up, then it reaches 1.
        const first = pulse.step(8, DT);
        expect(first).toBeGreaterThan(0.2);
        expect(first).toBeLessThan(0.9);
        let peak = first;
        for (let i = 0; i < 4; i++) peak = Math.max(peak, pulse.step(8, DT));
        expect(peak).toBe(1);
        // Without a period the decay uses its own time constant.
        const decay = bassInkConfig.bounce.beatPulse.decaySeconds;
        const before = pulse.value;
        pulse.step(8, decay);
        expect(pulse.value).toBeCloseTo(before * Math.exp(-1), 6);
    });

    it('expands after each beat and is back near rest before the next one, at slow and fast tempos', () => {
        for (const bpm of [90, 120, 175]) {
            const period = 60 / bpm;
            const pulse = createBeatPulse();
            pulse.step(0, DT, period);
            let count = 0;
            let sinceBeat = 0;
            let peakAt = -1;
            let peak = 0;
            for (let frame = 0; frame < Math.round(8 * period * 60); frame++) {
                sinceBeat += DT;
                if (sinceBeat >= period) {
                    // Just before each new beat, the last one has fallen back.
                    if (count > 0) expect(pulse.value).toBeLessThan(0.05);
                    sinceBeat -= period;
                    count++;
                    peak = 0;
                    peakAt = -1;
                }
                const value = pulse.step(count, DT, period);
                if (value > peak) {
                    peak = value;
                    peakAt = sinceBeat;
                }
                if (count > 0 && sinceBeat + DT >= period) {
                    // One full expand per beat, peaking 0.03 to 0.08 s after it.
                    expect(peak).toBe(1);
                    expect(peakAt).toBeGreaterThanOrEqual(0.03);
                    expect(peakAt).toBeLessThanOrEqual(0.08);
                }
            }
            expect(count).toBeGreaterThan(5);
        }
    });

    it('restarts the expand from where it is when a beat comes early, without a step', () => {
        const pulse = createBeatPulse();
        pulse.step(0, DT, 0.5);
        for (let i = 0; i < 6; i++) pulse.step(1, DT, 0.5);
        const before = pulse.value;
        expect(pulse.step(2, DT, 0.5)).toBeGreaterThanOrEqual(before);
        // A bad period is ignored, and a 0 attack reaches the top at once.
        expect(Number.isFinite(pulse.step(2, DT, Number.NaN))).toBe(true);
        const instant = createBeatPulse({ ...bassInkConfig.bounce.beatPulse, attackSeconds: 0 });
        instant.step(0, DT);
        expect(instant.step(1, DT)).toBe(1);
    });

    it('ignores a rewound counter and a bad dt, and resets', () => {
        const pulse = createBeatPulse();
        pulse.step(5, DT);
        pulse.step(6, DT);
        pulse.step(6, Number.NaN);
        pulse.step(2, DT);
        expect(pulse.value).toBeGreaterThanOrEqual(0);
        pulse.reset();
        expect(pulse.value).toBe(0);
        expect(pulse.step(9, DT)).toBe(0);
    });
});

describe('phaseScaleFor, glidePhaseScale and the readout', () => {
    it('is 1 when disabled or unknown and the configured scale otherwise', () => {
        expect(phaseScaleFor(SECTION_PHASE.warmUp, false)).toBe(1);
        expect(phaseScaleFor(undefined, true)).toBe(1);
        expect(phaseScaleFor(SECTION_PHASE.buildUp, true)).toBe(bassInkConfig.bounce.phaseScale[1]);
        expect(phaseScaleFor(9 as never, true)).toBe(1);
    });

    it('glides toward the target and holds on a bad dt', () => {
        expect(glidePhaseScale(1, 0.5, 0)).toBe(1);
        expect(glidePhaseScale(1, 0.5, Number.NaN)).toBe(1);
        const after = glidePhaseScale(1, 0.5, 1);
        expect(after).toBeLessThan(1);
        expect(after).toBeGreaterThan(0.5);
    });

    it('creates a readout in the swell mode at warm-up', () => {
        expect(createSectionReadout()).toEqual({ level: 0, trend: 0, phase: 0, bounceMode: 2 });
    });
});
