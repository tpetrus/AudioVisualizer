import {
    composeBassInkBounce,
    createBeatPulse,
    phasePulseFrom,
} from '../../app/features/visualizers/bass-ink/bassInkBounce';
import { bassInkConfig, type BeatTrustConfig } from '../../app/features/visualizers/bass-ink/bassInkConfig';
import { createBeatTrust, dominantMode, type BounceWeights } from '../../app/features/visualizers/bass-ink/beatTrust';
import type { BounceSeries } from './bounceScoring';
import { PHASE_CHECK_HZ, replayTicks } from './pipeline';

// Runs the core's beat bounce exactly as the scene's frame does (BeatTrust, BeatPulse and the composer, with the phase scale at 1
// and no swell, so the peaks are the beats' own) over a replay of one WAV, and records the per-tick series that
// bounceScoring.ts scores. Overrides may replace trust constants for a tuning run.
export function recordBounce(
    pcm: Float32Array,
    sampleRate: number,
    overrides: Partial<BeatTrustConfig> = {},
): BounceSeries {
    const trustConfig: BeatTrustConfig = { ...bassInkConfig.bounce.trust, ...overrides };
    const capacity = Math.ceil((pcm.length / sampleRate) * PHASE_CHECK_HZ) + 2;
    const series: BounceSeries = {
        time: new Float64Array(capacity),
        value: new Float32Array(capacity),
        mode: new Uint8Array(capacity),
        locked: new Uint8Array(capacity),
    };
    const trust = createBeatTrust(trustConfig);
    const pulse = createBeatPulse();
    const weights: BounceWeights = { beats: 0, phase: 0, swell: 1 };
    let count = 0;
    replayTicks(pcm, sampleRate, (tick) => {
        const rhythm = tick.rhythm;
        trust.step(rhythm, tick.dt, weights);
        const hit = pulse.step(rhythm.beatCount, tick.dt, rhythm.bpm > 0 ? 60 / rhythm.bpm : undefined);
        const i = tick.index;
        series.time[i] = tick.time;
        series.value[i] = composeBassInkBounce(weights, hit, phasePulseFrom(rhythm.beatPhase), tick.presence, 0, 1);
        series.mode[i] = dominantMode(weights);
        series.locked[i] = rhythm.bpm > 0 && rhythm.tempoConfidence >= trustConfig.enterConfidence ? 1 : 0;
        count = i + 1;
    });
    return {
        time: series.time.subarray(0, count),
        value: series.value.subarray(0, count),
        mode: series.mode.subarray(0, count),
        locked: series.locked.subarray(0, count),
    };
}
