import { reactionConfig, type CorePulseConfig } from './reactionConfig';

// The core's pulse on high-band hits and sweeps, behind a loudness gate. A hit (a rise of the high-band onset strength
// to at least hitThreshold) drives the pulse to 1 and it then falls exponentially; a sustained rise of the high level
// over its own slow baseline lifts the output smoothly; the bass swell is followed loosely. While the gate is closed
// (silence, a pause) no hit fires and the whole output falls to 0. Every step is an exact exponential or a ratio of dt,
// so the result barely depends on the frame rate. Allocates nothing.

export interface CorePulse {
    step(
        dtSeconds: number,
        highOnset: number,
        highLevel: number,
        gateLevel: number,
        bassSwell: number,
        reducedMotion: boolean,
    ): number;
    readonly gateOpen: boolean;
    readonly value: number;
    reset(): void;
}

// A finite number clamped to 0..1; anything else (NaN, infinities) counts as 0 so no input can poison the state.
function unit(x: number): number {
    return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0;
}

// One-pole smoothing factor for dt; a zero time constant jumps at once.
function blend(dt: number, tau: number): number {
    return tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
}

export function createCorePulse(config: CorePulseConfig = reactionConfig.corePulse): CorePulse {
    let gateOpen = false;
    let belowSeconds = 0;
    let lastOnset = 0;
    let pulse = 0;
    // Progress through the attack, 0..1, and where it started; -1 while the pulse is falling.
    let attack = -1;
    let attackFrom = 0;
    let attackSeconds = config.attackSeconds;
    let baseline = 0;
    let baselineKnown = false;
    let lift = 0;
    let follow = 0;
    let value = 0;
    return {
        get gateOpen() {
            return gateOpen;
        },
        get value() {
            return value;
        },
        step(dtSeconds, highOnset, highLevel, gateLevel, bassSwell, reducedMotion) {
            const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
            const gate = Number.isFinite(gateLevel) ? gateLevel : 0;
            const wasOpen = gateOpen;
            if (gate > config.gateOn) {
                gateOpen = true;
                belowSeconds = 0;
            } else if (gateOpen && gate < config.gateOff) {
                belowSeconds += dt;
                if (belowSeconds >= config.gateHoldSeconds) {
                    gateOpen = false;
                    belowSeconds = 0;
                }
            } else {
                belowSeconds = 0;
            }

            const onset = unit(highOnset);
            const hit = gateOpen && onset >= config.hitThreshold && onset - lastOnset > config.riseEpsilon;
            lastOnset = onset;
            if (hit) {
                attack = 0;
                attackFrom = pulse;
                attackSeconds = reducedMotion ? config.reducedAttackSeconds : config.attackSeconds;
            }
            if (attack >= 0) {
                attack = attackSeconds > 0 ? Math.min(1, attack + dt / attackSeconds) : 1;
                // An ease-out (a quarter sine): quick to leave rest, soft into the top.
                pulse = attackFrom + (1 - attackFrom) * Math.sin((Math.PI / 2) * attack);
                if (attack >= 1) attack = -1;
            } else {
                pulse *= Math.exp(-dt / config.decaySeconds);
            }
            if (!gateOpen) {
                // Closed: an attack in flight is dropped and the pulse falls like any other.
                attack = -1;
            }

            // The sweep: the excess of the high level over a slow baseline, through a smoothstep, smoothed again.
            const level = unit(highLevel);
            // While the gate is closed, and on the frame it opens, the baseline is the level itself: a song that starts
            // after silence or a pause is a jump in the high level, not a sweep, and must not swell the core.
            if (!baselineKnown || !wasOpen) {
                baseline = level;
                baselineKnown = true;
            }
            const excess = level - baseline;
            baseline += (level - baseline) * blend(dt, config.sweepBaselineSeconds);
            const t = Math.min(1, Math.max(0, (excess - config.sweepFloor) / config.sweepRange));
            const target = gateOpen ? t * t * (3 - 2 * t) : 0;
            lift += (target - lift) * blend(dt, config.sweepSmoothSeconds);

            // The bass follow: tracks the swell while open, falls with the pulse's decay while closed.
            follow = gateOpen ? config.followWeight * unit(bassSwell) : follow * Math.exp(-dt / config.decaySeconds);

            const out = Math.min(1, Math.max(pulse, lift, follow));
            value = reducedMotion ? out * config.reducedAmplitude : out;
            return value;
        },
        reset() {
            gateOpen = false;
            belowSeconds = 0;
            lastOnset = 0;
            pulse = 0;
            attack = -1;
            attackFrom = 0;
            attackSeconds = config.attackSeconds;
            baseline = 0;
            baselineKnown = false;
            lift = 0;
            follow = 0;
            value = 0;
        },
    };
}
