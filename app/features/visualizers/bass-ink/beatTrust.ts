import type { RhythmState } from '../../rhythm/types';
import { bassInkConfig, type BeatTrustConfig } from './bassInkConfig';

// Decides how far the standard look's bounce may follow the tracker's beat counter, and glides there. The counter is
// trusted only while the tempo is believed AND the beats it reports actually arrive at that tempo; otherwise the bounce
// falls back to the beat phase (when the tracker has one) or to the bass swell. Pure and allocation-free.

// Weights of the three bounce sources; they always sum to 1.
export interface BounceWeights {
    beats: number;
    phase: number;
    swell: number;
}
// 0 beats, 1 phase, 2 swell.
export type BounceMode = 0 | 1 | 2;

export interface BeatTrust {
    // The beats target is currently on (after hysteresis).
    readonly trusted: boolean;
    step(rhythm: Readonly<RhythmState>, dtSeconds: number, out: BounceWeights): void;
    reset(): void;
}

// The largest weight; a tie goes to beats, then phase, then swell.
export function dominantMode(weights: Readonly<BounceWeights>): BounceMode {
    if (weights.beats >= weights.phase && weights.beats >= weights.swell) return 0;
    return weights.phase >= weights.swell ? 1 : 2;
}

const KEYS = ['beats', 'phase', 'swell'] as const;

export function createBeatTrust(config: BeatTrustConfig = bassInkConfig.bounce.trust): BeatTrust {
    const ring = new Float64Array(config.intervalWindow);
    let known = 0;
    let write = 0;
    // The trust's own clock, advanced by the dt it is given, so it needs no wall clock and a test can drive it.
    let clock = 0;
    let lastCount = -1;
    let lastBeatTime = -1;
    let trusted = false;
    // How long the trusted counter has been failing its checks.
    let failing = 0;
    const weights: BounceWeights = { beats: 0, phase: 0, swell: 1 };

    const clearRing = (): void => {
        known = 0;
        write = 0;
    };

    // Moves one weight toward 1 by `amount` and takes the same total from the other two, in proportion.
    const moveToward = (target: 'beats' | 'phase' | 'swell', amount: number): void => {
        const before = weights[target];
        const gain = Math.min(amount, 1 - before);
        if (gain <= 0) return;
        const others = 1 - before;
        const keep = others > 0 ? (others - gain) / others : 0;
        for (const key of KEYS) {
            weights[key] = key === target ? before + gain : weights[key] * keep;
        }
    };

    const intervalsFit = (period: number): boolean => {
        if (known < config.minIntervals) return false;
        for (let i = 0; i < known; i++) {
            if (Math.abs(ring[i] - period) > config.intervalTolerance * period) return false;
        }
        return true;
    };

    return {
        get trusted() {
            return trusted;
        },
        step(rhythm, dtSeconds, out) {
            const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
            clock += dt;
            const count = rhythm.beatCount;
            if (count !== lastCount) {
                // A forward step of exactly one beat measures an interval; a jump or a rewind breaks the series.
                if (count === lastCount + 1 && lastBeatTime >= 0) {
                    ring[write] = clock - lastBeatTime;
                    write = (write + 1) % ring.length;
                    known = Math.min(known + 1, ring.length);
                } else {
                    clearRing();
                }
                lastCount = count;
                lastBeatTime = clock;
            }
            const bpm = rhythm.bpm;
            const hasTempo = Number.isFinite(bpm) && bpm > 0;
            const period = hasTempo ? 60 / bpm : config.fallbackPeriodSeconds;
            const needed = trusted ? config.exitConfidence : config.enterConfidence;
            const live = lastBeatTime >= 0 && clock - lastBeatTime <= config.stallPeriods * period;
            const good = hasTempo && rhythm.tempoConfidence >= needed && live && intervalsFit(period);
            if (good) failing = 0;
            else failing += dt;
            // Entering needs everything at once. Leaving waits out a short failure (a confidence dip, a late or a missed
            // beat), but a lost tempo has nothing to bounce on, so it leaves at once.
            const stalled = lastBeatTime < 0 || clock - lastBeatTime > config.stallExitPeriods * period;
            trusted = good || (trusted && hasTempo && !stalled && failing < config.exitHoldSeconds);
            const target = trusted ? 'beats' : rhythm.beatPhase !== undefined ? 'phase' : 'swell';
            moveToward(target, dt / (config.crossfadeBeats * period));
            out.beats = weights.beats;
            out.phase = weights.phase;
            out.swell = weights.swell;
        },
        reset() {
            clearRing();
            clock = 0;
            lastCount = -1;
            lastBeatTime = -1;
            trusted = false;
            failing = 0;
            weights.beats = 0;
            weights.phase = 0;
            weights.swell = 1;
        },
    };
}
