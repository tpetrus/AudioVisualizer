import type { SectionPhase } from '~/features/rhythm/sectionEnergy';
import {
    auroraDriftRate,
    createAuroraDriveState,
    stepAuroraDrive,
    type AuroraDriveOutput,
} from '~/features/visualizers/shared/auroraDrift';
import { TUNNEL_RIBS_PER_AURORA_CYCLE } from './spinningVortexConfig';

// What the travel reads each frame: the same data bass ink's aurora drift reads.
export interface TunnelTravelInput {
    // The analyser's absolute mid and high band levels, 0..1 (0 without an analyser, as bass ink's silent bands).
    mid: number;
    high: number;
    // The rhythm tracker's tempo and its confidence.
    bpm: number;
    tempoConfidence: number;
    // The section energy tracker's phase, or undefined while there is no source.
    phase: SectionPhase | undefined;
}

export interface TunnelTravel {
    // Ribs per second (before the speed control), the aurora's drift in cycles per second times the ribs per cycle.
    readonly ribsPerSecond: number;
    step(input: Readonly<TunnelTravelInput>, dtSeconds: number): number;
}

// The pace down the nave is bass ink's aurora drift (user request: the same speed from the same data), so it swells
// with the song's mid and high energy and tempo and slows off the set's peak instead of stepping a rib per beat. The
// drive and the rate are shared with bass ink's aurora (visualizers/shared/auroraDrift.ts), so the two can never drift
// apart; only the scale is ours.
export function createTunnelTravel(): TunnelTravel {
    const state = createAuroraDriveState();
    // stepAuroraDrive writes only these four fields, so the scratch holds just them.
    const drive: AuroraDriveOutput = { energy: 0, tempoRate: 0.5, phaseTarget: 0, phaseWeight: 0 };
    let ribsPerSecond = auroraDriftRate(0, 0.5, 0, 0) * TUNNEL_RIBS_PER_AURORA_CYCLE;
    return {
        get ribsPerSecond() {
            return ribsPerSecond;
        },
        step(input, dtSeconds) {
            stepAuroraDrive(
                input.mid,
                input.high,
                input.bpm,
                input.tempoConfidence,
                dtSeconds,
                state,
                drive,
                input.phase,
            );
            ribsPerSecond =
                auroraDriftRate(drive.energy, drive.tempoRate, drive.phaseTarget, drive.phaseWeight) *
                TUNNEL_RIBS_PER_AURORA_CYCLE;
            return ribsPerSecond;
        },
    };
}
