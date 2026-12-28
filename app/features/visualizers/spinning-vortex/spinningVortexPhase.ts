import {
    BEAM_PHASE_PER_TRAVEL,
    GLINT_TICKS,
    GLINT_TICKS_PER_SECOND,
    RIB_SPACING,
    TIME_PHASE_PER_SECOND,
    TWO_PI,
} from './spinningVortexConfig';

// Float64 accumulators, each already wrapped to its own period, so they never grow. The periods differ (a rib is 4
// units, the beams repeat every 2pi / 0.05 units of travel), so one shared wrap would make some term jump.
export interface PhaseState {
    ribTravel: number;
    beamPhase: number;
    timePhase: number;
    // Fractional tick count in [0, GLINT_TICKS); the shader gets its floor.
    glintTicks: number;
    previousBeatPosition: number | undefined;
}

// What the shader receives: uRibTravel, uBeamPhase, uTimePhase and uGlintTick.
export interface PhaseUniforms {
    // [0, RIB_SPACING)
    ribTravel: number;
    // [0, 2pi)
    beamPhase: number;
    // [0, 2pi)
    timePhase: number;
    // Integer in [0, GLINT_TICKS)
    glintTick: number;
}

export function createPhaseState(): PhaseState {
    return { ribTravel: 0, beamPhase: 0, timePhase: 0, glintTicks: 0, previousBeatPosition: undefined };
}

// x modulo period in [0, period). A tiny negative input can round up to the period itself, which is the same point.
function wrap(x: number, period: number): number {
    const r = x - period * Math.floor(x / period);
    return r >= period ? 0 : r;
}

// Adds one frame to the phases and writes the wrapped values to `out`. Speed scales the increments and never the
// totals, so changing it mid-run does not move the picture. The position is the distance travelled in ribs (the view
// accumulates it at the aurora drift's pace). The first call only takes it as its baseline, and it never counts
// backwards. A frame with a non-finite input is dropped whole, leaving `state` and `out` as they were: one NaN added
// to an accumulator would stay there for the rest of the session.
export function advancePhases(
    state: PhaseState,
    dtSeconds: number,
    position: number,
    speed: number,
    out: PhaseUniforms,
): void {
    if (!Number.isFinite(position) || !Number.isFinite(dtSeconds) || !Number.isFinite(speed)) return;

    const previous = state.previousBeatPosition ?? position;
    const travel = Math.max(0, position - previous) * RIB_SPACING * speed;
    const seconds = dtSeconds * speed;
    state.previousBeatPosition = position;

    state.ribTravel = wrap(state.ribTravel + travel, RIB_SPACING);
    state.beamPhase = wrap(state.beamPhase + travel * BEAM_PHASE_PER_TRAVEL, TWO_PI);
    state.timePhase = wrap(state.timePhase + seconds * TIME_PHASE_PER_SECOND, TWO_PI);
    state.glintTicks = wrap(state.glintTicks + seconds * GLINT_TICKS_PER_SECOND, GLINT_TICKS);

    out.ribTravel = state.ribTravel;
    out.beamPhase = state.beamPhase;
    out.timePhase = state.timePhase;
    out.glintTick = Math.floor(state.glintTicks);
}
