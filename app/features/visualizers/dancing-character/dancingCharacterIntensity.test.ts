import { describe, expect, it } from 'vitest';
import { SECTION_PHASE } from '~/features/rhythm/sectionEnergy';
import { DROP_LOCKOUT_SECONDS, DROP_MIN_GAP_SECONDS } from './dancingCharacterConfig';
import { createIntensitySignal, type IntensityInput, type IntensitySignal } from './dancingCharacterIntensity';

const FPS = 60;
const BEAT = 30;

// Short made-up songs, one letter per second: G a groove with bass and kicks, g a quiet groove, C the same music with the
// bass and the kick cut, H a cut with rising highs, B bass without kicks, K kicks without bass, S silence.
type Second = 'G' | 'g' | 'C' | 'H' | 'B' | 'K' | 'S';
const SECONDS: Record<Second, { bass: number; mid: number; high: number; presence: number; kicks: boolean }> = {
    G: { bass: 0.9, mid: 0.6, high: 0.5, presence: 0.9, kicks: true },
    g: { bass: 0.55, mid: 0.4, high: 0.3, presence: 0.4, kicks: true },
    C: { bass: 0.2, mid: 0.5, high: 0.4, presence: 0.05, kicks: false },
    H: { bass: 0.2, mid: 0.6, high: 0.75, presence: 0.05, kicks: false },
    B: { bass: 0.8, mid: 0.6, high: 0.5, presence: 0.9, kicks: false },
    K: { bass: 0.2, mid: 0.5, high: 0.4, presence: 0.05, kicks: true },
    S: { bass: 0, mid: 0, high: 0, presence: 0, kicks: false },
};

interface Run {
    signal: IntensitySignal;
    // Seconds at which a drop was counted, and the kick frames before them.
    drops: number[];
    levels: number[];
    phases: number[];
}

function play(song: string, signal = createIntensitySignal()): Run {
    const run: Run = { signal, drops: [], levels: [], phases: [] };
    const levels = { bass: 0, mid: 0, high: 0 };
    const input: IntensityInput = {
        levels,
        presence: 0,
        kickOnset: 0,
        bandOnsets: new Float32Array(3),
        songChangeCount: 0,
    };
    for (let i = 0; i < song.length * FPS; i++) {
        const second = SECONDS[song[Math.floor(i / FPS)] as Second];
        Object.assign(levels, { bass: second.bass, mid: second.mid, high: second.high });
        input.presence = second.presence;
        input.kickOnset = second.kicks && i % BEAT === 0 ? 1 : 0;
        (input.bandOnsets as Float32Array).fill(second.kicks && i % BEAT < 5 ? 1 : 0);
        const before = signal.dropCount;
        signal.step(input, 1 / FPS);
        if (signal.dropCount !== before) run.drops.push(i / FPS);
        run.levels.push(signal.level);
        run.phases.push(signal.phase);
    }
    return run;
}

describe('drops', () => {
    it.each([3, 4, 8])('counts one drop on the kick after a %i s bass cut', (seconds) => {
        const { drops, signal } = play('G'.repeat(8) + 'C'.repeat(seconds) + 'G'.repeat(10));
        expect(drops).toHaveLength(1);
        // The kick itself is the first frame of the second the bass comes back in.
        expect(drops[0] - (8 + seconds)).toBeLessThan(0.25);
        expect(drops[0] - (8 + seconds)).toBeGreaterThanOrEqual(0);
        expect(signal.dropAge).toBeCloseTo(10, 0);
    });

    it('counts one drop at the end of a build-up, for a cut too short to count on its own', () => {
        // The build-up's own cut is ended by a bar of bass; then a one second gap before the drop.
        const long = play('G'.repeat(8) + 'H'.repeat(12) + 'G'.repeat(4));
        expect(long.drops).toHaveLength(1);
        expect(long.signal.phase).toBe(SECTION_PHASE.peak);
    });

    it.each([3, 5])('counts one drop after %i s of silence within a source, without a lockout', (seconds) => {
        const { drops } = play('G'.repeat(10) + 'S'.repeat(seconds) + 'G'.repeat(6));
        expect(drops).toHaveLength(1);
        expect(drops[0] - (10 + seconds)).toBeLessThan(0.25);
        expect(drops[0] - (10 + seconds)).toBeGreaterThanOrEqual(0);
    });

    it('counts the arrival at the end of a long intro', () => {
        expect(play('C'.repeat(20) + 'GGGG').drops).toHaveLength(1);
    });

    it('waits for the kick when the bass comes back first', () => {
        const { drops } = play('G'.repeat(8) + 'CCCC' + 'BB' + 'GGG');
        expect(drops).toHaveLength(1);
        expect(drops[0]).toBeCloseTo(14, 1);
    });

    it('forgets a cut when the kick stays away long after the bass is back', () => {
        expect(play('G'.repeat(8) + 'CCCC' + 'BBBBB' + 'GGG').drops).toHaveLength(0);
    });

    it('ignores kicks that bring no bass, and still hears the real drop after them', () => {
        const { drops } = play('G'.repeat(8) + 'CC' + 'KK' + 'G'.repeat(3));
        expect(drops).toHaveLength(1);
        expect(drops[0]).toBeCloseTo(12, 1);
    });

    it.each([
        ['a steady groove', 'G'.repeat(30)],
        ['kicks that pause while the bass plays on', 'GGGGGG' + 'BBB' + 'GGG' + 'BBBB' + 'GGG'],
        ['a one second cut', 'G'.repeat(8) + 'C' + 'GGGG'],
        ['a peak reached gradually', 'g'.repeat(12) + 'G'.repeat(12)],
        ['the first kick of a new source', 'S'.repeat(10) + 'GGGG'],
        ['the first kick after an audible intro without bass', 'H'.repeat(6) + 'GGGG'],
        ['a break in the first seconds of a source', 'G' + 'CC' + 'GG'],
    ])('counts none for %s', (_name, song) => {
        expect(play(song).drops).toEqual([]);
    });

    it('keeps at least DROP_MIN_GAP_SECONDS between drops, and does not count the skipped one later', () => {
        const { drops } = play('G'.repeat(8) + 'CCC' + 'GG' + 'CCC' + 'G'.repeat(12));
        expect(drops).toHaveLength(1);
        const far = play('G'.repeat(8) + 'CCC' + 'G'.repeat(DROP_MIN_GAP_SECONDS) + 'CCC' + 'GG');
        expect(far.drops).toHaveLength(2);
    });

    it('leaves the peak look to a weak drop as well: the age runs on whatever the section does', () => {
        const { drops, signal } = play('G'.repeat(8) + 'CCCC' + 'ggggg');
        expect(drops).toHaveLength(1);
        expect(signal.dropAge).toBeGreaterThan(4);
        expect(signal.dropAge).toBeLessThan(6);
    });

    it('ends the running drop once the music has gone silent', () => {
        const { signal } = play('G'.repeat(8) + 'CCC' + 'GG' + 'SS');
        expect(signal.dropCount).toBe(1);
        expect(signal.dropAge).toBe(Infinity);
    });
});

describe('the section', () => {
    it('promotes to peak at once on a drop, long before the smoothed level would', () => {
        const { phases, drops } = play('G'.repeat(8) + 'C'.repeat(6) + 'GG');
        expect(phases[14 * FPS - 1]).not.toBe(SECTION_PHASE.peak);
        const peak = phases.findIndex((phase, i) => i >= 14 * FPS && phase === SECTION_PHASE.peak);
        expect(peak / FPS - drops[0]).toBeLessThan(0.1);
    });

    it('builds through a long cut with rising highs and lets go at the drop', () => {
        const signal = createIntensitySignal();
        play('G'.repeat(8) + 'H'.repeat(12), signal);
        expect(signal.build).toBeGreaterThan(0.6);
        play('G', signal);
        expect(signal.build).toBeLessThan(0.1);
    });

    it('eases: the level never moves faster than its limits and returns to 0 without a source', () => {
        const signal = createIntensitySignal();
        const { levels } = play('G'.repeat(8) + 'C'.repeat(4) + 'GGGG', signal);
        for (let i = 1; i < levels.length; i++) {
            expect(Math.abs(levels[i] - levels[i - 1])).toBeLessThanOrEqual(1 / FPS + 1e-9);
        }
        expect(signal.level).toBeGreaterThan(0.6);
        const input: IntensityInput = {
            levels: undefined,
            presence: 0,
            kickOnset: 0,
            bandOnsets: new Float32Array(3),
            songChangeCount: 0,
        };
        signal.reset();
        const before = signal.level;
        signal.step(input, 1 / FPS);
        expect(before - signal.level).toBeLessThan(0.02);
        for (let i = 0; i < 180; i++) signal.step(input, 1 / FPS);
        expect(signal.level).toBe(0);
        expect(signal.phase).toBe(SECTION_PHASE.warmUp);
    });

    it('reads bad numbers as nothing', () => {
        const signal = createIntensitySignal();
        signal.step(
            { levels: undefined, presence: NaN, kickOnset: NaN, bandOnsets: [NaN], songChangeCount: NaN },
            Number.NaN,
        );
        expect(signal.level).toBe(0);
        expect(signal.dropCount).toBe(0);
    });
});

describe('reset', () => {
    it('keeps the drop count, forgets the drop and locks the first seconds of the next source', () => {
        const signal = createIntensitySignal();
        play('G'.repeat(8) + 'CCCC' + 'G', signal);
        expect(signal.dropCount).toBe(1);
        signal.reset();
        expect(signal.dropCount).toBe(1);
        expect(signal.dropAge).toBe(Infinity);
        // The cut of the old source does not arm the new one, and neither does a break right after its start.
        expect(play('G' + 'CC' + 'G', signal).drops).toEqual([]);
        expect(play('G'.repeat(DROP_LOCKOUT_SECONDS) + 'CCC' + 'G', signal).drops).toHaveLength(1);
    });
});
