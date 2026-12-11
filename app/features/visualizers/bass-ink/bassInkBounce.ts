import type { SectionPhase } from '../../rhythm/sectionEnergy';
import { bassInkConfig } from './bassInkConfig';
import type { BounceMode, BounceWeights } from './beatTrust';

// The standard look's bounce: one number for the cloud and the core, blended from a pulse on each tracked beat, the beat
// phase and the bass swell by the trust weights, then scaled by the section phase. Pure and allocation-free.

const clamp01 = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value);

export function composeBassInkBounce(
    weights: Readonly<BounceWeights>,
    beatPulse: number,
    phasePulse: number,
    presence: number,
    swell: number,
    phaseScale: number,
): number {
    return clamp01(
        (weights.beats * beatPulse + weights.phase * phasePulse * presence + weights.swell * swell) * phaseScale,
    );
}

// 0..1, 1 at beat phase 0 and falling to 0 half a beat away, as a raised cosine; 0 while there is no phase yet.
export function phasePulseFrom(beatPhase: number | undefined): number {
    if (beatPhase === undefined || !Number.isFinite(beatPhase)) return 0;
    const base = 0.5 + 0.5 * Math.cos(2 * Math.PI * beatPhase);
    return Math.pow(base, bassInkConfig.bounce.phasePulseSharpness);
}

export interface BeatPulse {
    readonly value: number;
    step(beatCount: number, dtSeconds: number): number;
    reset(): void;
}

// A pulse that restarts on every increase of the beat counter: it rises over a short attack and then decays
// exponentially. The first counter it sees is taken as the starting point, not as a beat.
export function createBeatPulse(config = bassInkConfig.bounce.beatPulse): BeatPulse {
    let value = 0;
    let lastCount = -1;
    // 1 while the attack is still running toward the peak.
    let rising = false;
    return {
        get value() {
            return value;
        },
        step(beatCount, dtSeconds) {
            const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
            if (lastCount >= 0 && beatCount > lastCount) rising = true;
            lastCount = beatCount;
            if (rising) {
                value = Math.min(1, value + dt / config.attackSeconds);
                if (value >= 1) rising = false;
            } else {
                value *= Math.exp(-dt / config.decaySeconds);
            }
            return value;
        },
        reset() {
            value = 0;
            lastCount = -1;
            rising = false;
        },
    };
}

// The bounce size of a section phase; 1 when the switch is off or the phase is unknown.
export function phaseScaleFor(phase: SectionPhase | undefined, enabled: boolean): number {
    if (!enabled || phase === undefined) return 1;
    return bassInkConfig.bounce.phaseScale[phase] ?? 1;
}

// One step of the glide of the shown scale toward its target; the same one-pole for every caller.
export function glidePhaseScale(shown: number, target: number, dtSeconds: number): number {
    const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
    return shown + (target - shown) * (1 - Math.exp(-dt / bassInkConfig.bounce.phaseGlideSeconds));
}

// What the scene tells its page each frame (one preallocated object, written in place).
export interface SectionReadout {
    level: number;
    trend: number;
    phase: SectionPhase;
    bounceMode: BounceMode;
}

export function createSectionReadout(): SectionReadout {
    return { level: 0, trend: 0, phase: 0, bounceMode: 2 };
}
