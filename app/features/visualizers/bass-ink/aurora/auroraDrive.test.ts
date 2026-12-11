import { describe, expect, it } from 'vitest';
import { AURORA_DRIFT_IDLE, AURORA_ENERGY_NOISE_FLOOR } from './auroraConfig';
import { createAuroraDriveState, stepAuroraDrive } from './auroraDrive';
import { createAuroraState, createAuroraUniforms, mapAurora } from './auroraMapping';
import type { AuroraInput, AuroraUniforms } from './auroraTypes';

const DT = 1 / 60;

function makeInput(): AuroraInput {
    return {
        midBand: 0,
        highBand: 0,
        brightness: 0.5,
        barPhase: undefined,
        sectionChangeCount: 0,
        cameraAzimuth: 0,
        dt: DT,
        reducedMotion: false,
        percussive: 0,
        energy: 0,
        tempoRate: 0.5,
    };
}

// One simulated session: the drive feeds mapAurora each frame, as the scene does.
function session() {
    const drive = createAuroraDriveState();
    const state = createAuroraState();
    const input = makeInput();
    const out: AuroraUniforms = createAuroraUniforms();
    return {
        input,
        out,
        // Plays `seconds` at the given levels and tempo; returns the drift phase advance per second over them.
        play(
            mid: number,
            high: number,
            bpm: number,
            confidence: number,
            seconds: number,
            reducedMotion = false,
        ): number {
            input.reducedMotion = reducedMotion;
            let advance = 0;
            let last = out.drift;
            const frames = Math.round(seconds / DT);
            for (let i = 0; i < frames; i++) {
                stepAuroraDrive(mid, high, bpm, confidence, DT, drive, input);
                mapAurora(input, state, out);
                advance += (out.drift - last + 1) % 1;
                last = out.drift;
            }
            return advance / seconds;
        },
        drive,
    };
}

describe('stepAuroraDrive', () => {
    it('AC1: a loud fast section drifts at least 1.5x faster and brighter than a quiet slow one', () => {
        const s = session();
        s.play(0.06, 0.04, 70, 0.9, 40);
        const quietRate = s.play(0.06, 0.04, 70, 0.9, 10);
        const quietIntensity = s.out.intensity;
        s.play(0.4, 0.3, 140, 0.9, 40);
        const loudRate = s.play(0.4, 0.3, 140, 0.9, 10);
        expect(loudRate).toBeGreaterThanOrEqual(1.5 * quietRate);
        expect(s.out.intensity).toBeGreaterThan(quietIntensity);
    });

    it('at equal energy a fast tempo drifts faster than a slow one', () => {
        const slow = session();
        slow.play(0.3, 0.2, 70, 0.9, 40);
        const slowRate = slow.play(0.3, 0.2, 70, 0.9, 10);
        const fast = session();
        fast.play(0.3, 0.2, 140, 0.9, 40);
        const fastRate = fast.play(0.3, 0.2, 140, 0.9, 10);
        expect(fastRate).toBeGreaterThan(slowRate);
    });

    it('AC2: silence keeps a slow dim drift that never stops', () => {
        const s = session();
        const rate = s.play(0, 0, 0, 0, 30);
        expect(rate).toBeGreaterThan(0);
        expect(rate).toBeCloseTo(AURORA_DRIFT_IDLE, 2);
        expect(s.input.energy).toBe(0);
    });

    it('AC2: decaying into a gap never speeds the drift up and ends dim but moving', () => {
        const s = session();
        s.play(0.4, 0.3, 140, 0.9, 40);
        const loud = s.play(0.4, 0.3, 140, 0.9, 5);
        // Quiet slow reference rate for the same tempo.
        const quiet = session();
        quiet.play(0.06, 0.04, 140, 0.9, 40);
        const quietRate = quiet.play(0.06, 0.04, 140, 0.9, 5);
        let previous = loud;
        let widest = 0;
        for (let i = 0; i < 60; i++) {
            // A decay from loud into near silence, then a gap of zeros, a second at a time.
            const level = Math.max(0, 0.4 * (1 - i / 20));
            const rate = s.play(level, level * 0.7, 140, 0.9, 1);
            expect(rate).toBeLessThanOrEqual(previous + 1e-4);
            previous = rate;
            widest = Math.max(widest, i > 40 ? rate : 0);
        }
        expect(previous).toBeGreaterThan(0);
        expect(widest).toBeLessThanOrEqual(quietRate);
        expect(s.input.energy).toBe(0);
        expect(s.out.intensity).toBeLessThan(0.3);
    });

    it('holds drift still under reduced motion', () => {
        const s = session();
        s.play(0.3, 0.2, 120, 0.9, 5);
        expect(s.play(0.3, 0.2, 120, 0.9, 3, true)).toBe(0);
    });

    it('holds the last confident tempo while confidence is low', () => {
        const s = session();
        s.play(0.3, 0.2, 140, 0.9, 30);
        const held = s.input.tempoRate;
        expect(held).toBeGreaterThan(0.8);
        s.play(0.3, 0.2, 70, 0.1, 30);
        expect(s.input.tempoRate).toBeCloseTo(held, 3);
        s.play(0.3, 0.2, 70, 0.9, 30);
        expect(s.input.tempoRate).toBeLessThan(0.1);
    });

    it('starts the tempo rate at 0.5 and clamps the BPM range', () => {
        const input = makeInput();
        const drive = createAuroraDriveState();
        stepAuroraDrive(0, 0, 0, 0, DT, drive, input);
        expect(input.tempoRate).toBeCloseTo(0.5, 6);
        for (let i = 0; i < 6000; i++) stepAuroraDrive(0, 0, 400, 1, DT, drive, input);
        expect(input.tempoRate).toBeCloseTo(1, 3);
        for (let i = 0; i < 6000; i++) stepAuroraDrive(0, 0, 10, 1, DT, drive, input);
        expect(input.tempoRate).toBeCloseTo(0, 3);
    });

    it('ignores non-finite inputs and a bad dt', () => {
        const input = makeInput();
        const drive = createAuroraDriveState();
        for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
            stepAuroraDrive(bad, bad, bad, bad, bad, drive, input);
            expect(input.energy).toBe(0);
            expect(input.tempoRate).toBe(0.5);
        }
        stepAuroraDrive(0.3, 0.3, 120, 1, 0, drive, input);
        expect(input.energy).toBe(0);
        stepAuroraDrive(2, -1, 120, 1, DT, drive, input);
        expect(Number.isFinite(input.energy)).toBe(true);
    });

    it('reads 0 below the noise floor and never normalizes a quiet source upward', () => {
        const input = makeInput();
        const drive = createAuroraDriveState();
        for (let i = 0; i < 6000; i++) stepAuroraDrive(AURORA_ENERGY_NOISE_FLOOR * 0.9, 0, 120, 1, DT, drive, input);
        expect(input.energy).toBe(0);
        const quiet = makeInput();
        const quietDrive = createAuroraDriveState();
        for (let i = 0; i < 6000; i++) stepAuroraDrive(0.1, 0.1, 120, 1, DT, quietDrive, quiet);
        // A quiet but present song stays well below full energy: the reference has a floor.
        expect(quiet.energy).toBeGreaterThan(0);
        expect(quiet.energy).toBeLessThan(0.5);
    });

    it('moves the energy slowly: one frame of a loud level changes it by a hair', () => {
        const input = makeInput();
        const drive = createAuroraDriveState();
        stepAuroraDrive(1, 1, 120, 1, DT, drive, input);
        expect(input.energy).toBeLessThan(0.02);
    });
});
