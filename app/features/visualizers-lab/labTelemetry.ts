import { registerTelemetryProbe } from '~/features/audio/devTelemetry';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import type { ReactionRig } from '~/features/visualizers/shared/reactions/rig/reactionRig';
import type { LabFrame } from './core/labTypes';

// Contract C4 of docs/plans/lab-bass-ink-data: what a recording of any concept holds. The names are bass ink's own for the
// values both have, so `npm run debug:repeat` can hold a concept against bass ink column by column.
export const LAB_TELEMETRY_COLUMNS = [
    'swell',
    'glow',
    'rawSwell',
    'gateIn',
    'gateRaw',
    'corePulse',
    'coreGate',
    'kicks',
    'mid',
    'fast',
    'slow',
    'ratio',
    'secLevel',
    'secTrend',
    'secPhase',
    'phase',
    'tension',
    'transitions',
    'focused',
    'high',
    'flash',
] as const;

// Registers the `lab` probe for one mounted concept; returns its removal. DEV only, like the whole lab.
export function registerLabTelemetry(
    rig: ReactionRig,
    signals: Readonly<HubSignals>,
    frame: Readonly<LabFrame>,
): () => void {
    const { reactions } = frame;
    return registerTelemetryProbe('lab', LAB_TELEMETRY_COLUMNS, (out) => {
        const { energy, section, shape } = reactions;
        let i = 0;
        out[i++] = reactions.swell;
        out[i++] = reactions.glow;
        out[i++] = reactions.rawSwell;
        out[i++] = rig.gateIn;
        out[i++] = rig.gateRaw;
        out[i++] = reactions.corePulse;
        out[i++] = reactions.coreGate ? 1 : 0;
        out[i++] = reactions.kickCount;
        out[i++] = reactions.mid;
        out[i++] = energy.fast;
        out[i++] = energy.slow;
        out[i++] = energy.ratio;
        out[i++] = section.level;
        out[i++] = section.trend;
        out[i++] = section.phase;
        out[i++] = rig.director.phaseCode;
        out[i++] = shape.cue.tension;
        out[i++] = shape.cue.transitionCount;
        out[i++] = frame.settings.focused ? 1 : 0;
        out[i++] = reactions.high;
        // As the concept sees it: scaled by the flash intensity.
        out[i++] = signals.flash;
    });
}
