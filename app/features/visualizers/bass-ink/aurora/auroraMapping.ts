import { HUB_BANDS } from '~/features/rhythm/rhythmConfig';
import type { AuroraInput, AuroraUniforms } from './auroraTypes';
import {
    AURORA_BUSY_PERCUSSIVE,
    AURORA_CALM_FALL_SECONDS,
    AURORA_CALM_PERCUSSIVE,
    AURORA_CALM_RISE_SECONDS,
    AURORA_CAP_ENHANCED,
    AURORA_CAP_STANDARD,
    AURORA_DRIFT_IDLE,
    AURORA_DRIFT_MAX,
    AURORA_DRIFT_TEMPO_FAST,
    AURORA_DRIFT_TEMPO_SLOW,
    AURORA_ENERGY_CURVE,
    AURORA_FULL_INTENSITY,
    AURORA_FREE_SWAY_SECONDS,
    AURORA_HEIGHT_SECONDS,
    AURORA_HEIGHT_MID_SHARE,
    AURORA_HUE_RANGE,
    AURORA_HUE_SECONDS,
    AURORA_PERCUSSIVE_SECONDS,
    AURORA_OFF_PEAK_SPEED,
    AURORA_PHASE_SPEED_FAST,
    AURORA_PHASE_SPEED_SLOW,
    AURORA_PHASE_TARGETS,
    AURORA_PHASE_WEIGHT,
    AURORA_REST_INTENSITY,
    AURORA_RIPPLE_SECONDS,
    AURORA_SECTION_DIP,
    AURORA_SECTION_FADE_SECONDS,
    AURORA_SWAY_BARS_PER_CYCLE,
    AURORA_SWAY_MAX_RATE,
} from './auroraConfig';

// Band indices in the hub's snapshot.bands, looked up once so a reordering of HUB_BANDS cannot silently shift them.
const LOW_MID_INDEX = HUB_BANDS.indexOf('lowMid');
const MID_INDEX = HUB_BANDS.indexOf('mid');
const HIGHS_INDEX = HUB_BANDS.indexOf('highs');

// Below this sum of mid and high the spectral tilt is noise, so it reads as balanced.
const TILT_EPSILON = 1e-6;
const TWO_PI = Math.PI * 2;

// The mapper's own memory between frames. Preallocated once; mapAurora only overwrites its fields.
export interface AuroraState {
    // Drift phase in cycles, kept in [0, 1).
    drift: number;
    smoothedMid: number;
    smoothedHigh: number;
    // Smoothed (brightness - 0.5) * 2, -1..1.
    smoothedTilt: number;
    // Sway phase in cycles, kept in [0, 1).
    sway: number;
    // The bar-phase-derived sway target in cycles, [0, 1), and the last bar phase it was built from.
    swayTarget: number;
    lastBarPhase: number;
    hasBarPhase: boolean;
    // The last section count seen, and the seconds since the last change (at the fade length when steady).
    sectionCount: number;
    hasSectionCount: boolean;
    sectionAge: number;
    // Accumulated unwrapped camera azimuth in radians, kept in [0, 2*pi), and the last raw azimuth.
    azimuth: number;
    lastAzimuth: number;
    hasAzimuth: boolean;
    // The percussive balance averaged over AURORA_PERCUSSIVE_SECONDS, 0..1. It starts at 0: nothing has played yet.
    percussive: number;
    // The slewed calm, 0..1. It starts at 1: nothing has played yet.
    calm: number;
}

export function createAuroraState(): AuroraState {
    return {
        drift: 0,
        smoothedMid: 0,
        smoothedHigh: 0,
        smoothedTilt: 0,
        sway: 0,
        swayTarget: 0,
        lastBarPhase: 0,
        hasBarPhase: false,
        sectionCount: 0,
        hasSectionCount: false,
        sectionAge: AURORA_SECTION_FADE_SECONDS,
        azimuth: 0,
        lastAzimuth: 0,
        hasAzimuth: false,
        percussive: 0,
        calm: 1,
    };
}

// The rest pose: no music, steady tints, the camera at azimuth 0. Calm starts at 1 and vividness with it, since nothing
// has played and the state starts calm too; the intensity stays at the dim rest until the first mapAurora call, so the
// mount does not flash.
export function createAuroraUniforms(): AuroraUniforms {
    return {
        intensity: AURORA_REST_INTENSITY,
        calm: 1,
        vividness: 1,
        height: 0,
        ripple: 0,
        sway: 0,
        hueShift: 0,
        tintMix: 1,
        parallax: 0,
        drift: 0,
    };
}

// A finite number, or 0. Hub values can be missing or NaN before a source exists.
function finiteOr0(value: number | undefined): number {
    return value !== undefined && Number.isFinite(value) ? value : 0;
}

function clamp01(value: number): number {
    return value < 0 ? 0 : value > 1 ? 1 : value;
}

// 0 at or below `edge0`, 1 at or above `edge1`, and an eased ramp between.
function smoothstep(edge0: number, edge1: number, value: number): number {
    const t = clamp01((value - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
}

// Wraps a difference of two phases of period `period` into (-period/2, period/2].
function wrapDelta(delta: number, period: number): number {
    const wrapped = delta - period * Math.round(delta / period);
    return wrapped <= -period / 2 ? wrapped + period : wrapped;
}

// Wraps `value` into [0, period) even for tiny negative values that would round up to `period`.
function wrapPositive(value: number, period: number): number {
    const wrapped = value - period * Math.floor(value / period);
    return wrapped >= period ? 0 : wrapped;
}

// One dt-correct step of a one-pole follower toward `target` with time constant `tau` seconds.
function follow(current: number, target: number, tau: number, dt: number): number {
    return current + (target - current) * (1 - Math.exp(-dt / tau));
}

// The aurora hears only the mids and highs, so the bass stays the ink's alone.
export function readAuroraBands(bands: ArrayLike<number>, out: AuroraInput): void {
    const mid = clamp01((finiteOr0(bands[LOW_MID_INDEX]) + finiteOr0(bands[MID_INDEX])) / 2);
    const high = clamp01(finiteOr0(bands[HIGHS_INDEX]));
    out.midBand = mid;
    out.highBand = high;
    out.brightness = mid + high < TILT_EPSILON ? 0.5 : high / (mid + high);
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

export function mapAurora(input: Readonly<AuroraInput>, state: AuroraState, out: AuroraUniforms): void {
    const dt = Number.isFinite(input.dt) && input.dt > 0 ? input.dt : 0;
    const mid = clamp01(finiteOr0(input.midBand));
    const high = clamp01(finiteOr0(input.highBand));
    const brightness = Number.isFinite(input.brightness) ? clamp01(input.brightness) : 0.5;

    // The song's energy (already slowly smoothed by stepAuroraDrive) and tempo; a missing one reads as 0 and 0.5.
    const energy = clamp01(finiteOr0(input.energy));
    const tempoRate = Number.isFinite(input.tempoRate) ? clamp01(input.tempoRate) : 0.5;
    const shaped = Math.pow(energy, AURORA_ENERGY_CURVE);
    // The section phase's glided target and weight (stepAuroraDrive); 0 weight means no phase, so nothing changes.
    const phaseWeight = clamp01(finiteOr0(input.phaseWeight));
    const phaseTarget = clamp01(finiteOr0(input.phaseTarget));

    state.smoothedMid = follow(state.smoothedMid, mid, AURORA_HEIGHT_SECONDS, dt);
    state.smoothedHigh = follow(state.smoothedHigh, high, AURORA_RIPPLE_SECONDS, dt);

    // Calm from the averaged percussive balance. A non-finite input reads as 0 and nothing advances under dt <= 0.
    if (dt > 0) {
        state.percussive = follow(
            state.percussive,
            clamp01(finiteOr0(input.percussive)),
            AURORA_PERCUSSIVE_SECONDS,
            dt,
        );
        const busy = smoothstep(AURORA_CALM_PERCUSSIVE, AURORA_BUSY_PERCUSSIVE, state.percussive);
        const calmTarget = 1 - busy;
        const calmTau = calmTarget < state.calm ? AURORA_CALM_FALL_SECONDS : AURORA_CALM_RISE_SECONDS;
        state.calm = clamp01(follow(state.calm, calmTarget, calmTau, dt));
    }
    // Vividness is calm itself: a gentle curve would only make the desaturation lag the brightness.
    out.calm = state.calm;
    out.vividness = state.calm;

    // Section change: the first count is adopted without a fade, later increases restart it.
    const count = input.sectionChangeCount;
    if (Number.isFinite(count)) {
        if (state.hasSectionCount && count > state.sectionCount) {
            state.sectionAge = 0;
        }
        state.sectionCount = count;
        state.hasSectionCount = true;
    }
    state.sectionAge = Math.min(AURORA_SECTION_FADE_SECONDS, state.sectionAge + dt);
    const fade = state.sectionAge / AURORA_SECTION_FADE_SECONDS;
    // Smoothstep, so the cross-fade starts and ends gently.
    const tintMix = fade * fade * (3 - 2 * fade);

    // The song's energy sets the brightness, from the dim rest (energy 0) to the full level, and calm no longer pulls it
    // down: a loud, intense section is brighter than a quiet one. The dip gives up part of the lift above rest while the
    // palette changes.
    const target = AURORA_REST_INTENSITY + (AURORA_FULL_INTENSITY - AURORA_REST_INTENSITY) * shaped;
    const banded = clamp01(
        AURORA_REST_INTENSITY + (target - AURORA_REST_INTENSITY) * (1 - AURORA_SECTION_DIP * (1 - tintMix)),
    );
    // The phase target is placed between rest and full, so a low phase never dims below the rest level. Intensity stays
    // in the same 0..1 pre-cap space as before: the shader's luminance cap (auroraCap) still bounds what is drawn, so
    // the phase can never push the aurora past it.
    const phaseLevel = AURORA_REST_INTENSITY + (AURORA_FULL_INTENSITY - AURORA_REST_INTENSITY) * phaseTarget;
    out.intensity = clamp01(banded + (phaseLevel - banded) * phaseWeight);
    out.tintMix = tintMix;
    out.height = clamp01(AURORA_HEIGHT_MID_SHARE * state.smoothedMid + (1 - AURORA_HEIGHT_MID_SHARE) * state.calm);
    // The shader's fold frequency follows the ripple, so under reduced motion it holds its last value (out keeps it
    // between frames) and the folds stop moving with the music. The smoothing above keeps running, so it resumes.
    if (!input.reducedMotion) out.ripple = state.smoothedHigh;

    // Bar phase: its own wrap is unwrapped into continuous progress, scaled to sway cycles.
    const bar = input.barPhase;
    const barKnown = bar !== undefined && Number.isFinite(bar);
    if (barKnown) {
        const barPhase = wrapPositive(bar, 1);
        if (state.hasBarPhase) {
            const progress = wrapDelta(barPhase - state.lastBarPhase, 1);
            state.swayTarget = wrapPositive(state.swayTarget + progress / AURORA_SWAY_BARS_PER_CYCLE, 1);
        } else {
            state.swayTarget = barPhase / AURORA_SWAY_BARS_PER_CYCLE;
        }
        state.lastBarPhase = barPhase;
    }
    state.hasBarPhase = barKnown;

    // Sway and hue drift hold still under reduced motion.
    if (!input.reducedMotion) {
        const tilt = (brightness - 0.5) * 2;
        state.smoothedTilt = follow(state.smoothedTilt, tilt, AURORA_HUE_SECONDS, dt);

        if (barKnown) {
            // Walk toward the target, never faster than the maximum rate, so a relock does not snap.
            const error = wrapDelta(state.swayTarget - state.sway, 1);
            const limit = AURORA_SWAY_MAX_RATE * dt;
            state.sway = wrapPositive(state.sway + Math.max(-limit, Math.min(limit, error)), 1);
        } else {
            state.sway = wrapPositive(state.sway + dt / AURORA_FREE_SWAY_SECONDS, 1);
        }
    }
    out.sway = state.sway;

    // Drift: the pattern's flow, faster with energy and tempo, never 0 (the idle rate), held still under reduced motion.
    if (!input.reducedMotion) {
        const rate = auroraDriftRate(energy, tempoRate, phaseTarget, phaseWeight);
        state.drift = wrapPositive(state.drift + rate * dt, 1);
    }
    out.drift = state.drift;
    out.hueShift = state.smoothedTilt * AURORA_HUE_RANGE;

    // Parallax: unwrap the azimuth's jumps at +-pi and keep the running total bounded, since only its value modulo
    // 2*pi matters. A non-finite azimuth holds the last one, so it adds no turn.
    const azimuth = Number.isFinite(input.cameraAzimuth) ? input.cameraAzimuth : state.lastAzimuth;
    if (state.hasAzimuth) {
        state.azimuth = wrapPositive(state.azimuth + wrapDelta(azimuth - state.lastAzimuth, TWO_PI), TWO_PI);
    } else {
        state.azimuth = wrapPositive(azimuth, TWO_PI);
        state.hasAzimuth = true;
    }
    state.lastAzimuth = azimuth;
    out.parallax = state.azimuth / TWO_PI;
}

export function auroraCap(look: 'standard' | 'enhanced'): number {
    return look === 'enhanced' ? AURORA_CAP_ENHANCED : AURORA_CAP_STANDARD;
}
