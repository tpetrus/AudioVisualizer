import type { AnalyserSettings } from '~/features/audio/types';
import { createOnsetRate, createSectionEnergyTracker, SECTION_PHASE } from '~/features/rhythm/sectionEnergy';
import type { SectionEnergyInput, SectionPhase } from '~/features/rhythm/sectionEnergy';
import { SIGNAL_MAX_DT } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { INTENSITY_FALL_SECONDS, INTENSITY_RISE_SECONDS } from './spinningVortexConfig';

// The analyser node the page asks the engine for: the Web Audio defaults the section energy tracker was tuned on
// (bass ink's), declared explicitly so another visualizer's change to its own node can never move these levels.
export const SPINNING_VORTEX_ANALYSER: AnalyserSettings = {
    fftSize: 2048,
    smoothingTimeConstant: 0.8,
    minDecibels: -100,
    maxDecibels: -30,
};

// Where the bass level reads the spectrum up to, and the log bands the mid and high levels use. Bass ink's values: the
// tracker's thresholds were tuned against levels read exactly this way.
export const INTENSITY_BASS_CUTOFF_HZ = 120;
export const INTENSITY_BAND_COLUMNS = 32;
export const INTENSITY_BAND_EDGES = { bassLow: 25, bassHigh: 140, midsHigh: 4000, highsHigh: 16000 } as const;

// How many bins (from bin 1) cover `cutoffHz`; at least 1. A local copy of bass ink's six-line helper: the module
// boundary keeps this visualizer from importing another one's folder.
export function intensityBassBinCount(sampleRate: number, fftSize: number, cutoffHz: number): number {
    return Math.max(1, Math.floor(cutoffHz / (sampleRate / fftSize)));
}

// Mean 0..1 level of bins 1..count of a byte spectrum (the analyser's dB-scaled 0..255 values). Local copy, as above.
export function intensityBassLevel(spectrum: Uint8Array, count: number): number {
    const last = Math.min(count, spectrum.length - 1);
    if (last < 1) return 0;
    let sum = 0;
    for (let i = 1; i <= last; i++) sum += spectrum[i];
    return sum / (last * 255);
}

// The analyser's absolute levels, 0..1 each, as bass ink reads them (see SectionEnergyInput).
export interface IntensityLevels {
    bass: number;
    mid: number;
    high: number;
}

export interface SpinningVortexIntensityInput {
    // Null or undefined while there is no analyser: the intensity then follows the hub's low end alone.
    levels: Readonly<IntensityLevels> | null | undefined;
    // The hub's sub and bass bands, 0..1.
    sub: number;
    bass: number;
    // `rhythm.state.bandOnsets` and `rhythm.state.songChangeCount`.
    bandOnsets: ArrayLike<number>;
    songChangeCount: number;
}

// Added to the section level while the tracker says peak: the level is smoothed over seconds and tops out below 1 on a
// real track, so the peak phase (which has its own hysteresis and dwell) gives the drop its last stretch of glow.
const PEAK_LIFT = 0.15;
// Without an analyser the hub's low end is all there is: it is ungated and not range-normalized, so it is smoothed
// slowly and scaled down, so a bare bassline never reads as the loudest passage.
const FALLBACK_SMOOTH_SECONDS = 0.75;
const FALLBACK_SCALE = 0.8;

function finite(value: number): number {
    return Number.isFinite(value) ? value : 0;
}

function clamp01(value: number): number {
    return value < 0 ? 0 : value > 1 ? 1 : value;
}

export interface SpinningVortexIntensity {
    // 0..1, slew-limited: it moves at most dt / INTENSITY_RISE_SECONDS up and dt / INTENSITY_FALL_SECONDS down per step.
    readonly value: number;
    // The section energy tracker's phase while the analyser feeds it, undefined otherwise (the aurora drift's input).
    readonly phase: SectionPhase | undefined;
    step(input: Readonly<SpinningVortexIntensityInput>, dtSeconds: number): number;
    // Back to 0 with a cold tracker (source loss, or on demand).
    reset(): void;
}

// The music's intensity as one number for the shader. It is mostly the shared section energy level (the track's own
// loudness range, gain-free, with trend and phase) plus a small peak lift, and then a slew limit, so a sudden jump in
// the music can only brighten the picture at the pace the contract allows (C5). It reads no hub flash: anything fast
// stays on the capped flash.
export function createSpinningVortexIntensity(): SpinningVortexIntensity {
    const tracker = createSectionEnergyTracker();
    const onsetRate = createOnsetRate();
    const sectionInput: SectionEnergyInput = {
        bassLevel: 0,
        mid: 0,
        high: 0,
        bassPresent: 0,
        onsetRate: 0,
        songChangeCount: 0,
    };
    let value = 0;
    let fallback = 0;
    let hadSource = false;

    return {
        get value() {
            return value;
        },
        get phase() {
            return hadSource ? tracker.state.phase : undefined;
        },
        step(input, dtSeconds) {
            const dt = Math.min(SIGNAL_MAX_DT, Math.max(0, finite(dtSeconds)));
            const low = clamp01(Math.max(finite(input.sub), finite(input.bass)));
            let target: number;
            const { levels } = input;
            if (levels) {
                hadSource = true;
                sectionInput.bassLevel = clamp01(finite(levels.bass));
                sectionInput.mid = clamp01(finite(levels.mid));
                sectionInput.high = clamp01(finite(levels.high));
                sectionInput.bassPresent = low;
                sectionInput.onsetRate = onsetRate.step(input.bandOnsets, dt);
                sectionInput.songChangeCount = finite(input.songChangeCount);
                tracker.step(sectionInput, dt);
                const { level, phase } = tracker.state;
                target = clamp01(level + (phase === SECTION_PHASE.peak ? PEAK_LIFT : 0));
                fallback = low * FALLBACK_SCALE;
            } else {
                if (hadSource) {
                    // The old source's history must not seed whatever comes next.
                    tracker.reset();
                    onsetRate.reset();
                    hadSource = false;
                }
                fallback += (low * FALLBACK_SCALE - fallback) * (1 - Math.exp(-dt / FALLBACK_SMOOTH_SECONDS));
                target = clamp01(fallback);
            }
            const up = dt / INTENSITY_RISE_SECONDS;
            const down = dt / INTENSITY_FALL_SECONDS;
            value = clamp01(value + Math.max(-down, Math.min(up, target - value)));
            return value;
        },
        reset() {
            tracker.reset();
            onsetRate.reset();
            value = 0;
            fallback = 0;
            hadSource = false;
        },
    };
}
