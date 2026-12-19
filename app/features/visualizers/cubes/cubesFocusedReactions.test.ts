import { afterEach, describe, expect, it } from 'vitest';
import { createRhythmState } from '~/features/rhythm/types';
import { type BassSwell, createSwellBump, swellFromBump } from '~/features/visualizers/shared/reactions/bassSwell';
import { reactionConfig } from '~/features/visualizers/shared/reactions/reactionConfig';
import { CubesFocusedReactions, type CubesReactionInput } from './cubesFocusedReactions';

const DT = 1 / 60;

function setup(overrides: Partial<CubesReactionInput> = {}) {
    const rhythm = createRhythmState();
    const input: CubesReactionInput = {
        gateInput: 0.1,
        presence: 0.8,
        bassLevel: 0.4,
        mids: 0.4,
        highs: 0.3,
        rhythm,
        hasSource: true,
        reducedMotion: false,
        ...overrides,
    };
    rhythm.bandOnsets[0] = 0.5;
    const reactions = new CubesFocusedReactions();
    const { frame } = reactions;
    // Steps `seconds` at 60 fps and calls `each` after every frame.
    const play = (seconds: number, each?: (time: number) => void) => {
        for (let i = 1; i <= Math.round(seconds * 60); i++) {
            reactions.step(input, DT);
            each?.(i * DT);
        }
    };
    return { rhythm, input, reactions, frame, play };
}

describe('CubesFocusedReactions', () => {
    afterEach(() => {
        reactionConfig.sectionPhase.enabled = true;
    });

    it('writes one frame in place', () => {
        const { reactions, input, frame } = setup();
        expect(reactions.step(input, DT)).toBe(frame);
        expect(reactions.step(input, DT)).toBe(frame);
    });

    it("gives bass-ink's swell for the same bass, and exactly none without a bass", () => {
        const { input, frame, play } = setup();
        const presence = { presence: input.presence };
        const bump = createSwellBump(presence);
        const expected: BassSwell = { swell: 0, glow: 0, raw: 0 };
        let most = 0;
        play(4, (time) => {
            swellFromBump(0, bump.step(input.gateInput, DT), presence.presence, expected);
            expect(frame.swell).toBe(expected.swell);
            most = Math.max(most, frame.swell);
            input.gateInput = time % 0.5 < 0.1 ? 0.12 : 0.1;
        });
        expect(most).toBeGreaterThan(0.2);
        input.presence = 0;
        play(0.5, () => expect(frame.swell).toBe(0));
    });

    it('pulses on a hit of the high band, not while the music is silent', () => {
        const { rhythm, input, frame, play } = setup();
        play(0.5);
        rhythm.bandOnsets[2] = 1;
        let most = 0;
        play(0.2, () => (most = Math.max(most, frame.centerPulse)));
        expect(most).toBeGreaterThan(0.5);
        rhythm.bandOnsets[2] = 0;
        input.bassLevel = 0;
        input.highs = 0;
        play(4);
        rhythm.bandOnsets[2] = 1;
        play(0.2, () => expect(frame.centerPulse).toBeLessThan(0.001));
    });

    it('pulses less and later under reduced motion, and holds the breath', () => {
        const peak = (reducedMotion: boolean) => {
            const { rhythm, frame, play } = setup({ reducedMotion });
            play(0.5);
            rhythm.bandOnsets[2] = 1;
            let most = 0;
            play(0.3, () => (most = Math.max(most, frame.centerPulse)));
            return { most, breath: frame.breath };
        };
        const reduced = peak(true);
        expect(reduced.most).toBeGreaterThan(0);
        expect(reduced.most).toBeLessThan(peak(false).most * 0.7);
        expect(reduced.breath).toBe(0);
    });

    it('glides the pulse to the size of the section phase, under 0.01 a frame', () => {
        // Hits so dense that the pulse itself stays full: what is left to see is the phase's scale.
        const sizes = (enabled: boolean) => {
            reactionConfig.sectionPhase.enabled = enabled;
            const { rhythm, frame, play } = setup();
            const out: number[] = [];
            let on = false;
            play(6, () => {
                on = !on;
                rhythm.bandOnsets[2] = on ? 1 : 0;
                out.push(frame.centerPulse);
            });
            return out;
        };
        const plain = sizes(false);
        const scaled = sizes(true);
        const scale = scaled.map((value, i) => value / plain[i]).slice(30);
        for (let i = 1; i < scale.length; i++) expect(Math.abs(scale[i] - scale[i - 1])).toBeLessThan(0.01);
        // It shrank in the quieter warm-up the set starts with, and grew back with the loud music after it.
        expect(Math.min(...scale)).toBeLessThan(0.9);
        expect(scale.at(-1)).toBeCloseTo(1, 1);
    });

    it('breathes between 0 and 1 over four seconds, whatever the tempo', () => {
        const { rhythm, frame, play } = setup();
        Object.assign(rhythm, { bpm: 174, beatPhase: 0.4, tempoConfidence: 1 });
        play(2);
        expect(frame.breath).toBeCloseTo(1, 3);
        play(2);
        expect(frame.breath).toBeCloseTo(0, 3);
    });

    // A groove, a breakdown without bass or kicks, and the bass back with a kick.
    function buildAndDrop() {
        const run = setup();
        const { input, rhythm, play } = run;
        play(12);
        input.bassLevel = 0.1;
        rhythm.bandOnsets[0] = 0;
        play(6);
        const tension = run.frame.tension;
        const before = run.reactions.leadingPattern;
        input.bassLevel = 0.6;
        rhythm.bandOnsets[0] = 1;
        return { ...run, tension, before };
    }

    it('tightens through a build and changes the pattern at the drop, never by a jump', () => {
        const { reactions, frame, play, tension, before } = buildAndDrop();
        expect(tension).toBeGreaterThan(0.1);
        expect(before).toBe(0);
        const last = Float32Array.from(frame.patternWeights);
        play(4, () => {
            frame.patternWeights.forEach((weight, i) => {
                expect(Math.abs(weight - last[i])).toBeLessThanOrEqual(DT / 2 + 1e-6);
            });
            last.set(frame.patternWeights);
        });
        expect(frame.tension).toBeLessThan(0.05);
        expect(reactions.leadingPattern).not.toBe(0);
        expect(frame.patternWeights[reactions.leadingPattern]).toBe(1);
    });

    it('keeps the pattern over a lost source, and forgets what it heard', () => {
        const { reactions, frame, input, play } = buildAndDrop();
        play(4);
        const shown = reactions.leadingPattern;
        input.hasSource = false;
        reactions.resetSource();
        reactions.step(input, DT);
        expect(frame.swell).toBe(0);
        expect(frame.centerPulse).toBe(0);
        expect(frame.phase).toBe(0);
        expect(reactions.leadingPattern).toBe(shown);
    });

    it('releases to columns and then reports the plain grid', () => {
        const { reactions, play } = buildAndDrop();
        play(4);
        const first = reactions.release(DT)!;
        expect(first[0]).toBeGreaterThan(0);
        expect(first[0]).toBeLessThan(0.05);
        for (let i = 0; i < 40; i++) reactions.release(DT);
        expect(reactions.release(DT)).toBeUndefined();
        expect(reactions.leadingPattern).toBe(0);
    });

    it('starts cold again on restart, easing back to columns', () => {
        const { reactions, frame, play } = buildAndDrop();
        play(4);
        reactions.restart();
        play(0.1);
        expect(frame.patternWeights[0]).toBeGreaterThan(0);
        expect(frame.patternWeights[0]).toBeLessThan(0.3);
        expect(frame.breath).toBeLessThan(0.01);
        // The director is in its warm-up again: the loud music it wakes up in is no drop.
        play(5);
        expect(Array.from(frame.patternWeights)).toEqual([1, 0, 0, 0]);
        expect(frame.tension).toBe(0);
    });

    it('stays finite and in range for bad input', () => {
        const { reactions, input, frame } = setup();
        const bad = { gateInput: Number.NaN, presence: Infinity, bassLevel: Number.NaN, mids: -3, highs: Number.NaN };
        for (const seconds of [DT, Number.NaN, -1, 60]) {
            reactions.step({ ...input, ...bad }, seconds);
            for (const value of [
                frame.swell,
                frame.centerPulse,
                frame.breath,
                frame.tension,
                ...frame.patternWeights,
            ]) {
                expect(value).toBeGreaterThanOrEqual(0);
                expect(value).toBeLessThanOrEqual(1);
            }
        }
        reactions.step(input, DT);
        expect(Number.isFinite(frame.swell)).toBe(true);
    });
});
