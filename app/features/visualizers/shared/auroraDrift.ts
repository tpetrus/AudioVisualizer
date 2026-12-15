import {
    AURORA_ENERGY_RISE_SECONDS,
    AURORA_ENERGY_FALL_SECONDS,
    AURORA_ENERGY_NOISE_FLOOR,
    AURORA_ENERGY_REFERENCE_SECONDS,
    AURORA_ENERGY_REFERENCE_FLOOR,
    AURORA_ENERGY_CURVE,
    AURORA_MID_WEIGHT,
    AURORA_HIGH_WEIGHT,
    AURORA_TEMPO_SLOW_BPM,
    AURORA_TEMPO_FAST_BPM,
    AURORA_TEMPO_MIN_CONFIDENCE,
    AURORA_TEMPO_SECONDS,
    AURORA_TEMPO_START,
    AURORA_PHASE_TARGETS,
    AURORA_PHASE_SECONDS,
    AURORA_PHASE_WEIGHT,
    AURORA_PHASE_SPEED_SLOW,
    AURORA_PHASE_SPEED_FAST,
    AURORA_OFF_PEAK_SPEED,
    AURORA_DRIFT_IDLE,
    AURORA_DRIFT_MAX,
    AURORA_DRIFT_TEMPO_SLOW,
    AURORA_DRIFT_TEMPO_FAST,
} from './auroraDriftConfig';
import type { SectionPhase } from '~/features/rhythm/sectionEnergy';

// What stepAuroraDrive writes each frame: the song's energy and the tempo and phase inputs of the drift. Bass ink's
// AuroraInput has these fields too, so it can be passed as the output; spinning vortex passes a plain object.
export interface AuroraDriveOutput {
    energy: number;
    tempoRate: number;
    phaseTarget: number;
    phaseWeight: number;
}

// What the song-energy and tempo drive remembers between frames. Preallocated once; stepAuroraDrive overwrites it.
export interface AuroraDriveState {
    // The weighted mid and high level after the slow one-pole, 0..1.
    level: number;
    // The very slow reference: the loudest recent level, never below AURORA_ENERGY_REFERENCE_FLOOR.
    reference: number;
    // The smoothed tempo rate, 0..1, and the last confident target it moves toward.
    tempoRate: number;
    tempoTarget: number;
    // The glided phase target and weight, and whether a phase has been seen (the first one is adopted without a glide).
    phaseTarget: number;
    phaseWeight: number;
    hasPhase: boolean;
}

export function createAuroraDriveState(): AuroraDriveState {
    return {
        level: 0,
        reference: AURORA_ENERGY_REFERENCE_FLOOR,
        tempoRate: AURORA_TEMPO_START,
        tempoTarget: AURORA_TEMPO_START,
        phaseTarget: 0,
        phaseWeight: 0,
        hasPhase: false,
    };
}

function clamp01(value: number): number {
    return value < 0 ? 0 : value > 1 ? 1 : value;
}

// A finite number, or 0.
function finiteOr0(value: number): number {
    return Number.isFinite(value) ? value : 0;
}

function follow(current: number, target: number, tau: number, dt: number): number {
    return current + (target - current) * (1 - Math.exp(-dt / tau));
}

// Turns the absolute mid and high levels and the tracker's tempo into the song's energy (0..1) and tempo rate (0..1),
// written to `out`. The levels are absolute on purpose: the hub's bands are scaled to each band's own recent loudest, so
// a quiet song would read near 1 there, and a gap would be normalized upward. Here a gap is 0.
export function stepAuroraDrive(
    midLevel: number,
    highLevel: number,
    bpm: number,
    tempoConfidence: number,
    dt: number,
    state: AuroraDriveState,
    out: AuroraDriveOutput,
    phase?: SectionPhase,
): void {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const level = clamp01(
        AURORA_MID_WEIGHT * clamp01(finiteOr0(midLevel)) + AURORA_HIGH_WEIGHT * clamp01(finiteOr0(highLevel)),
    );
    if (step > 0) {
        const tau = level > state.level ? AURORA_ENERGY_RISE_SECONDS : AURORA_ENERGY_FALL_SECONDS;
        state.level = follow(state.level, level, tau, step);
        state.reference = Math.max(
            AURORA_ENERGY_REFERENCE_FLOOR,
            state.level,
            state.reference * Math.exp(-step / AURORA_ENERGY_REFERENCE_SECONDS),
        );
    }
    const span = state.reference - AURORA_ENERGY_NOISE_FLOOR;
    out.energy = clamp01((state.level - AURORA_ENERGY_NOISE_FLOOR) / span);

    // The tempo is believed only while the tracker is confident; otherwise the last confident value is held.
    if (Number.isFinite(bpm) && Number.isFinite(tempoConfidence) && tempoConfidence >= AURORA_TEMPO_MIN_CONFIDENCE) {
        state.tempoTarget = clamp01((bpm - AURORA_TEMPO_SLOW_BPM) / (AURORA_TEMPO_FAST_BPM - AURORA_TEMPO_SLOW_BPM));
    }
    if (step > 0) state.tempoRate = follow(state.tempoRate, state.tempoTarget, AURORA_TEMPO_SECONDS, step);
    out.tempoRate = state.tempoRate;

    // The section phase: the target glides to the phase's level over a few seconds, starting on detection. The very
    // first phase is adopted at once (the weight fades it in), so it does not glide up from 0. With no phase the weight
    // glides to 0 and the target holds, so the aurora returns to its band-driven look.
    const known = phase !== undefined && phase >= 0 && phase <= 3;
    if (known) {
        const goal = AURORA_PHASE_TARGETS[phase];
        if (!state.hasPhase) {
            state.phaseTarget = goal;
            state.hasPhase = true;
        } else if (step > 0) {
            state.phaseTarget = follow(state.phaseTarget, goal, AURORA_PHASE_SECONDS, step);
        }
    }
    if (step > 0) {
        state.phaseWeight = follow(state.phaseWeight, known ? AURORA_PHASE_WEIGHT : 0, AURORA_PHASE_SECONDS, step);
    }
    out.phaseTarget = state.phaseTarget;
    out.phaseWeight = state.phaseWeight;
}

// The drift-speed multiplier of a phase target: slow at 0, fastest at 1.
function phaseSpeed(target: number): number {
    return AURORA_PHASE_SPEED_SLOW + (AURORA_PHASE_SPEED_FAST - AURORA_PHASE_SPEED_SLOW) * target;
}

// The build-up target, at and below which the drift is fully off the peak.
const OFF_PEAK_TOP = AURORA_PHASE_TARGETS[1];
const PEAK_TARGET = AURORA_PHASE_TARGETS[2];

// The off-peak slowdown of a phase target and weight: AURORA_OFF_PEAK_SPEED up to the build-up target, rising to 1 at
// the peak target, and applied only as far as the phase is known (weight over its full value).
function offPeakSpeed(target: number, weight: number): number {
    const toPeak = clamp01((target - OFF_PEAK_TOP) / (PEAK_TARGET - OFF_PEAK_TOP));
    const share = AURORA_OFF_PEAK_SPEED + (1 - AURORA_OFF_PEAK_SPEED) * toPeak;
    return 1 + (share - 1) * clamp01(weight / AURORA_PHASE_WEIGHT);
}

// The drift's speed in cycles per second, from the song's energy and tempo rate and the section phase's glided target
// and weight (all from stepAuroraDrive): faster with energy and tempo, slowest off the peak, never 0 (the idle rate).
// Spinning vortex reads the same speed for its travel down the nave, so the two visualizers move at one pace.
export function auroraDriftRate(energy: number, tempoRate: number, phaseTarget: number, phaseWeight: number): number {
    const shaped = Math.pow(clamp01(finiteOr0(energy)), AURORA_ENERGY_CURVE);
    const tempo = Number.isFinite(tempoRate) ? clamp01(tempoRate) : 0.5;
    const target = clamp01(finiteOr0(phaseTarget));
    const weight = clamp01(finiteOr0(phaseWeight));
    return (
        (AURORA_DRIFT_IDLE + (AURORA_DRIFT_MAX - AURORA_DRIFT_IDLE) * shaped) *
        (AURORA_DRIFT_TEMPO_SLOW + (AURORA_DRIFT_TEMPO_FAST - AURORA_DRIFT_TEMPO_SLOW) * tempo) *
        (1 + (phaseSpeed(target) - 1) * weight) *
        offPeakSpeed(target, weight)
    );
}
