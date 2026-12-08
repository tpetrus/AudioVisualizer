import { describe, expect, it } from 'vitest';
import { MAGNITUDE_LOG_GAIN } from '../rhythmConfig';
import { BASS_PRESENCE_FULL, BASS_PRESENCE_MAX_STEP_S } from './bassConfig';
import { BassPresence, presenceWeight } from './bassPresence';

// A frame energy for a linear magnitude, as the worklet computes it (mean of log(1 + g * magnitude)).
const energy = (magnitude: number): number => Math.log1p(MAGNITUDE_LOG_GAIN * magnitude);
const DT = 0.01;

// Steps `seconds` of a frame source and returns the mean presence over the window [from, seconds).
function run(
    presence: BassPresence,
    seconds: number,
    frame: (t: number) => [number, number],
    from = 0,
    t0 = 0,
): number {
    let sum = 0;
    let n = 0;
    for (let i = 0; i < Math.round(seconds / DT); i++) {
        const t = t0 + i * DT;
        const [low, upper] = frame(t);
        const value = presence.step(low, upper, DT);
        if (i * DT >= from) {
            sum += value;
            n++;
        }
    }
    return sum / n;
}

// A kick-like bass: a burst of low end every half second on a steady bed, over a steady upper level.
const drums =
    (gain = 1, upperGain = 1) =>
    (t: number): [number, number] => [energy((t % 0.5 < 0.08 ? 0.05 : 0.01) * gain), energy(0.01 * gain * upperGain)];

// Where the music starts: a frame off a burst, so the first (seeding) frame is the bed and not a burst the follower, slower
// than the burst is short, would never reach again.
const START = 0.1;

describe('presenceWeight', () => {
    it('rises linearly from 0 to 1 at BASS_PRESENCE_FULL and stays there', () => {
        expect(presenceWeight(0)).toBe(0);
        expect(presenceWeight(BASS_PRESENCE_FULL / 2)).toBeCloseTo(0.5, 9);
        expect(presenceWeight(BASS_PRESENCE_FULL)).toBe(1);
        expect(presenceWeight(1)).toBe(1);
    });

    it('weighs a value that is not a positive number 0', () => {
        expect(presenceWeight(-1)).toBe(0);
        expect(presenceWeight(Number.NaN)).toBe(0);
        expect(presenceWeight(Number.POSITIVE_INFINITY)).toBe(1);
    });
});

describe('BassPresence', () => {
    it('reads 0 in silence and does not start until something is audible', () => {
        const presence = new BassPresence();
        for (let i = 0; i < 100; i++) expect(presence.step(0, 0, DT)).toBe(0);
        expect(presence.step(energy(0.05), 0, DT)).toBeGreaterThan(0.9);
    });

    it('is 1 for a steady low end and bounded by 1 for any input', () => {
        const presence = new BassPresence();
        expect(run(presence, 3, () => [energy(0.05), energy(0.01)], 1)).toBeCloseTo(1, 6);
        for (const [low, upper] of [
            [Number.NaN, Number.NaN],
            [Number.POSITIVE_INFINITY, 1],
            [-5, -5],
            [50, 0],
        ]) {
            const value = presence.step(low, upper, DT);
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(1);
        }
    });

    it('falls to 0 when the low end is gone and under the silence power', () => {
        const presence = new BassPresence();
        run(presence, 2, () => [energy(0.05), energy(0.01)]);
        // The low end's follower takes a few time constants to fall under the silence power.
        expect(run(presence, 3, () => [0, energy(0.01)], 2, 2)).toBe(0);
    });

    it('reads lower when the low end is quiet beside what plays above it', () => {
        const presence = new BassPresence();
        run(presence, 4, () => [energy(0.05), energy(0.005)]);
        // The same low end under a much louder upper band, slowly: the upper follower takes a few seconds.
        const beside = run(presence, 6, () => [energy(0.05), energy(0.5)], 4, 4);
        expect(beside).toBeLessThan(0.7);
        expect(beside).toBeGreaterThan(0);
    });

    it('keeps the share of a bass line when only the upper bands get 6 dB louder: it does not rise and falls a little', () => {
        const presence = new BassPresence();
        const before = run(presence, 8, drums(), 4, START);
        const after = run(presence, 8, drums(1, 2), 3, 8 + START);
        expect(after).toBeLessThanOrEqual(before * 1.02);
        expect(after).toBeGreaterThanOrEqual(before * 0.85);
    });

    it('is the same share at once and later when every band gets 6 dB louder', () => {
        const presence = new BassPresence();
        const before = run(presence, 8, drums(), 4, START);
        // The reference follows a louder strength at once, so the share of the same music is the same within a few percent.
        const during = run(presence, 3, drums(2), 0, 8 + START);
        const after = run(presence, 5, drums(2), 0, 11 + START);
        expect(Math.abs(during - before) / before).toBeLessThan(0.1);
        expect(Math.abs(after - before) / before).toBeLessThan(0.1);
    });

    it('clamps a stall to the largest step and ignores a step back in time', () => {
        const presence = new BassPresence();
        presence.step(energy(0.05), energy(0.01), DT);
        const stalled = presence.step(energy(0.001), energy(0.01), 60);
        const clamped = new BassPresence();
        clamped.step(energy(0.05), energy(0.01), DT);
        expect(clamped.step(energy(0.001), energy(0.01), BASS_PRESENCE_MAX_STEP_S)).toBe(stalled);
        const before = presence.value;
        expect(presence.step(energy(0.001), energy(0.01), -1)).toBeCloseTo(before, 9);
    });

    it('starts over on reset', () => {
        const presence = new BassPresence();
        run(presence, 2, drums());
        presence.reset();
        expect(presence.value).toBe(0);
        // Seeded again at the first audible frame, not carrying the old reference.
        expect(presence.step(energy(0.05), energy(0.01), DT)).toBeGreaterThan(0.9);
    });
});

describe('BassPresence robustness', () => {
    it('stays finite and recovers after an energy far beyond what a frame carries', () => {
        const presence = new BassPresence();
        const normal = drums();
        run(presence, 2, normal);
        expect(Number.isFinite(presence.step(800, 800, DT))).toBe(true);
        expect(Number.isFinite(presence.step(Infinity, 1e9, DT))).toBe(true);
        let last = 0;
        for (let i = 0; i < 3000; i++) {
            const [low, upper] = normal(i * DT);
            last = presence.step(low, upper, DT);
            expect(Number.isFinite(last)).toBe(true);
        }
        expect(last).toBeGreaterThan(0);
        expect(presence.value).toBe(last);
    });
});
