import type { SectionPhase } from '../../rhythm/sectionEnergy';
import { bassInkConfig } from './bassInkConfig';
import type { BounceMode, BounceWeights } from './beatTrust';

// The standard look's beat bounce, given to the core (the inner sphere): blended from a pulse on each tracked beat, the
// beat phase and the bass swell by the trust weights, then scaled by the section phase. Pure and allocation-free.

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
    // `periodSeconds` is the beat period (60 / bpm) while the tempo is known; it shortens the decay so the pulse is
    // back near rest before the next beat.
    step(beatCount: number, dtSeconds: number, periodSeconds?: number): number;
    reset(): void;
}

// A pulse that restarts on every increase of the beat counter: it expands to 1 over an eased attack and then falls
// back exponentially, so each beat is one expand and fall. The first counter it sees is taken as the starting point,
// not as a beat. A beat that arrives while the pulse is still up starts the attack from where it is, so it never steps.
export function createBeatPulse(config = bassInkConfig.bounce.beatPulse): BeatPulse {
    let value = 0;
    let lastCount = -1;
    // Progress through the attack, 0..1, and where it started; -1 while the pulse is falling.
    let attack = -1;
    let attackFrom = 0;
    return {
        get value() {
            return value;
        },
        step(beatCount, dtSeconds, periodSeconds) {
            const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
            if (lastCount >= 0 && beatCount > lastCount) {
                attack = 0;
                attackFrom = value;
            }
            lastCount = beatCount;
            if (attack >= 0) {
                attack = config.attackSeconds > 0 ? Math.min(1, attack + dt / config.attackSeconds) : 1;
                // An ease-out (a quarter sine): quick to leave rest, soft into the top, so the expand reads as a swell.
                value = attackFrom + (1 - attackFrom) * Math.sin((Math.PI / 2) * attack);
                if (attack >= 1) attack = -1;
            } else {
                const period =
                    periodSeconds !== undefined && Number.isFinite(periodSeconds) && periodSeconds > 0
                        ? periodSeconds * config.decayShare
                        : Infinity;
                const tau = Math.min(config.decaySeconds, period);
                value *= Math.exp(-dt / tau);
            }
            return value;
        },
        reset() {
            value = 0;
            lastCount = -1;
            attack = -1;
            attackFrom = 0;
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
