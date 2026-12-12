// Section energy: where in a DJ-style set the music is right now, as a level, a trend and one of four phases (warm-up,
// build-up, peak, cool-down). It is a pure, allocation-free module that any visualizer can instantiate; it reads no
// hub or tracker state of its own, only what the caller passes each frame, so it cannot change other visualizers.
//
// How it decides, in short. Three things are blended into one 0..1 level: the band energy in dB normalized against the
// track's own recent min and max (so quiet and loud sources, and a +12 dB gain, span the same scale), the bass presence
// and the onset density (both already gain-free). The level is smoothed over a few seconds and compared with a slower
// copy of itself for its trend. The phase then follows a small machine with enter/exit hysteresis and a minimum dwell.
// Warm-up and cool-down are both quiet; they differ only in whether a peak has been seen (D10). A bass cut is not
// loudness: after a peak it starts as cool-down and becomes build-up when the highs or the onset density rise, or after
// it has lasted long enough; before any peak it is warm-up until the same rise (D13).

// 0 warm-up, 1 build-up, 2 peak, 3 cool-down.
export type SectionPhase = 0 | 1 | 2 | 3;
export const SECTION_PHASE = { warmUp: 0, buildUp: 1, peak: 2, coolDown: 3 } as const;
export const SECTION_PHASE_LABELS = ['warm-up', 'build-up', 'peak', 'cool-down'] as const;

export interface SectionEnergyInput {
    // Absolute low-band level 0..1: the analyser's byte-spectrum bass level (bass ink's `bassLevel(spectrum, bassBins)`).
    // The byte scale is linear in dB, so a gain change is an offset, which the range followers remove.
    bassLevel: number;
    // Absolute mid and high levels 0..1 as `readBandLevels(...)` gives them over the same byte spectrum. Not the hub's
    // per-band normalized bands: those scale each band to its own recent loudest, so a quiet breakdown reads near 1.
    mid: number;
    high: number;
    // The hub's bass presence, 0..1.
    bassPresent: number;
    // Decayed count per second of band-onset threshold crossings, from `createOnsetRate`.
    onsetRate: number;
    // `rhythm.state.songChangeCount`.
    songChangeCount: number;
    // An optional caller cue that a drop is happening (bass ink passes its set director's drop). It is outside the
    // module's core: the phase machine works without it and only reaches peak a little later.
    drop?: boolean;
}

export interface SectionEnergyState {
    // 0..1 section energy.
    level: number;
    // -1..1: the level against its slower self; positive while the section is building.
    trend: number;
    // -1..1: the high band against its slower self.
    highTrend: number;
    phase: SectionPhase;
    // True once a peak has been seen since the last reseed.
    hasPeaked: boolean;
}

// Every tunable is a plain number so the dev script can override it with `--set NAME=VALUE`.
export interface SectionEnergyConfig {
    // Longest dt a step honors, seconds: a backgrounded tab's multi-second frame must not slam the smoothers and timers.
    maxDt: number;
    // Weights of bass, mid and high in the dB-domain energy (normalized by their sum).
    bassWeight: number;
    midWeight: number;
    highWeight: number;
    // Under this dB-domain energy the range followers freeze and the input counts as silence.
    noiseFloor: number;
    // Seconds of silence after which the tracker forgets everything and starts cold.
    silenceSeconds: number;
    // Time constants of the max follower's fall and the min follower's rise, seconds.
    rangeFallSeconds: number;
    rangeRiseSeconds: number;
    // The narrowest range the followers are read over, and the range a cold start assumes (both in level units).
    minRange: number;
    initialRange: number;
    // How the level mixes the normalized energy, the bass presence and the onset density (normalized by their sum).
    energyMix: number;
    presenceMix: number;
    onsetMix: number;
    // Onsets per second that count as a fully dense section.
    onsetScale: number;
    // The onset rate's own tunables: the 0..1 band-onset strength that counts as a hit, the seconds its count decays
    // over, and which bands count (bit b set counts band b; 7 is all three).
    onsetThreshold: number;
    onsetRateSeconds: number;
    onsetBandMask: number;
    // Smoothing of the level: seconds to rise and to fall, and the slower baseline its trend is measured against.
    levelRiseSeconds: number;
    levelFallSeconds: number;
    slowSeconds: number;
    // Level change against the baseline that reads as trend +-1.
    trendScale: number;
    // Highs and onset density: fast and slow smoothing, and the change that reads as +-1.
    fastSeconds: number;
    highSlowSeconds: number;
    highTrendScale: number;
    onsetTrendScale: number;
    // Bass presence smoothing and its enter and exit thresholds for a bass cut, and how long a cut must hold to end a peak.
    presenceSeconds: number;
    cutEnter: number;
    cutExit: number;
    cutPeakExitSeconds: number;
    // Level thresholds for entering and leaving the peak, and the level a drop cue needs to promote to peak.
    peakEnter: number;
    peakExit: number;
    dropMinLevel: number;
    // A bass cut becomes build-up on a high or onset trend at or above these, or, after a peak, after this many seconds.
    riseHighTrend: number;
    riseOnsetTrend: number;
    buildAfterCutSeconds: number;
    // With the bass back but below the peak, a trend at or above buildTrend starts a build-up, and a build-up lasts while
    // the trend stays at or above buildHoldTrend (a level that has stopped rising is no longer building).
    buildTrend: number;
    buildHoldTrend: number;
    // Seconds a phase must hold before the next change (a drop cue ignores it).
    minDwellSeconds: number;
    // How far a song change widens the range followers, in level units.
    songRelax: number;
}

export const sectionEnergyConfig: SectionEnergyConfig = Object.freeze({
    maxDt: 0.25,
    bassWeight: 0.6,
    midWeight: 0.2,
    highWeight: 0.2,
    noiseFloor: 0.05,
    silenceSeconds: 3,
    rangeFallSeconds: 30,
    rangeRiseSeconds: 30,
    minRange: 0.15,
    initialRange: 0.3,
    energyMix: 0.5,
    presenceMix: 0.3,
    onsetMix: 0.2,
    onsetScale: 12,
    onsetThreshold: 0.5,
    onsetRateSeconds: 2,
    onsetBandMask: 7,
    levelRiseSeconds: 1.5,
    levelFallSeconds: 3,
    slowSeconds: 6,
    trendScale: 0.15,
    fastSeconds: 2,
    highSlowSeconds: 10,
    highTrendScale: 0.08,
    onsetTrendScale: 2,
    presenceSeconds: 1,
    cutEnter: 0.12,
    cutExit: 0.3,
    cutPeakExitSeconds: 1.5,
    peakEnter: 0.6,
    peakExit: 0.45,
    dropMinLevel: 0.5,
    riseHighTrend: 0.5,
    riseOnsetTrend: 0.6,
    buildAfterCutSeconds: 10,
    buildTrend: 0.3,
    buildHoldTrend: 0.05,
    minDwellSeconds: 2,
    songRelax: 0.1,
});

export interface SectionEnergyTracker {
    readonly state: SectionEnergyState;
    // Mutates `state`; allocates nothing.
    step(input: Readonly<SectionEnergyInput>, dtSeconds: number): void;
    // Back to the initial state (source loss).
    reset(): void;
}

function clamp(value: number, low: number, high: number): number {
    return value < low ? low : value > high ? high : value;
}

// A finite number, or 0.
function finite(value: number): number {
    return Number.isFinite(value) ? value : 0;
}

// The share of the way to a target that one step of `dt` covers with time constant `tau`.
function gain(dt: number, tau: number): number {
    return tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
}

class SectionEnergyTrackerImpl implements SectionEnergyTracker {
    readonly state: SectionEnergyState = { level: 0, trend: 0, highTrend: 0, phase: 0, hasPeaked: false };
    private readonly config: SectionEnergyConfig;
    private seeded = false;
    private lo = 0;
    private hi = 0;
    private slow = 0;
    private highFast = 0;
    private highSlow = 0;
    private onsetFast = 0;
    private onsetSlow = 0;
    private presence = 0;
    private silent = 0;
    private dwell = 0;
    private cut = false;
    private cutSeconds = 0;
    private lastSongChange = Number.NaN;

    constructor(config: SectionEnergyConfig) {
        this.config = config;
    }

    reset(): void {
        const state = this.state;
        state.level = 0;
        state.trend = 0;
        state.highTrend = 0;
        state.phase = 0;
        state.hasPeaked = false;
        this.seeded = false;
        this.lo = 0;
        this.hi = 0;
        this.slow = 0;
        this.highFast = 0;
        this.highSlow = 0;
        this.onsetFast = 0;
        this.onsetSlow = 0;
        this.presence = 0;
        this.silent = 0;
        this.dwell = 0;
        this.cut = false;
        this.cutSeconds = 0;
        this.lastSongChange = Number.NaN;
    }

    step(input: Readonly<SectionEnergyInput>, dtSeconds: number): void {
        const config = this.config;
        const state = this.state;
        const dt = clamp(finite(dtSeconds), 0, config.maxDt);
        const bass = clamp(finite(input.bassLevel), 0, 1);
        const mid = clamp(finite(input.mid), 0, 1);
        const high = clamp(finite(input.high), 0, 1);
        const presence = clamp(finite(input.bassPresent), 0, 1);
        const onset = Math.max(0, finite(input.onsetRate));
        const weights = config.bassWeight + config.midWeight + config.highWeight;
        const energy =
            weights > 0 ? (config.bassWeight * bass + config.midWeight * mid + config.highWeight * high) / weights : 0;
        const loud = energy >= config.noiseFloor;

        // A song change counts from the second step on; the first value is only remembered.
        const songChanges = finite(input.songChangeCount);
        const changed = !Number.isNaN(this.lastSongChange) && songChanges !== this.lastSongChange;
        this.lastSongChange = songChanges;

        if (!loud) {
            this.silent += dt;
            if (this.silent >= config.silenceSeconds) {
                // Long silence: whatever comes next is a new start, not a continuation.
                const remembered = this.lastSongChange;
                this.reset();
                this.lastSongChange = remembered;
                return;
            }
        } else {
            this.silent = 0;
        }
        if (!this.seeded) {
            if (!loud) return;
            this.seed(energy, high, presence, onset);
        }

        // Range followers: the max falls slowly and jumps up, the min rises slowly and jumps down. Frozen under the floor
        // so a gap does not pull them toward silence.
        if (loud) {
            if (energy > this.hi) this.hi = energy;
            else this.hi += (energy - this.hi) * gain(dt, config.rangeFallSeconds);
            if (energy < this.lo) this.lo = energy;
            else this.lo += (energy - this.lo) * gain(dt, config.rangeRiseSeconds);
        }
        if (changed) {
            // D14: the new song re-ranges without the phase being touched.
            this.lo -= config.songRelax;
            this.hi += config.songRelax;
        }
        const range = Math.max(this.hi - this.lo, config.minRange);
        const floor = (this.hi + this.lo) / 2 - range / 2;
        const normalized = clamp((energy - floor) / range, 0, 1);
        const mix = config.energyMix + config.presenceMix + config.onsetMix;
        const instant =
            mix > 0
                ? (config.energyMix * normalized +
                      config.presenceMix * presence +
                      config.onsetMix * clamp(config.onsetScale > 0 ? onset / config.onsetScale : 0, 0, 1)) /
                  mix
                : 0;

        const level = state.level;
        state.level =
            level + (instant - level) * gain(dt, instant > level ? config.levelRiseSeconds : config.levelFallSeconds);
        this.slow += (state.level - this.slow) * gain(dt, config.slowSeconds);
        state.trend = clamp(config.trendScale > 0 ? (state.level - this.slow) / config.trendScale : 0, -1, 1);
        const fast = gain(dt, config.fastSeconds);
        this.highFast += (high - this.highFast) * fast;
        this.highSlow += (high - this.highSlow) * gain(dt, config.highSlowSeconds);
        this.onsetFast += (onset - this.onsetFast) * fast;
        this.onsetSlow += (onset - this.onsetSlow) * gain(dt, config.highSlowSeconds);
        state.highTrend = clamp(
            config.highTrendScale > 0 ? (this.highFast - this.highSlow) / config.highTrendScale : 0,
            -1,
            1,
        );
        const onsetTrend = config.onsetTrendScale > 0 ? (this.onsetFast - this.onsetSlow) / config.onsetTrendScale : 0;

        // Bass cut: the presence stays low, with enter and exit thresholds.
        this.presence += (presence - this.presence) * gain(dt, config.presenceSeconds);
        if (!this.cut && this.presence < config.cutEnter) {
            this.cut = true;
            this.cutSeconds = 0;
        } else if (this.cut && this.presence > config.cutExit) {
            this.cut = false;
            this.cutSeconds = 0;
        }
        if (this.cut) this.cutSeconds += dt;

        this.dwell += dt;
        if (input.drop === true && instant >= config.dropMinLevel) {
            // A drop cue promotes at once, without the dwell.
            this.enter(2);
            return;
        }
        const phase = state.phase;
        let next: SectionPhase = phase;
        if (phase === 2) {
            if (state.level < config.peakExit || (this.cut && this.cutSeconds >= config.cutPeakExitSeconds)) {
                next = 3;
            }
        } else if (state.level >= config.peakEnter && !this.cut) {
            next = 2;
        } else {
            const rising = state.highTrend >= config.riseHighTrend || onsetTrend >= config.riseOnsetTrend;
            const base: SectionPhase = state.hasPeaked ? 3 : 0;
            if (this.cut) {
                // Only after a peak does a long cut mean "the next build": before one, a bass-free intro can last as long as it
                // likes and stays warm-up until something rises.
                const waited = state.hasPeaked && this.cutSeconds >= config.buildAfterCutSeconds;
                next = rising || waited || phase === 1 ? 1 : base;
            } else if (state.trend >= config.buildTrend) {
                next = 1;
            } else if (phase === 1 && state.trend >= config.buildHoldTrend) {
                next = 1;
            } else {
                next = base;
            }
        }
        if (next !== phase && this.dwell >= config.minDwellSeconds) this.enter(next);
    }

    private seed(energy: number, high: number, presence: number, onset: number): void {
        const config = this.config;
        const state = this.state;
        this.seeded = true;
        this.lo = energy - config.initialRange / 2;
        this.hi = energy + config.initialRange / 2;
        const instant =
            (config.energyMix * 0.5 +
                config.presenceMix * presence +
                config.onsetMix * clamp(config.onsetScale > 0 ? onset / config.onsetScale : 0, 0, 1)) /
            Math.max(config.energyMix + config.presenceMix + config.onsetMix, 1e-9);
        state.level = instant;
        this.slow = instant;
        this.highFast = high;
        this.highSlow = high;
        this.onsetFast = onset;
        this.onsetSlow = onset;
        this.presence = presence;
        this.cut = presence < config.cutEnter;
        this.cutSeconds = 0;
        this.dwell = 0;
        state.phase = 0;
        state.hasPeaked = false;
    }

    private enter(phase: SectionPhase): void {
        this.state.phase = phase;
        if (phase === 2) this.state.hasPeaked = true;
        this.dwell = 0;
    }
}

export function createSectionEnergyTracker(config: SectionEnergyConfig = sectionEnergyConfig): SectionEnergyTracker {
    return new SectionEnergyTrackerImpl(config);
}

// Decayed count per second of bandOnsets threshold crossings (rising edges), all bands or a configured subset.
export interface OnsetRate {
    readonly rate: number;
    step(bandOnsets: ArrayLike<number>, dtSeconds: number): number;
    reset(): void;
}

// The longest band list the edge memory holds; extra bands are ignored.
const MAX_ONSET_BANDS = 8;

class OnsetRateImpl implements OnsetRate {
    rate = 0;
    private readonly threshold: number;
    private readonly seconds: number;
    private readonly mask: number;
    private readonly maxDt: number;
    private readonly above = new Uint8Array(MAX_ONSET_BANDS);

    constructor(config: SectionEnergyConfig) {
        this.threshold = config.onsetThreshold;
        this.seconds = config.onsetRateSeconds;
        this.mask = config.onsetBandMask;
        this.maxDt = config.maxDt;
    }

    step(bandOnsets: ArrayLike<number>, dtSeconds: number): number {
        const dt = clamp(finite(dtSeconds), 0, this.maxDt);
        let edges = 0;
        const bands = Math.min(bandOnsets.length, MAX_ONSET_BANDS);
        for (let band = 0; band < bands; band++) {
            const high = (this.mask & (1 << band)) !== 0 && finite(bandOnsets[band]) >= this.threshold ? 1 : 0;
            if (high === 1 && this.above[band] === 0) edges++;
            this.above[band] = high;
        }
        // Each edge adds 1 / seconds, so a steady stream of n edges per second settles at n.
        this.rate = this.rate * Math.exp(-dt / Math.max(this.seconds, 1e-6)) + edges / Math.max(this.seconds, 1e-6);
        return this.rate;
    }

    reset(): void {
        this.rate = 0;
        this.above.fill(0);
    }
}

export function createOnsetRate(config: SectionEnergyConfig = sectionEnergyConfig): OnsetRate {
    return new OnsetRateImpl(config);
}
