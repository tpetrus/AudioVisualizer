import { describe, expect, it } from 'vitest';
import {
    CUBES_ACCENT_TINTS,
    createAccentTintState,
    createCubesFocusedState,
    focusedSpin,
    resetCubesFocusedState,
    stepAccentTint,
    stepCubesFocused,
    newestKickAge,
    type FocusedLevelsInput,
    type FocusedResponse,
} from './cubesFocused';

const RESPONSE: FocusedResponse = { sensitivity: 0.6, smoothing: 0.85 };
const REST: FocusedLevelsInput = { swell: 0, pulse: 0, tension: 0, kick: 0, snare: 0 };
const FRAME = 1 / 60;
const COLUMNS = 21;

// A grid and its ripples, stepped frame by frame.
function grid(columns = COLUMNS) {
    const levels = new Float32Array(columns);
    const state = createCubesFocusedState();
    const step = (layers: FocusedLevelsInput, response = RESPONSE, seconds = FRAME) =>
        stepCubesFocused(levels, layers, response, state, seconds);
    return { levels, state, step };
}

function settle(layers: FocusedLevelsInput, response = RESPONSE): Float32Array {
    const { levels, step } = grid();
    for (let i = 0; i < 60; i++) step(layers, response);
    return levels;
}

// The column a ring is highest at, from the middle (0) outward.
const peakColumn = (levels: Float32Array) => levels.indexOf(Math.max(...levels));

// One hit of the layer: a frame at the hit's value, then the layer falls back to rest. Returns the grid after `frames`.
function hit(layer: 'kick' | 'snare', frames: number, value = 1) {
    const g = grid();
    g.step({ ...REST, [layer]: value });
    for (let i = 1; i < frames; i++) g.step(REST);
    return g;
}

describe('stepCubesFocused', () => {
    it('leaves every column at 0 at rest', () => {
        expect(Array.from(settle(REST))).toEqual(new Array(COLUMNS).fill(0));
    });

    it('snaps a falling level to exactly 0 rather than decaying forever', () => {
        const { levels, step } = grid();
        for (let i = 0; i < 60; i++) step({ ...REST, swell: 1 });
        for (let i = 0; i < 400; i++) step(REST);
        expect(Array.from(levels)).toEqual(new Array(COLUMNS).fill(0));
    });

    describe("the swell's mound", () => {
        it('is highest in the middle and falls to 0 toward the edges', () => {
            const levels = settle({ ...REST, swell: 1 });
            expect(levels[0]).toBeCloseTo(0.8, 5);
            for (let column = 1; column < COLUMNS; column++) {
                expect(levels[column]).toBeLessThanOrEqual(levels[column - 1]);
            }
            expect(levels[COLUMNS - 1]).toBe(0);
        });

        it('grows wider and taller with the swell', () => {
            const quiet = settle({ ...REST, swell: 0.3 });
            const loud = settle({ ...REST, swell: 1 });
            expect(loud[0]).toBeGreaterThan(quiet[0]);
            const width = (levels: Float32Array) => levels.filter((level) => level > 0.01).length;
            expect(width(loud)).toBeGreaterThan(width(quiet));
        });
    });

    describe("the high band's pulse", () => {
        it('stands alone up to 0.6 of a column, inside the inner fifth', () => {
            const levels = settle({ ...REST, pulse: 1 });
            expect(levels[0]).toBeCloseTo(0.6, 5);
            levels.forEach((level, column) => {
                if (column / (COLUMNS - 1) >= 0.2) expect(level).toBe(0);
            });
        });

        it('still shows above a loud bass', () => {
            for (const swell of [0.8, 0.9, 1]) {
                const without = settle({ ...REST, swell })[0];
                const withPulse = settle({ ...REST, swell, pulse: 1 })[0];
                expect(withPulse - without).toBeGreaterThanOrEqual(0.15);
            }
        });
    });

    describe("a build's tension", () => {
        const width = (levels: Float32Array) => levels.filter((level) => level > 0.01).length;

        it('narrows the mound by up to 40 percent, in proportion, and keeps its height', () => {
            const loose = settle({ ...REST, swell: 1 });
            const half = settle({ ...REST, swell: 1, tension: 0.5 });
            const tight = settle({ ...REST, swell: 1, tension: 1 });
            expect(tight[0]).toBeCloseTo(loose[0], 5);
            expect(width(half)).toBeLessThan(width(loose));
            expect(width(tight)).toBeLessThan(width(half));
            // 0.7 of the half-width at rest, 0.42 at full tension.
            tight.forEach((level, column) => {
                if (column / (COLUMNS - 1) >= 0.42) expect(level).toBe(0);
            });
        });

        it.each(['kick', 'snare'] as const)('holds a %s ring inside 60 percent of the grid', (layer) => {
            const g = grid(101);
            const tight = { ...REST, tension: 1 };
            g.step({ ...tight, [layer]: 1 });
            const farthest = (levels: Float32Array) => levels.indexOf(Math.max(...levels)) / 100;
            let most = 0;
            for (let i = 0; i < 40; i++) {
                g.step(tight);
                if (Math.max(...g.levels) > 0.05) most = Math.max(most, farthest(g.levels));
            }
            expect(most).toBeGreaterThan(0.2);
            expect(most).toBeLessThanOrEqual(0.62);
        });
    });

    describe('the kick ripple', () => {
        it('starts in the middle and travels out to the edges', () => {
            expect(peakColumn(hit('kick', 2).levels)).toBeLessThanOrEqual(2);
            const middle = peakColumn(hit('kick', 12).levels);
            const late = peakColumn(hit('kick', 22).levels);
            expect(middle).toBeGreaterThan(2);
            expect(late).toBeGreaterThan(middle);
        });

        it('lifts the whole grid for a moment as the ring sets off, then lets it go', () => {
            expect(hit('kick', 2).levels[COLUMNS - 1]).toBeGreaterThan(0.1);
            // Where the ring has passed, the thump has gone too.
            expect(hit('kick', 20).levels[0]).toBeLessThan(0.05);
        });

        it('sends one ring per hit: a held kick sends no other until it fell back', () => {
            const g = grid();
            for (let i = 0; i < 30; i++) g.step({ ...REST, kick: 1 });
            expect(g.state.kicks.strength.filter((strength) => strength > 0)).toHaveLength(1);
            g.step(REST);
            g.step({ ...REST, kick: 1 });
            expect(g.state.kicks.strength.filter((strength) => strength > 0)).toHaveLength(2);
        });

        it('takes the peak of its first frames as its strength', () => {
            const g = grid();
            g.step({ ...REST, kick: 0.3 });
            g.step({ ...REST, kick: 0.9 });
            expect(g.state.kicks.strength[g.state.kicks.newest]).toBeCloseTo(0.9, 6);
            // Past its first 0.06 s the ring keeps its strength, whatever the layer does.
            for (let i = 0; i < 4; i++) g.step({ ...REST, kick: 0.5 });
            for (let i = 0; i < 10; i++) g.step({ ...REST, kick: 1 });
            expect(g.state.kicks.strength[g.state.kicks.newest]).toBeCloseTo(0.9, 6);
        });

        it('ignores a hit below the trigger', () => {
            expect(Math.max(...hit('kick', 5, 0.2).levels)).toBe(0);
        });

        it('frees its slot once it has left the grid, and reuses the oldest when too many run at once', () => {
            const g = hit('kick', 40);
            expect(g.state.kicks.strength.every((strength) => strength === 0)).toBe(true);
            const busy = grid();
            for (let i = 0; i < 10; i++) {
                busy.step({ ...REST, kick: 1 });
                busy.step(REST);
            }
            // Eight slots: the ninth and tenth hits took slots 0 and 1 again.
            expect(busy.state.kicks.newest).toBe(1);
        });
    });

    it('starts a snare ring at the edges and sends it in, lower than a kick', () => {
        const early = peakColumn(hit('snare', 2).levels);
        const late = peakColumn(hit('snare', 14).levels);
        expect(early).toBeGreaterThanOrEqual(COLUMNS - 3);
        expect(late).toBeLessThan(early);
        expect(Math.max(...hit('snare', 8).levels)).toBeLessThan(Math.max(...hit('kick', 8).levels));
    });

    it('takes the tallest of the mound, the rings and the thump, never their sum', () => {
        // In the middle on the first frame: the mound 0.24, the kick's ring 0.3 and its thump 0.09 all overlap, and
        // nothing is near the clamp. The tallest is 0.3, and the level rises 60% of the way to it.
        const g = grid();
        g.step({ ...REST, swell: 0.3, kick: 0.3 });
        expect(g.levels[0]).toBeCloseTo(0.3 * 0.6, 5);
    });

    it('clears every ring on reset, as if no hit had come yet', () => {
        const g = hit('kick', 3);
        resetCubesFocusedState(g.state);
        expect(g.state.kicks.strength.every((strength) => strength === 0)).toBe(true);
        expect(g.state.kicks.newest).toBe(-1);
        expect(g.state.kicks.next).toBe(0);
        expect(g.state.kicks.armed).toBe(true);
        for (let i = 0; i < 60; i++) g.step(REST);
        expect(Math.max(...g.levels)).toBe(0);
    });

    it('scales with Sensitivity and clamps at 1', () => {
        const low = settle({ ...REST, swell: 0.5 }, { ...RESPONSE, sensitivity: 0.3 });
        const high = settle({ ...REST, swell: 0.5 }, { ...RESPONSE, sensitivity: 1.2 });
        expect(high[0]).toBeGreaterThan(low[0]);
        const loud = settle({ ...REST, swell: 1 }, { ...RESPONSE, sensitivity: 2 });
        expect(Math.max(...loud)).toBeLessThanOrEqual(1);
    });

    it('rises fast and falls by Smoothing, scaled down because the layers already fall on their own', () => {
        const { levels, step } = grid();
        step({ ...REST, swell: 1 });
        const risen = levels[0];
        // 60% of the way up to the mound's 0.8 in one frame.
        expect(risen).toBeCloseTo(0.6 * 0.8, 5);
        step(REST);
        // RESPONSE's Smoothing 0.85 times the focused scale 0.6.
        expect(levels[0]).toBeCloseTo(risen * 0.85 * 0.6, 5);
    });

    it('caps a long step and treats a bad one as no time, so a stall cannot jump a ring across', () => {
        const capped = hit('kick', 1);
        capped.step(REST, RESPONSE, 5);
        const tenth = hit('kick', 1);
        tenth.step(REST, RESPONSE, 0.1);
        expect(capped.state.kicks.age[0]).toBeCloseTo(tenth.state.kicks.age[0], 6);
        const bad = hit('kick', 1);
        bad.step(REST, RESPONSE, Number.NaN);
        bad.step(REST, RESPONSE, -1);
        expect(bad.state.kicks.age[0]).toBe(0);
    });

    it('works in place on the levels it is given, and handles a one-column grid', () => {
        const { levels, step } = grid();
        const before = levels.buffer;
        step({ ...REST, kick: 1 });
        expect(levels.buffer).toBe(before);
        const single = grid(1);
        single.step({ ...REST, swell: 1 });
        expect(single.levels[0]).toBeCloseTo(0.6 * 0.8, 5);
    });

    it('does not read the hats, lead, brightness or the dominant layer: extra fields change no height', () => {
        const base = { ...REST, swell: 0.7 };
        const a = settle(base);
        const b = settle({ ...base, hats: 1, lead: 1, brightness: 1, dominant: 2 } as FocusedLevelsInput);
        expect(Array.from(b)).toEqual(Array.from(a));
    });

    it('treats a NaN or infinite layer as 0 and stays within 0..1', () => {
        const levels = settle({
            swell: Number.NaN,
            pulse: Number.NaN,
            tension: Number.NEGATIVE_INFINITY,
            kick: Number.POSITIVE_INFINITY,
            snare: -1,
        });
        for (const level of levels) {
            expect(Number.isFinite(level)).toBe(true);
            expect(level).toBeGreaterThanOrEqual(0);
            expect(level).toBeLessThanOrEqual(1);
        }
    });
});

describe('newestKickAge', () => {
    it('is null before the first kick, counts from 0 at each one, and is null again after a second', () => {
        const g = grid();
        g.step(REST);
        expect(newestKickAge(g.state)).toBeNull();
        g.step({ ...REST, kick: 1 });
        expect(newestKickAge(g.state)).toBe(0);
        // Past 0.59 s the ring's slot is free, but the age goes on.
        for (let i = 0; i < 45; i++) g.step(REST);
        expect(newestKickAge(g.state)).toBeCloseTo(0.75, 5);
        g.step({ ...REST, kick: 1 });
        expect(newestKickAge(g.state)).toBe(0);
        for (let i = 0; i < 61; i++) g.step(REST);
        expect(newestKickAge(g.state)).toBeNull();
    });

    it('forgets the kick on reset, and a snare is not one', () => {
        const g = hit('kick', 3);
        resetCubesFocusedState(g.state);
        expect(newestKickAge(g.state)).toBeNull();
        expect(newestKickAge(hit('snare', 3).state)).toBeNull();
    });
});

describe('focusedSpin', () => {
    it('spins the raised cubes faster with the hats, and as the panel says without them', () => {
        expect(focusedSpin(0.4, 0)).toBe(0.4);
        expect(focusedSpin(0.4, 1)).toBeCloseTo(1, 6);
        expect(focusedSpin(0.4, Number.NaN)).toBe(0.4);
        expect(focusedSpin(0.4, 5)).toBeCloseTo(1, 6);
    });
});

describe('stepAccentTint', () => {
    it('starts with no tint and keeps none while nothing is dominant', () => {
        const state = createAccentTintState();
        stepAccentTint(state, -1, 0.016);
        expect(state.mix).toBe(0);
    });

    it('treats a step that is not finite as no time, so the mix never becomes NaN', () => {
        const state = createAccentTintState();
        stepAccentTint(state, 1, 0.016);
        const mix = state.mix;
        stepAccentTint(state, 1, Number.NaN);
        stepAccentTint(state, 1, Infinity);
        expect(state.mix).toBe(mix);
        stepAccentTint(state, -1, Number.NaN);
        expect(Number.isNaN(state.mix)).toBe(false);
    });

    it('eases a dominant layer in, up to a cap, in its own style', () => {
        const state = createAccentTintState();
        stepAccentTint(state, 1, 0.016);
        expect(state.index).toBe(1);
        expect(state.mix).toBeGreaterThan(0);
        for (let i = 0; i < 600; i++) stepAccentTint(state, 1, 0.016);
        expect(state.mix).toBeCloseTo(0.4, 5);
    });

    it('fades the old tint out before another layer takes over', () => {
        const state = createAccentTintState();
        for (let i = 0; i < 600; i++) stepAccentTint(state, 0, 0.016);
        stepAccentTint(state, 2, 0.016);
        expect(state.index).toBe(0);
        expect(state.mix).toBeLessThan(0.4);
        for (let i = 0; i < 600; i++) stepAccentTint(state, 2, 0.016);
        expect(state.index).toBe(2);
        expect(state.mix).toBeCloseTo(0.4, 5);
    });

    it('fades out when nothing is dominant and ignores an index with no style', () => {
        const state = createAccentTintState();
        for (let i = 0; i < 600; i++) stepAccentTint(state, 0, 0.016);
        for (let i = 0; i < 600; i++) stepAccentTint(state, -1, 0.016);
        expect(state.mix).toBe(0);
        stepAccentTint(state, CUBES_ACCENT_TINTS.length, 0.016);
        expect(state.mix).toBe(0);
    });

    it('clamps a long frame so the color cannot jump', () => {
        const state = createAccentTintState();
        stepAccentTint(state, 0, 5);
        expect(state.mix).toBeCloseTo(0.08, 5);
    });
});
