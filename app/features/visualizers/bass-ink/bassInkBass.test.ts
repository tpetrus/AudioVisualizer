import { describe, expect, it } from 'vitest';
import { BassBump, GATE_BASS_BUMP } from '~/features/audio/hub/bassBump';
import { type BassSwell, createBassInkSwellBump, LayerKicks, swellFromBump } from './bassInkBass';
import { bassInkSceneConfig } from './bassInkSceneConfig';

const DT = 1 / 60;

describe('LayerKicks', () => {
    const { kickArm, kickRearm, kickMinIntervalSeconds } = bassInkSceneConfig.bass;

    it('starts a kick when the layer rises through the arm level, once per hit, with its value', () => {
        const kicks = new LayerKicks();
        kicks.step(0, 0);
        kicks.step(0.8, 0.016);
        expect(kicks.bumpCount).toBe(1);
        expect(kicks.bumpTarget).toBe(0.8);
        expect(kicks.weight).toBe(1);
        // Held high, and wobbling above the re-arm level, it is still the same hit.
        kicks.step(1, 0.032);
        kicks.step(kickRearm + 0.01, 0.3);
        kicks.step(0.9, 0.35);
        expect(kicks.bumpCount).toBe(1);
        // Below the re-arm level, the next rise is a new hit.
        kicks.step(0, 0.4);
        kicks.step(kickArm, 0.45);
        expect(kicks.bumpCount).toBe(2);
    });

    it('starts no two kicks closer than the minimum interval', () => {
        const kicks = new LayerKicks();
        kicks.step(1, 0);
        kicks.step(0, kickMinIntervalSeconds / 4);
        kicks.step(1, kickMinIntervalSeconds / 2);
        expect(kicks.bumpCount).toBe(1);
        kicks.step(0, kickMinIntervalSeconds);
        kicks.step(1, kickMinIntervalSeconds * 1.5);
        expect(kicks.bumpCount).toBe(2);
    });

    it('follows the hit up to its peak for kickFollowSeconds, then holds it', () => {
        const { kickFollowSeconds } = bassInkSceneConfig.bass;
        const kicks = new LayerKicks();
        kicks.step(0, 0);
        kicks.step(0.3, 0.01);
        expect(kicks.following).toBe(true);
        expect(kicks.bumpTarget).toBe(0.3);
        kicks.step(0.9, 0.01 + kickFollowSeconds / 2);
        expect(kicks.bumpTarget).toBe(0.9);
        // Falling does not lower it, and past the window nothing raises it.
        kicks.step(0.5, 0.01 + kickFollowSeconds * 0.9);
        expect(kicks.bumpTarget).toBe(0.9);
        kicks.step(1, 0.01 + kickFollowSeconds * 1.5);
        expect(kicks.following).toBe(false);
        expect(kicks.bumpTarget).toBe(0.9);
        expect(kicks.bumpCount).toBe(1);
    });

    it('ignores a bad level or time, and caps the strength at 1', () => {
        const kicks = new LayerKicks();
        kicks.step(Number.NaN, 0);
        kicks.step(1, Number.NaN);
        expect(kicks.bumpCount).toBe(0);
        kicks.step(5, 1);
        expect(kicks.bumpCount).toBe(1);
        expect(kicks.bumpTarget).toBe(1);
    });
});

const swellConfig = bassInkSceneConfig.swell;
const blank = (): BassSwell => ({ swell: 0, glow: 0, raw: 0 });

// A quiet bassline: soft notes twice a second (a smooth rise and fall over 30 frames), each lifting a steady level by
// `depth` of itself, with the bass present the way a bassline's is.
// The unseeded envelope's slow follower needs a few seconds to reach a level, so a steady bassline plays first (as the
// scene's own specs do) and the notes start after it.
const SETTLE_FRAMES = 300;
function notesInput(frame: number, depth: number): number {
    if (frame < SETTLE_FRAMES) return 0.04 * (1 + depth * 0.5);
    const env = 0.5 - 0.5 * Math.cos((2 * Math.PI * (frame - SETTLE_FRAMES)) / 30);
    return 0.04 * (1 + depth * env);
}

interface Run {
    swell: number[];
    glow: number[];
    raw: number[];
}

// Drives the real envelopes at 60 fps over the given inputs and returns what swellFromBump gives each frame.
function run(frames: number, input: (frame: number) => number, presence: (frame: number) => number): Run {
    const gate = new BassBump(GATE_BASS_BUMP);
    const frameState = { presence: 0 };
    const swellBump = createBassInkSwellBump(frameState);
    const out = blank();
    const result: Run = { swell: [], glow: [], raw: [] };
    for (let frame = 0; frame < frames; frame++) {
        frameState.presence = presence(frame);
        const level = input(frame);
        swellFromBump(gate.step(level, DT), swellBump.step(level, DT), frameState.presence, out);
        result.swell.push(out.swell);
        result.glow.push(out.glow);
        result.raw.push(out.raw);
    }
    return result;
}

// Mean per-note (30-frame window) peak-to-trough swing after a settling second.
function meanSwing(values: number[]): number {
    let total = 0;
    let notes = 0;
    for (let start = SETTLE_FRAMES + 60; start + 30 <= values.length; start += 30) {
        const window = values.slice(start, start + 30);
        total += Math.max(...window) - Math.min(...window);
        notes++;
    }
    return total / notes;
}

describe('createBassInkSwellBump', () => {
    it('has the swell margin and gain, and reads the frame presence', () => {
        const frame = { presence: 0 };
        const bump = createBassInkSwellBump(frame);
        // With no presence the pulse stays 0 however the input rises; with it, the same rise bumps.
        for (let i = 0; i < 120; i++) bump.step(0.1, DT);
        for (let i = 0; i < 10; i++) bump.step(0.3, DT);
        expect(bump.pulse).toBe(0);
        frame.presence = 1;
        for (let i = 0; i < 5; i++) bump.step(0.9, DT);
        expect(bump.pulse).toBeGreaterThan(0);
    });
});

describe('swellFromBump', () => {
    it('gives quiet bass notes a clear swing, where the gate bump alone barely moves', () => {
        const result = run(
            SETTLE_FRAMES + 300,
            (frame) => notesInput(frame, 0.35),
            () => 1,
        );
        expect(meanSwing(result.swell)).toBeGreaterThanOrEqual(0.35);
        // The old behavior: the swell was the gate bump itself.
        expect(meanSwing(result.raw)).toBeLessThan(0.1);
    });

    it('swings more still on a thumpy bass, and stays within 0..1', () => {
        const result = run(
            300,
            (frame) => (frame % 30 < 4 ? 0.8 : 0.1),
            () => 1,
        );
        expect(Math.max(...result.swell)).toBeGreaterThan(0.9);
        expect(Math.min(...result.swell)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...result.swell)).toBeLessThanOrEqual(1);
    });

    it('rests at exactly 0 in silence and with mids only', () => {
        const silent = run(
            300,
            () => 0,
            () => 0,
        );
        expect(Math.max(...silent.swell)).toBe(0);
        // Mids only: a tiny gate input that wobbles and no bass presence.
        const mids = run(
            300,
            (frame) => 0.004 * (1 + 0.5 * Math.sin(frame / 3)),
            () => 0,
        );
        expect(Math.max(...mids.swell)).toBe(0);
        // Even a loud rise in the input shows nothing while the bass is not there.
        const loudMids = run(
            300,
            (frame) => notesInput(frame, 0.35),
            () => swellConfig.presenceLo * 0.99,
        );
        expect(Math.max(...loudMids.swell)).toBe(0);
    });

    it('does not flicker when the presence hovers between its two levels', () => {
        const mid = (swellConfig.presenceLo + swellConfig.presenceHi) / 2;
        const result = run(
            600,
            (frame) => notesInput(frame, 0.35),
            (frame) => mid + 0.01 * Math.sin(frame * 2.1),
        );
        let worst = 0;
        for (let i = 1; i < result.swell.length; i++) {
            worst = Math.max(worst, Math.abs(result.swell[i] - result.swell[i - 1]));
        }
        // The bump itself moves by up to this much a frame; the presence's wobble adds only a small step.
        const noWobble = run(
            600,
            (frame) => notesInput(frame, 0.35),
            () => mid,
        );
        let base = 0;
        for (let i = 1; i < noWobble.swell.length; i++) {
            base = Math.max(base, Math.abs(noWobble.swell[i] - noWobble.swell[i - 1]));
        }
        expect(worst - base).toBeLessThan(0.05);
    });

    it('keeps the glow and the raw swell as the unshaped gate bump', () => {
        const out = blank();
        for (const bump of [0, 0.1, 0.37, 0.5, 0.99, 1]) {
            swellFromBump(bump, 1, 1, out);
            expect(out.glow).toBe(bump);
            expect(out.raw).toBe(bump);
        }
        swellFromBump(-1, 1, 1, out);
        expect(out.glow).toBe(0);
        swellFromBump(5, 1, 1, out);
        expect(out.raw).toBe(1);
    });

    it('lets the glow still fall below its re-arm level between hits under a steady bass', () => {
        const result = run(
            600,
            (frame) => (frame % 30 < 4 ? 0.5 : 0.1),
            () => 1,
        );
        const tail = result.glow.slice(120);
        expect(Math.max(...tail)).toBeGreaterThan(bassInkSceneConfig.bass.glowArm);
        expect(Math.min(...tail)).toBeLessThan(bassInkSceneConfig.bass.glowRearm);
    });

    it('reads non-finite inputs as 0', () => {
        const out = blank();
        for (const bad of [Number.NaN, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]) {
            out.swell = out.glow = out.raw = 1;
            swellFromBump(bad, bad, bad, out);
            expect(out).toEqual({ swell: 0, glow: 0, raw: 0 });
        }
        // A bad presence alone rests the swell but leaves the glow and the raw swell with the bump.
        swellFromBump(0.5, 0.5, Number.NaN, out);
        expect(out).toEqual({ swell: 0, glow: 0.5, raw: 0.5 });
        // A bad swell bump with the bass present is the floor.
        swellFromBump(0.5, Number.NaN, 1, out);
        expect(out.swell).toBeCloseTo(swellConfig.floor, 10);
    });

    it('is 1 at most for a full bump with the bass present and the floor for none', () => {
        const out = blank();
        swellFromBump(0, 1, 1, out);
        expect(out.swell).toBe(1);
        swellFromBump(0, 0, 1, out);
        expect(out.swell).toBeCloseTo(swellConfig.floor, 10);
    });
});
