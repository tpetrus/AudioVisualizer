import { describe, expect, it } from 'vitest';
import { SIGNAL_MAX_DT } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { INTENSITY_FALL_SECONDS, INTENSITY_RISE_SECONDS } from './spinningVortexConfig';
import {
    createSpinningVortexIntensity,
    intensityBassBinCount,
    intensityBassLevel,
    type SpinningVortexIntensityInput,
} from './spinningVortexIntensity';

const DT = 1 / 60;
const NO_ONSETS = new Float32Array(3);

function input(overrides: Partial<SpinningVortexIntensityInput> = {}): SpinningVortexIntensityInput {
    return {
        levels: { bass: 0, mid: 0, high: 0 },
        sub: 0,
        bass: 0,
        bandOnsets: NO_ONSETS,
        songChangeCount: 0,
        ...overrides,
    };
}

// A deterministic generator, so the random sequences are the same every run.
function lcg(seed: number): () => number {
    let s = seed;
    return () => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
    };
}

// A loud, dense passage: a kick on every beat of a 128 BPM grid, and bass, mid and high levels that pulse with it.
function loud(t: number, offset = 0): SpinningVortexIntensityInput {
    const beat = (t * 128) / 60;
    const hit = beat % 1 < 0.1;
    const onsets = new Float32Array([hit ? 1 : 0, (beat * 2) % 1 < 0.1 ? 1 : 0, (beat * 4) % 1 < 0.1 ? 1 : 0]);
    return input({
        levels: { bass: 0.8 + offset, mid: 0.6 + offset, high: 0.5 + offset },
        sub: 0.9,
        bass: 0.9,
        bandOnsets: onsets,
    });
}

describe('createSpinningVortexIntensity', () => {
    it('starts at 0 and stays there for silence', () => {
        const intensity = createSpinningVortexIntensity();
        expect(intensity.value).toBe(0);
        for (let i = 0; i < 600; i++) intensity.step(input(), DT);
        expect(intensity.value).toBe(0);
    });

    it('never moves faster than the rise and fall slew, for a step, a toggle and random input', () => {
        const next = lcg(7);
        const sequences: ((i: number) => SpinningVortexIntensityInput)[] = [
            (i) => loud(i * DT),
            (i) => (i < 120 ? loud(i * DT) : input()),
            (i) => (Math.floor(i / 90) % 2 === 0 ? loud(i * DT) : input()),
            () =>
                input({
                    levels: { bass: next(), mid: next(), high: next() },
                    sub: next(),
                    bass: next(),
                    bandOnsets: new Float32Array([next(), next(), next()]),
                    songChangeCount: next() < 0.01 ? Math.floor(next() * 1000) : 0,
                }),
            (i) => (i % 7 < 3 ? input({ levels: undefined, sub: 1, bass: 1 }) : input({ sub: 0, bass: 0 })),
        ];
        for (const sequence of sequences) {
            const intensity = createSpinningVortexIntensity();
            let previous = 0;
            for (let i = 0; i < 2400; i++) {
                const dt = i % 5 === 0 ? 0.1 : DT;
                const value = intensity.step(sequence(i), dt);
                const delta = value - previous;
                expect(delta).toBeLessThanOrEqual(dt / INTENSITY_RISE_SECONDS + 1e-12);
                expect(-delta).toBeLessThanOrEqual(dt / INTENSITY_FALL_SECONDS + 1e-12);
                expect(value).toBeGreaterThanOrEqual(0);
                expect(value).toBeLessThanOrEqual(1);
                previous = value;
            }
        }
    });

    it('clamps a long frame to SIGNAL_MAX_DT before the slew', () => {
        const intensity = createSpinningVortexIntensity();
        const value = intensity.step(loud(0), 30);
        expect(value).toBeLessThanOrEqual(SIGNAL_MAX_DT / INTENSITY_RISE_SECONDS + 1e-12);
        expect(createSpinningVortexIntensity().step(loud(0), -1)).toBe(0);
    });

    it('converges high on loud, dense music and decays toward 0 in silence', () => {
        const intensity = createSpinningVortexIntensity();
        // A quiet start, so the tracker has a range to place the loud passage in.
        for (let i = 0; i < 600; i++) intensity.step(input({ levels: { bass: 0.2, mid: 0.2, high: 0.1 } }), DT);
        for (let i = 0; i < 60 * 40; i++) intensity.step(loud(i * DT), DT);
        expect(intensity.value).toBeGreaterThan(0.7);
        for (let i = 0; i < 60 * 60; i++) intensity.step(input(), DT);
        expect(intensity.value).toBeLessThan(0.05);
    });

    it('gives the same steady value when every level is offset by a constant (a gain change)', () => {
        const run = (offset: number) => {
            const intensity = createSpinningVortexIntensity();
            for (let i = 0; i < 60 * 30; i++)
                intensity.step(input({ levels: { bass: 0.2 + offset, mid: 0.2 + offset, high: 0.1 + offset } }), DT);
            for (let i = 0; i < 60 * 60; i++) intensity.step(loud(i * DT, offset), DT);
            return intensity.value;
        };
        expect(Math.abs(run(0) - run(0.15))).toBeLessThan(0.1);
    });

    it('follows a scaled, smoothed hub low end when there is no analyser', () => {
        const intensity = createSpinningVortexIntensity();
        for (let i = 0; i < 60 * 20; i++) intensity.step(input({ levels: null, sub: 0.5, bass: 1 }), DT);
        expect(intensity.value).toBeCloseTo(0.8, 1);
        for (let i = 0; i < 60 * 30; i++) intensity.step(input({ levels: undefined }), DT);
        expect(intensity.value).toBeLessThan(0.02);
    });

    it('forgets the tracker when the analyser goes away and cold-starts when it returns', () => {
        const intensity = createSpinningVortexIntensity();
        for (let i = 0; i < 60 * 20; i++) intensity.step(loud(i * DT), DT);
        for (let i = 0; i < 60; i++) intensity.step(input({ levels: null }), DT);
        for (let i = 0; i < 60 * 40; i++) intensity.step(input({ levels: null }), DT);
        expect(intensity.value).toBeLessThan(1e-6);
        expect(Number.isFinite(intensity.step(loud(0), DT))).toBe(true);
    });

    it('reset returns to 0', () => {
        const intensity = createSpinningVortexIntensity();
        for (let i = 0; i < 300; i++) intensity.step(loud(i * DT), DT);
        expect(intensity.value).toBeGreaterThan(0);
        intensity.reset();
        expect(intensity.value).toBe(0);
    });

    it('stays finite and inside 0..1 for NaN and infinite input', () => {
        const intensity = createSpinningVortexIntensity();
        const bad = [NaN, Infinity, -Infinity];
        for (const x of bad) {
            const value = intensity.step(
                input({
                    levels: { bass: x, mid: x, high: x },
                    sub: x,
                    bass: x,
                    bandOnsets: new Float32Array([x, x, x]),
                    songChangeCount: x,
                }),
                x,
            );
            expect(Number.isFinite(value)).toBe(true);
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(1);
            expect(Number.isFinite(intensity.step(input({ levels: null, sub: x, bass: x }), DT))).toBe(true);
        }
    });
});

describe('the section phase the travel reads', () => {
    it('is undefined without an analyser, a tracker phase while one feeds it, and undefined again after a reset', () => {
        const intensity = createSpinningVortexIntensity();
        expect(intensity.phase).toBeUndefined();
        intensity.step(input({ levels: null }), DT);
        expect(intensity.phase).toBeUndefined();
        for (let i = 0; i < 120; i++) intensity.step(loud(i * DT), DT);
        expect([0, 1, 2, 3]).toContain(intensity.phase);
        intensity.step(input({ levels: undefined }), DT);
        expect(intensity.phase).toBeUndefined();
        intensity.step(loud(0), DT);
        intensity.reset();
        expect(intensity.phase).toBeUndefined();
    });
});

describe('the bass level helpers', () => {
    it('counts bins to the cutoff, at least one', () => {
        expect(intensityBassBinCount(48000, 2048, 120)).toBe(5);
        expect(intensityBassBinCount(48000, 2048, 1)).toBe(1);
    });

    it('averages bins 1..count and returns 0 for a spectrum too short', () => {
        const spectrum = new Uint8Array([255, 255, 0, 255, 255]);
        expect(intensityBassLevel(spectrum, 2)).toBeCloseTo(0.5);
        expect(intensityBassLevel(spectrum, 99)).toBeCloseTo(3 / 4);
        expect(intensityBassLevel(new Uint8Array(1), 3)).toBe(0);
    });
});
