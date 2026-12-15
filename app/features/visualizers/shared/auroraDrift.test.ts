import { describe, expect, it } from 'vitest';
import type { SectionPhase } from '~/features/rhythm/sectionEnergy';
import { AURORA_DRIFT_IDLE, AURORA_ENERGY_NOISE_FLOOR, AURORA_PHASE_WEIGHT } from './auroraDriftConfig';
import { createAuroraDriveState, stepAuroraDrive } from './auroraDrift';
import {
    createAuroraState,
    createAuroraUniforms,
    mapAurora,
} from '~/features/visualizers/bass-ink/aurora/auroraMapping';
import type { AuroraInput, AuroraUniforms } from '~/features/visualizers/bass-ink/aurora/auroraTypes';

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
        phaseTarget: 0,
        phaseWeight: 0,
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
        state,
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

describe('no section phase', () => {
    it('matches the intensity, drift speed and energy of the build before the phase existed (golden values)', () => {
        // Computed with the drive and mapping of commit 2fc3977 over the same 60 s at mid 0.2, high 0.1, 120 bpm.
        const s = session();
        const golden = [
            { frame: 599, intensity: 0.6933175114564386, speed: 0.11541152324908488, energy: 0.5649643684747259 },
            { frame: 1799, intensity: 0.7095102073599857, speed: 0.1195047603495647, energy: 0.5908760727783543 },
            { frame: 3599, intensity: 0.709530748241856, speed: 0.11951276595700833, energy: 0.5909090894100704 },
        ];
        let last = s.out.drift;
        let speed = 0;
        for (let i = 0; i < 3600; i++) {
            stepAuroraDrive(0.2, 0.1, 120, 0.9, DT, s.drive, s.input);
            mapAurora(s.input, s.state, s.out);
            speed = ((s.out.drift - last + 1) % 1) / DT;
            last = s.out.drift;
            const want = golden.find((g) => g.frame === i);
            if (want) {
                expect(s.out.intensity).toBeCloseTo(want.intensity, 9);
                expect(speed).toBeCloseTo(want.speed, 9);
                expect(s.input.energy).toBeCloseTo(want.energy, 9);
            }
        }
    });
});

describe('section phase', () => {
    // Plays seconds of one phase at fixed band levels; returns each frame's intensity and drift speed (cycles/s).
    function playPhase(
        s: ReturnType<typeof session>,
        phase: SectionPhase | undefined,
        seconds: number,
        mid = 0.2,
        high = 0.1,
    ): { intensity: number[]; speed: number[] } {
        const intensity: number[] = [];
        const speed: number[] = [];
        let last = s.out.drift;
        const frames = Math.round(seconds / DT);
        for (let i = 0; i < frames; i++) {
            stepAuroraDrive(mid, high, 120, 0.9, DT, s.drive, s.input, phase);
            mapAurora(s.input, s.state, s.out);
            intensity.push(s.out.intensity);
            speed.push(((s.out.drift - last + 1) % 1) / DT);
            last = s.out.drift;
        }
        return { intensity, speed };
    }

    // Seconds until a series is within 5% of its total span from its end value.
    function settleSeconds(series: number[], from: number): number {
        const end = series[series.length - 1];
        const span = Math.abs(end - from);
        for (let i = 0; i < series.length; i++) {
            if (series.slice(i).every((v) => Math.abs(v - end) <= 0.05 * span)) return (i + 1) * DT;
        }
        return Infinity;
    }

    it('rises through warm-up, build-up and peak in intensity and speed, settling within 2 to 6 s', () => {
        const s = session();
        playPhase(s, 0, 20);
        const warmI = s.out.intensity;
        const warmSpeed = playPhase(s, 0, 2).speed.at(-1)!;
        const build = playPhase(s, 1, 12);
        const buildSettle = settleSeconds(build.intensity, warmI);
        expect(buildSettle).toBeGreaterThanOrEqual(2);
        expect(buildSettle).toBeLessThanOrEqual(6);
        expect(build.intensity.at(-1)!).toBeGreaterThan(warmI);
        expect(build.speed.at(-1)!).toBeGreaterThan(warmSpeed);
        for (let i = 1; i < build.intensity.length; i++) {
            expect(build.intensity[i]).toBeGreaterThanOrEqual(build.intensity[i - 1] - 1e-9);
        }
        const buildI = build.intensity.at(-1)!;
        const buildSpeed = build.speed.at(-1)!;
        const peak = playPhase(s, 2, 12);
        expect(settleSeconds(peak.intensity, buildI)).toBeLessThanOrEqual(6);
        expect(peak.intensity.at(-1)!).toBeGreaterThan(buildI);
        expect(peak.speed.at(-1)!).toBeGreaterThan(buildSpeed);
        for (const v of peak.intensity) expect(v).toBeLessThanOrEqual(1);
    });

    it('drifts at half the speed off the peak (warm-up, build-up, cool-down) and unchanged at the peak', () => {
        // The speed each phase settles at, and what it was before the off-peak slowdown (the phase speed blend alone).
        const settled = (phase: SectionPhase) => {
            const s = session();
            playPhase(s, phase, 20);
            const speed = playPhase(s, phase, 1).speed;
            return speed.reduce((sum, v) => sum + v, 0) / speed.length;
        };
        const before = (phase: SectionPhase, fullSpeed: number) => {
            const target = [0.15, 0.55, 1, 0.2][phase];
            const blend = 1 + (0.6 + 0.9 * target - 1) * 0.7;
            return fullSpeed * blend;
        };
        // The peak is the reference: its speed is the same as before, so the speed without the phase blend is known.
        const peak = settled(2);
        const unblended = peak / (1 + (1.5 - 1) * 0.7);
        expect(peak).toBeCloseTo(before(2, unblended), 6);
        for (const phase of [0, 1, 3] as const) {
            expect(settled(phase)).toBeCloseTo(before(phase, unblended) * 0.5, 4);
        }
    });

    it('does not jump when the phase changes', () => {
        const s = session();
        playPhase(s, 0, 20);
        const before = s.out.intensity;
        const next = playPhase(s, 2, 1 / 30).intensity;
        expect(Math.abs(next[0] - before)).toBeLessThan(0.02);
    });

    it('falls from peak toward the warm-up level within 2 to 6 s on cool-down', () => {
        const s = session();
        playPhase(s, 2, 20);
        const peakI = s.out.intensity;
        const cool = playPhase(s, 3, 12);
        expect(settleSeconds(cool.intensity, peakI)).toBeGreaterThanOrEqual(2);
        expect(settleSeconds(cool.intensity, peakI)).toBeLessThanOrEqual(6);
        const warm = session();
        playPhase(warm, 0, 20);
        expect(cool.intensity.at(-1)!).toBeLessThan(peakI);
        expect(cool.intensity.at(-1)!).toBeLessThan(warm.out.intensity + 0.08);
    });

    it('a bass-cut build (mid and high falling) still rises', () => {
        const s = session();
        playPhase(s, 0, 20, 0.3, 0.2);
        const start = s.out.intensity;
        const build = playPhase(s, 1, 10, 0.02, 0.01);
        expect(build.intensity.at(-1)!).toBeGreaterThan(start);
    });

    it('without a phase the output equals the phase-free pipeline', () => {
        const a = session();
        const b = session();
        for (let i = 0; i < 600; i++) {
            stepAuroraDrive(0.3, 0.2, 128, 0.9, DT, a.drive, a.input);
            mapAurora(a.input, a.state, a.out);
            stepAuroraDrive(0.3, 0.2, 128, 0.9, DT, b.drive, b.input, undefined);
            mapAurora(b.input, b.state, b.out);
        }
        expect(a.input.phaseWeight).toBe(0);
        expect(a.out).toEqual(b.out);
    });

    it('fades the weight back to 0 when the phase goes away, and caps it', () => {
        const s = session();
        playPhase(s, 2, 20);
        expect(s.input.phaseWeight).toBeCloseTo(AURORA_PHASE_WEIGHT, 2);
        playPhase(s, undefined, 20);
        expect(s.input.phaseWeight).toBeLessThan(0.01);
    });

    it('stays finite with non-finite inputs and an invalid phase', () => {
        const s = session();
        stepAuroraDrive(NaN, Infinity, NaN, NaN, NaN, s.drive, s.input, 2);
        stepAuroraDrive(0.3, 0.2, 120, 0.9, 0, s.drive, s.input, 9 as SectionPhase);
        mapAurora(s.input, s.state, s.out);
        expect(Number.isFinite(s.input.phaseTarget)).toBe(true);
        expect(Number.isFinite(s.input.phaseWeight)).toBe(true);
        expect(Number.isFinite(s.out.intensity)).toBe(true);
        s.input.phaseTarget = NaN;
        s.input.phaseWeight = NaN;
        mapAurora(s.input, s.state, s.out);
        expect(Number.isFinite(s.out.intensity)).toBe(true);
    });
});
