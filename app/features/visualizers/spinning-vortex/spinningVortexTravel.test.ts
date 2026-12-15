import { describe, expect, it } from 'vitest';
import { SECTION_PHASE } from '~/features/rhythm/sectionEnergy';
import { createAuroraDriveState, stepAuroraDrive } from '~/features/visualizers/bass-ink/aurora/auroraDrive';
import {
    createAuroraState,
    createAuroraUniforms,
    mapAurora,
} from '~/features/visualizers/bass-ink/aurora/auroraMapping';
import type { AuroraInput } from '~/features/visualizers/bass-ink/aurora/auroraTypes';
import { TUNNEL_RIBS_PER_AURORA_CYCLE } from './spinningVortexConfig';
import { createTunnelTravel, type TunnelTravelInput } from './spinningVortexTravel';

const DT = 1 / 60;

function auroraInput(): AuroraInput {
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

// One frame of music: a loud passage, then a quiet one, with the tempo and phase changing on the way.
function frame(i: number): TunnelTravelInput {
    const loud = i > 300 && i < 1500;
    return {
        mid: loud ? 0.55 + 0.1 * Math.sin(i / 7) : 0.08,
        high: loud ? 0.35 : 0.05,
        bpm: i < 900 ? 124 : 172,
        tempoConfidence: i % 400 < 50 ? 0.2 : 0.9,
        phase:
            i < 200
                ? undefined
                : i < 700
                  ? SECTION_PHASE.buildUp
                  : i < 1400
                    ? SECTION_PHASE.peak
                    : SECTION_PHASE.coolDown,
    };
}

describe('createTunnelTravel', () => {
    it('moves at exactly bass ink aurora drift speed on the same data, times the ribs per cycle', () => {
        const travel = createTunnelTravel();
        const state = createAuroraDriveState();
        const input = auroraInput();
        const aurora = createAuroraState();
        const uniforms = createAuroraUniforms();
        for (let i = 0; i < 2000; i++) {
            const music = frame(i);
            const ribs = travel.step(music, DT);
            // Bass ink's own path: the drive, then mapAurora, whose drift advances by its rate times dt.
            stepAuroraDrive(music.mid, music.high, music.bpm, music.tempoConfidence, DT, state, input, music.phase);
            const before = aurora.drift;
            mapAurora(input, aurora, uniforms);
            let cycles = aurora.drift - before;
            if (cycles < 0) cycles += 1;
            expect(ribs).toBeCloseTo((cycles / DT) * TUNNEL_RIBS_PER_AURORA_CYCLE, 9);
            expect(travel.ribsPerSecond).toBe(ribs);
        }
    });

    it('crawls when quiet, runs over two ribs a second at a loud fast peak, and never stops', () => {
        const travel = createTunnelTravel();
        expect(travel.ribsPerSecond).toBeGreaterThan(0);
        const quiet: TunnelTravelInput = { mid: 0, high: 0, bpm: 0, tempoConfidence: 0, phase: undefined };
        for (let i = 0; i < 600; i++) travel.step(quiet, DT);
        const idle = travel.ribsPerSecond;
        expect(idle).toBeGreaterThan(0);
        expect(idle).toBeLessThan(0.3);
        const peak: TunnelTravelInput = {
            mid: 0.8,
            high: 0.6,
            bpm: 170,
            tempoConfidence: 1,
            phase: SECTION_PHASE.peak,
        };
        for (let i = 0; i < 60 * 30; i++) travel.step(peak, DT);
        expect(travel.ribsPerSecond).toBeGreaterThan(2);
    });

    it('stays finite on non-finite input', () => {
        const travel = createTunnelTravel();
        const bad: TunnelTravelInput = {
            mid: Number.NaN,
            high: Number.POSITIVE_INFINITY,
            bpm: Number.NaN,
            tempoConfidence: Number.NaN,
            phase: undefined,
        };
        expect(Number.isFinite(travel.step(bad, Number.NaN))).toBe(true);
    });
});
