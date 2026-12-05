// The four candidate stages of the bass stage lab (decision D22 of docs/plans/bass-isolation-r3), each a causal,
// allocation-free class over the decimated low band, stepped once per hop (10 ms) with that hop's low-rate samples. They
// write kick events and strength, a bassline envelope and note onsets, and (the f0 stage) a pitch, into a caller-owned
// frame. Dev only: nothing under app/ imports this folder; what wins moves into app/features/rhythm/bass/ in S8.

import type { LabConfig } from './config';
import { Follower, LowBandFront, LowPass4, PeakFollower, RiseDetector, lowPass4DelayS } from './dsp';

// What one hop produced. Events carry their own (shifted) time; strength is the event's, 0 on a hop without one.
export interface StageFrame {
    kickOnset: number;
    kickTime: number;
    kickStrength: number;
    // The bassline's level, relative to its running peak (about 0..1).
    bassEnv: number;
    noteOnset: number;
    noteTime: number;
    pitchHz: number;
    confidence: number;
}

export function createStageFrame(): StageFrame {
    return {
        kickOnset: 0,
        kickTime: 0,
        kickStrength: 0,
        bassEnv: 0,
        noteOnset: 0,
        noteTime: 0,
        pitchHz: 0,
        confidence: 0,
    };
}

export function clearStageFrame(frame: StageFrame): void {
    frame.kickOnset = 0;
    frame.kickStrength = 0;
    frame.bassEnv = 0;
    frame.noteOnset = 0;
    frame.pitchHz = 0;
    frame.confidence = 0;
}

// What an earlier stage of the same set already found, for the stages that mask by it.
export interface StageContext {
    lastKickTime: number;
}

export interface BassStage {
    readonly name: string;
    // Seconds between a true onset and the moment the stage can report it (window lengths, not filter delay).
    readonly latencyS: number;
    readonly provides: { kick: boolean; bassline: boolean; pitch: boolean };
    reset(): void;
    // `low` holds `count` low-rate samples; the last is at `endTime` seconds.
    process(low: Float32Array, count: number, endTime: number, frame: StageFrame, context: StageContext): void;
}

// ---- 1. crossover chain ----
// Kick band below the split, bass band between it and the low-band edge (the rest of the decimated low band), each with
// a fast envelope, a slow one and a running peak; onsets are the fast one rising through a multiple of the slow one.
export class CrossoverStage implements BassStage {
    public readonly name = 'crossover';
    public readonly latencyS: number;
    public readonly provides = { kick: true, bassline: true, pitch: false };
    private readonly split: LowPass4;
    private readonly fastKick: Follower;
    private readonly slowKick: Follower;
    private readonly peakKick: PeakFollower;
    private readonly fastBass: Follower;
    private readonly slowBass: Follower;
    private readonly peakBass: PeakFollower;
    private readonly kickRise: RiseDetector;
    private readonly noteRise: RiseDetector;
    private readonly lowRate: number;
    private readonly kickShift: number;
    private readonly noteShift: number;

    public constructor(config: LabConfig, lowRate: number) {
        this.lowRate = lowRate;
        this.latencyS = 2 / lowRate + config.XO_KICK_ATTACK_S;
        this.split = new LowPass4(config.XO_SPLIT_HZ, lowRate);
        this.fastKick = new Follower(config.XO_KICK_ATTACK_S, config.XO_KICK_RELEASE_S, lowRate);
        this.slowKick = new Follower(config.XO_KICK_SLOW_S, config.XO_KICK_SLOW_S, lowRate);
        this.peakKick = new PeakFollower(config.PEAK_TAU_S, lowRate);
        this.fastBass = new Follower(config.XO_BASS_ATTACK_S, config.XO_BASS_RELEASE_S, lowRate);
        this.slowBass = new Follower(config.XO_NOTE_SLOW_S, config.XO_NOTE_SLOW_S, lowRate);
        this.peakBass = new PeakFollower(config.PEAK_TAU_S, lowRate);
        this.kickRise = new RiseDetector(config.XO_KICK_RATIO, config.XO_KICK_FLOOR, config.XO_KICK_REFRACTORY_S);
        this.noteRise = new RiseDetector(config.XO_NOTE_RATIO, config.XO_NOTE_FLOOR, config.XO_NOTE_REFRACTORY_S);
        // Group delay compensation (each term is the filter's delay at DC, see lowPass4DelayS): both bands went through the
        // 300 Hz front end; the kick band also through the 110 Hz split. The bass band is the front end's output minus the
        // kick band, so its own extra delay is taken as zero. The envelope followers' time constants are not group delay and
        // stay in the measured lag.
        const front = lowPass4DelayS(config.LOW_BAND_HZ);
        this.kickShift = -(front + lowPass4DelayS(config.XO_SPLIT_HZ));
        this.noteShift = -front;
    }

    public reset(): void {
        for (const item of [this.split, this.fastKick, this.slowKick, this.peakKick]) item.reset();
        for (const item of [this.fastBass, this.slowBass, this.peakBass, this.kickRise, this.noteRise]) item.reset();
    }

    public process(low: Float32Array, count: number, endTime: number, frame: StageFrame): void {
        for (let i = 0; i < count; i++) {
            const time = endTime - (count - 1 - i) / this.lowRate;
            const x = low[i];
            const kickBand = this.split.process(x);
            const eKick = this.fastKick.step(Math.abs(kickBand));
            const eBass = this.fastBass.step(Math.abs(x - kickBand));
            const peakKick = this.peakKick.step(eKick);
            const peakBass = this.peakBass.step(eBass);
            const slowKick = this.slowKick.step(eKick);
            const slowBass = this.slowBass.step(eBass);
            if (this.kickRise.step(eKick, slowKick, peakKick, time) && frame.kickOnset === 0) {
                frame.kickOnset = 1;
                frame.kickTime = time + this.kickShift;
                frame.kickStrength = peakKick > 0 ? eKick / peakKick : 0;
            }
            if (this.noteRise.step(eBass, slowBass, peakBass, time) && frame.noteOnset === 0) {
                frame.noteOnset = 1;
                frame.noteTime = time + this.noteShift;
            }
            if (i === count - 1) frame.bassEnv = peakBass > 0 ? eBass / peakBass : 0;
        }
    }
}

// ---- 2. low-band HPSS ----
// The hub's causal median split (descriptors.ts: harmonic is the lesser of a bin's power and its median over the last
// frames, the rest is percussive) on a short spectrum of the decimated low band. Percussive energy drives kick events,
// harmonic energy the bassline envelope and note onsets (a rise, or the dominant bin moving and staying).
export class HpssStage implements BassStage {
    public readonly name = 'hpss';
    public readonly latencyS: number;
    public readonly provides = { kick: true, bassline: true, pitch: false };
    private readonly size: number;
    private readonly bins: number;
    private readonly ring: Float32Array;
    private readonly cos: Float32Array;
    private readonly sin: Float32Array;
    private readonly history: Float32Array;
    private readonly column: Float32Array;
    private readonly depth: number;
    private readonly minFrames: number;
    private readonly power: Float32Array;
    private writeAt = 0;
    private frames = 0;
    private slot = 0;
    private candidate = -1;
    private candidateFrames = 0;
    private stableBin = -1;
    private readonly fastPercussive: Follower;
    private readonly slowPercussive: Follower;
    private readonly peakPercussive: PeakFollower;
    private readonly fastHarmonic: Follower;
    private readonly slowHarmonic: Follower;
    private readonly peakHarmonic: PeakFollower;
    private readonly kickRise: RiseDetector;
    private readonly noteRise: RiseDetector;
    private lastNote = -Infinity;
    private readonly noteRefractory: number;
    private readonly noteFloor: number;
    private readonly kickShift: number;
    private readonly noteShift: number;

    public constructor(config: LabConfig, lowRate: number, frameRate: number) {
        this.size = config.HPSS_WINDOW;
        this.latencyS = this.size / 2 / lowRate;
        this.bins = Math.max(2, Math.floor((config.LOW_BAND_HZ * this.size) / lowRate));
        this.ring = new Float32Array(this.size * 2);
        this.cos = new Float32Array(this.bins * this.size);
        this.sin = new Float32Array(this.bins * this.size);
        // A partial DFT of bins 1..bins with a Hann window folded into the tables: the low band has only a handful of bins.
        for (let k = 0; k < this.bins; k++) {
            for (let n = 0; n < this.size; n++) {
                const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / this.size);
                const angle = (-2 * Math.PI * (k + 1) * n) / this.size;
                this.cos[k * this.size + n] = hann * Math.cos(angle);
                this.sin[k * this.size + n] = hann * Math.sin(angle);
            }
        }
        this.depth = config.HPSS_MEDIAN_FRAMES;
        this.minFrames = config.HPSS_MIN_FRAMES;
        this.history = new Float32Array(this.depth * this.bins);
        this.column = new Float32Array(this.depth);
        this.power = new Float32Array(this.bins);
        this.fastPercussive = new Follower(0.005, 0.04, frameRate);
        this.slowPercussive = new Follower(config.SLOW_TAU_S, config.SLOW_TAU_S, frameRate);
        this.peakPercussive = new PeakFollower(config.PEAK_TAU_S, frameRate);
        this.fastHarmonic = new Follower(0.02, 0.06, frameRate);
        this.slowHarmonic = new Follower(config.SLOW_TAU_S, config.SLOW_TAU_S, frameRate);
        this.peakHarmonic = new PeakFollower(config.PEAK_TAU_S, frameRate);
        this.kickRise = new RiseDetector(config.HPSS_KICK_RATIO, config.HPSS_KICK_FLOOR, config.HPSS_KICK_REFRACTORY_S);
        this.noteRise = new RiseDetector(config.HPSS_NOTE_RATIO, config.HPSS_NOTE_FLOOR, config.HPSS_NOTE_REFRACTORY_S);
        this.noteRefractory = config.HPSS_NOTE_REFRACTORY_S;
        this.noteFloor = config.HPSS_NOTE_FLOOR;
        // Group delay compensation: the front end's, plus the Hann window's: its weight is centered half a window before the
        // frame's end, so what the spectrum shows happened that long ago on average.
        const delay = lowPass4DelayS(config.LOW_BAND_HZ) + this.size / 2 / lowRate;
        this.kickShift = -delay;
        this.noteShift = -delay;
    }

    public reset(): void {
        this.ring.fill(0);
        this.history.fill(0);
        this.writeAt = 0;
        this.frames = 0;
        this.slot = 0;
        this.candidate = -1;
        this.candidateFrames = 0;
        this.stableBin = -1;
        this.lastNote = -Infinity;
        for (const item of [this.fastPercussive, this.slowPercussive, this.peakPercussive]) item.reset();
        for (const item of [this.fastHarmonic, this.slowHarmonic, this.peakHarmonic]) item.reset();
        this.kickRise.reset();
        this.noteRise.reset();
    }

    public process(low: Float32Array, count: number, endTime: number, frame: StageFrame): void {
        const size = this.size;
        for (let i = 0; i < count; i++) {
            this.ring[this.writeAt] = low[i];
            this.ring[this.writeAt + size] = low[i];
            this.writeAt = (this.writeAt + 1) % size;
        }
        // The window is the last `size` samples: from writeAt (the oldest) for `size` samples of the doubled ring.
        const start = this.writeAt;
        let percussive = 0;
        let harmonic = 0;
        let strongest = 0;
        let strongestBin = -1;
        const split = this.frames + 1 >= this.minFrames;
        for (let k = 0; k < this.bins; k++) {
            let re = 0;
            let im = 0;
            const base = k * size;
            for (let n = 0; n < size; n++) {
                const v = this.ring[start + n];
                re += v * this.cos[base + n];
                im += v * this.sin[base + n];
            }
            const p = re * re + im * im;
            this.power[k] = p;
            this.history[this.slot * this.bins + k] = p;
        }
        const held = Math.min(this.depth, this.frames + 1);
        for (let k = 0; k < this.bins; k++) {
            const p = this.power[k];
            let h = p;
            if (split) {
                for (let j = 0; j < held; j++) {
                    const value = this.history[j * this.bins + k];
                    let m = j;
                    while (m > 0 && this.column[m - 1] > value) {
                        this.column[m] = this.column[m - 1];
                        m--;
                    }
                    this.column[m] = value;
                }
                h = Math.min(p, this.column[held >> 1]);
            }
            harmonic += h;
            percussive += p - h;
            if (h > strongest) {
                strongest = h;
                strongestBin = k;
            }
        }
        this.slot = (this.slot + 1) % this.depth;
        this.frames++;

        const ep = Math.sqrt(percussive);
        const eh = Math.sqrt(harmonic);
        const fp = this.fastPercussive.step(ep);
        const sp = this.slowPercussive.step(fp);
        const pp = this.peakPercussive.step(fp);
        const fh = this.fastHarmonic.step(eh);
        const sh = this.slowHarmonic.step(fh);
        const ph = this.peakHarmonic.step(fh);
        if (split && this.kickRise.step(fp, sp, pp, endTime)) {
            frame.kickOnset = 1;
            frame.kickTime = endTime + this.kickShift;
            frame.kickStrength = pp > 0 ? fp / pp : 0;
        }
        let note = split && this.noteRise.step(fh, sh, ph, endTime);
        // A new dominant bin that stays for three frames is a new note even when the level does not rise.
        if (strongestBin !== this.candidate) {
            this.candidate = strongestBin;
            this.candidateFrames = 1;
        } else if (++this.candidateFrames === 3 && strongestBin !== this.stableBin) {
            const moved = this.stableBin < 0 || Math.abs(strongestBin - this.stableBin) >= 2;
            this.stableBin = strongestBin;
            if (moved && fh > this.noteFloor * ph && endTime - this.lastNote >= this.noteRefractory) note = true;
        }
        if (note) {
            this.lastNote = endTime;
            frame.noteOnset = 1;
            frame.noteTime = endTime + this.noteShift;
        }
        frame.bassEnv = ph > 0 ? fh / ph : 0;
    }
}

// ---- 3. kick template matching ----
// A normalized matched filter of a short kick shape over the low band, one correlation per low-rate sample; a local
// maximum above the threshold, with enough level, is a kick starting one template length before. The template starts as
// a decaying sweep and moves toward the windows of confident hits (the shape of this track's kick).
export class KickTemplateStage implements BassStage {
    public readonly name = 'template';
    public readonly latencyS: number;
    public readonly provides = { kick: true, bassline: false, pitch: false };
    private readonly length: number;
    private readonly template: Float32Array;
    private readonly initial: Float32Array;
    private readonly ring: Float32Array;
    private readonly scratch: Float32Array;
    private writeAt = 0;
    private samples = 0;
    private energy = 0;
    private previous = 0;
    private beforePrevious = 0;
    private lastFire = -Infinity;
    private readonly peak: PeakFollower;
    private readonly lowRate: number;
    private readonly threshold: number;
    private readonly confident: number;
    private readonly rate: number;
    private readonly seedHits: number;
    private readonly seedRate: number;
    private hits = 0;
    private readonly refractory: number;
    private readonly levelFloor: number;
    private readonly shift: number;

    public constructor(config: LabConfig, lowRate: number) {
        this.lowRate = lowRate;
        this.length = Math.max(8, Math.round(config.TEMPLATE_LENGTH_S * lowRate));
        this.latencyS = this.length / lowRate;
        this.template = new Float32Array(this.length);
        this.initial = new Float32Array(this.length);
        this.ring = new Float32Array(this.length * 2);
        this.scratch = new Float32Array(this.length);
        // A kick: a sine sweeping from 120 Hz down to 55 Hz under a 35 ms decay.
        let phase = 0;
        for (let n = 0; n < this.length; n++) {
            const t = n / lowRate;
            const hz = 55 + 65 * Math.exp(-t / 0.02);
            phase += (2 * Math.PI * hz) / lowRate;
            this.initial[n] = Math.sin(phase) * Math.exp(-t / 0.035);
        }
        this.peak = new PeakFollower(config.PEAK_TAU_S, lowRate);
        this.threshold = config.TEMPLATE_THRESHOLD;
        this.confident = config.TEMPLATE_CONFIDENT;
        this.rate = config.TEMPLATE_RATE;
        this.seedHits = config.TEMPLATE_SEED_HITS;
        this.seedRate = config.TEMPLATE_SEED_RATE;
        this.refractory = config.TEMPLATE_REFRACTORY_S;
        this.levelFloor = config.TEMPLATE_LEVEL_FLOOR;
        // Group delay compensation: the front end's, and one low-rate sample because the maximum is only known a sample
        // later. The window start (one template length back) is already taken out where the time is made.
        this.shift = -(lowPass4DelayS(config.LOW_BAND_HZ) + 1 / lowRate);
        this.reset();
    }

    public reset(): void {
        this.template.set(this.initial);
        normalize(this.template);
        this.ring.fill(0);
        this.writeAt = 0;
        this.samples = 0;
        this.energy = 0;
        this.previous = 0;
        this.beforePrevious = 0;
        this.lastFire = -Infinity;
        this.hits = 0;
        this.peak.reset();
    }

    public process(low: Float32Array, count: number, endTime: number, frame: StageFrame): void {
        const length = this.length;
        for (let i = 0; i < count; i++) {
            const time = endTime - (count - 1 - i) / this.lowRate;
            const x = low[i];
            const old = this.ring[this.writeAt];
            this.ring[this.writeAt] = x;
            this.ring[this.writeAt + length] = x;
            this.writeAt = (this.writeAt + 1) % length;
            this.energy = Math.max(0, this.energy + x * x - old * old);
            this.samples++;
            const rms = Math.sqrt(this.energy / length);
            const peak = this.peak.step(rms);
            // The correlation of the last `length` samples (oldest first from writeAt) with the template.
            let dot = 0;
            const start = this.writeAt;
            for (let n = 0; n < length; n++) dot += this.ring[start + n] * this.template[n];
            const ncc = this.energy > 1e-12 ? Math.abs(dot) / Math.sqrt(this.energy) : 0;
            // The previous sample was the local maximum when it beat both of its neighbors.
            if (
                this.samples > length + 2 &&
                this.previous >= this.beforePrevious &&
                this.previous > ncc &&
                this.previous >= this.threshold &&
                rms >= this.levelFloor * peak &&
                time - this.lastFire >= this.refractory
            ) {
                this.lastFire = time;
                if (frame.kickOnset === 0) {
                    frame.kickOnset = 1;
                    frame.kickTime = time - length / this.lowRate + this.shift;
                    frame.kickStrength = this.previous * Math.min(1, rms / Math.max(peak, 1e-9));
                }
                const seeding = this.hits < this.seedHits;
                if (seeding || this.previous >= this.confident) {
                    this.hits++;
                    this.adapt(start, dot < 0 ? -1 : 1, seeding ? this.seedRate : this.rate);
                }
            }
            this.beforePrevious = this.previous;
            this.previous = ncc;
        }
    }

    // Moves the template toward the window that matched (one sample later than the maximum, which a 2 kHz template shrugs
    // off), keeping its unit norm.
    private adapt(start: number, sign: number, rate: number): void {
        const length = this.length;
        let norm = 0;
        for (let n = 0; n < length; n++) norm += this.ring[start + n] * this.ring[start + n];
        if (norm <= 0) return;
        const scale = sign / Math.sqrt(norm);
        for (let n = 0; n < length; n++) {
            this.scratch[n] = (1 - rate) * this.template[n] + rate * this.ring[start + n] * scale;
        }
        normalize(this.scratch);
        this.template.set(this.scratch);
    }
}

function normalize(values: Float32Array): void {
    let sum = 0;
    for (let n = 0; n < values.length; n++) sum += values[n] * values[n];
    const scale = sum > 0 ? 1 / Math.sqrt(sum) : 0;
    for (let n = 0; n < values.length; n++) values[n] *= scale;
}

// ---- 4. sub-bass f0 tracking ----
// YIN on the decimated low band: the cumulative-mean-normalized difference over a window, the first dip under the
// threshold (else the deepest), parabolic interpolation. A pitch is voiced under F0_VOICED; a note starts when voicing
// begins, when the pitch steps by a semitone or so and holds, or when the level restrikes at the same pitch. Pitches
// within F0_KICK_MASK_S of a kick from an earlier stage of the set are the kick's glide and start no note.
export class F0Stage implements BassStage {
    public readonly name = 'f0';
    public readonly latencyS: number;
    public readonly provides = { kick: false, bassline: true, pitch: true };
    private readonly window: number;
    private readonly tauMin: number;
    private readonly tauMax: number;
    private readonly ring: Float32Array;
    private readonly cmnd: Float32Array;
    private readonly length: number;
    private writeAt = 0;
    private samples = 0;
    private lastPitch = 0;
    private unvoiced = 99;
    private stepFrames = 0;
    private lastNote = -Infinity;
    private readonly fast: Follower;
    private readonly slow: Follower;
    private readonly peak: PeakFollower;
    private readonly levelPeak: PeakFollower;
    private readonly restrike: RiseDetector;
    private readonly lowRate: number;
    private readonly config: LabConfig;

    public constructor(config: LabConfig, lowRate: number, frameRate: number) {
        this.config = config;
        this.lowRate = lowRate;
        this.window = config.F0_WINDOW;
        this.tauMin = Math.max(2, Math.floor(lowRate / config.F0_MAX_HZ));
        this.tauMax = Math.ceil(lowRate / config.F0_MIN_HZ);
        this.length = this.window + this.tauMax;
        this.latencyS = this.window / 2 / lowRate;
        this.ring = new Float32Array(this.length * 2);
        this.cmnd = new Float32Array(this.tauMax + 1);
        this.fast = new Follower(0.01, 0.05, frameRate);
        this.slow = new Follower(config.SLOW_TAU_S, config.SLOW_TAU_S, frameRate);
        this.peak = new PeakFollower(config.PEAK_TAU_S, frameRate);
        this.levelPeak = new PeakFollower(config.PEAK_TAU_S, frameRate);
        this.restrike = new RiseDetector(config.F0_RESTRIKE_RATIO, 0.1, config.F0_REFRACTORY_S);
    }

    public reset(): void {
        this.ring.fill(0);
        this.writeAt = 0;
        this.samples = 0;
        this.lastPitch = 0;
        this.unvoiced = 99;
        this.stepFrames = 0;
        this.lastNote = -Infinity;
        for (const item of [this.fast, this.slow, this.peak, this.levelPeak, this.restrike]) item.reset();
    }

    public process(low: Float32Array, count: number, endTime: number, frame: StageFrame, context: StageContext): void {
        const length = this.length;
        let hopEnergy = 0;
        for (let i = 0; i < count; i++) {
            this.ring[this.writeAt] = low[i];
            this.ring[this.writeAt + length] = low[i];
            this.writeAt = (this.writeAt + 1) % length;
            hopEnergy += low[i] * low[i];
        }
        this.samples += count;
        const level = Math.sqrt(hopEnergy / Math.max(1, count));
        const fast = this.fast.step(level);
        const slow = this.slow.step(fast);
        const peak = this.peak.step(fast);
        frame.bassEnv = peak > 0 ? fast / peak : 0;
        if (this.samples < length) return;

        // YIN: d(tau) over the last `window` samples against the ones `tau` earlier.
        const start = this.writeAt;
        const window = this.window;
        const ring = this.ring;
        const newest = start + length - window;
        let running = 0;
        let windowEnergy = 0;
        for (let j = 0; j < window; j++) windowEnergy += ring[newest + j] * ring[newest + j];
        this.cmnd[0] = 1;
        let best = -1;
        let bestValue = Infinity;
        for (let tau = 1; tau <= this.tauMax; tau++) {
            let d = 0;
            for (let j = 0; j < window; j++) {
                const diff = ring[newest + j] - ring[newest + j - tau];
                d += diff * diff;
            }
            running += d;
            const value = running > 0 ? (d * tau) / running : 1;
            this.cmnd[tau] = value;
            if (tau < this.tauMin) continue;
            if (best < 0 && value < this.config.F0_THRESHOLD && tau > this.tauMin) {
                // Walk down to the bottom of this dip on the next samples.
                best = tau;
                bestValue = value;
            } else if (best >= 0 && this.cmnd[tau - 1] <= value && tau - 1 === best) {
                break;
            } else if (best >= 0 && value < bestValue) {
                best = tau;
                bestValue = value;
            } else if (best >= 0) {
                break;
            }
        }
        if (best < 0) {
            for (let tau = this.tauMin; tau <= this.tauMax; tau++) {
                if (this.cmnd[tau] < bestValue) {
                    bestValue = this.cmnd[tau];
                    best = tau;
                }
            }
        }
        const levelPeak = this.levelPeak.step(Math.sqrt(windowEnergy / window));
        const audible = Math.sqrt(windowEnergy / window) >= this.config.F0_LEVEL_FLOOR * levelPeak;
        const voiced = audible && best > 0 && bestValue < this.config.F0_VOICED;
        let pitch = 0;
        if (voiced) {
            let tau = best;
            if (best > this.tauMin && best < this.tauMax) {
                const a = this.cmnd[best - 1];
                const b = this.cmnd[best];
                const c = this.cmnd[best + 1];
                const denominator = a - 2 * b + c;
                if (denominator > 1e-9) tau = best + (0.5 * (a - c)) / denominator;
            }
            pitch = this.lowRate / tau;
        }
        frame.pitchHz = pitch;
        frame.confidence = voiced ? Math.max(0, 1 - bestValue) : 0;

        const masked = endTime - context.lastKickTime < this.config.F0_KICK_MASK_S;
        let noteShift = 0;
        const front = lowPass4DelayS(this.config.LOW_BAND_HZ);
        const pitchDelay = front + this.config.F0_WINDOW / 2 / this.lowRate;
        let note = false;
        if (voiced) {
            const wasUnvoiced = this.unvoiced >= 3;
            this.unvoiced = 0;
            if (this.lastPitch <= 0 || wasUnvoiced) {
                note = true;
                noteShift = -pitchDelay;
                this.lastPitch = pitch;
                this.stepFrames = 0;
            } else {
                const semitones = Math.abs(12 * Math.log2(pitch / this.lastPitch));
                if (semitones >= this.config.F0_STEP_SEMITONES) {
                    if (++this.stepFrames >= 2) {
                        note = true;
                        noteShift = -pitchDelay;
                        this.lastPitch = pitch;
                        this.stepFrames = 0;
                    }
                } else {
                    this.stepFrames = 0;
                    this.lastPitch += (pitch - this.lastPitch) * 0.2;
                }
            }
            if (!note && this.restrike.step(fast, slow, peak, endTime)) {
                note = true;
                noteShift = -front;
            }
        } else {
            this.unvoiced++;
            this.stepFrames = 0;
        }
        if (note && masked) {
            this.lastPitch = pitch;
            note = false;
        }
        if (note && endTime - this.lastNote >= this.config.F0_REFRACTORY_S) {
            this.lastNote = endTime;
            frame.noteOnset = 1;
            frame.noteTime = endTime + noteShift;
        }
    }
}

// ---- sets ----
// One front end and one or more stages stepped in the order given, as a shipped tracker would run them. The kick comes
// from the first stage that has one, the envelope from the first that has one, the pitch from the f0 stage, and the
// notes from the f0 stage when present (its notes are masked by the kicks before it) else from the envelope's owner.
export interface StageSetParts {
    kick?: StageFrame;
    env?: StageFrame;
    notes?: StageFrame;
    pitch?: StageFrame;
}

export const STAGE_NAMES = ['crossover', 'hpss', 'template', 'f0'] as const;
export type StageName = (typeof STAGE_NAMES)[number];

export class StageSet {
    public readonly frame: StageFrame = createStageFrame();
    public readonly frameRate: number;
    public readonly latencyS: Record<string, number> = {};
    private readonly front: LowBandFront;
    private readonly low: Float32Array;
    private readonly stages: BassStage[] = [];
    private readonly frames: StageFrame[] = [];
    private readonly context: StageContext = { lastKickTime: -Infinity };
    private readonly parts: StageSetParts = {};
    private readonly owners: { kick: number; env: number; notes: number; pitch: number } = {
        kick: -1,
        env: -1,
        notes: -1,
        pitch: -1,
    };

    public constructor(
        names: readonly StageName[],
        public readonly sampleRate: number,
        public readonly hopSamples: number,
        config: LabConfig,
    ) {
        this.front = new LowBandFront(sampleRate, config.LOW_BAND_HZ, config.LOW_RATE_HZ);
        this.low = new Float32Array(Math.ceil(hopSamples / this.front.factor) + 2);
        this.frameRate = sampleRate / hopSamples;
        const lowRate = this.front.lowRate;
        names.forEach((name, index) => {
            const stage =
                name === 'crossover'
                    ? new CrossoverStage(config, lowRate)
                    : name === 'hpss'
                      ? new HpssStage(config, lowRate, this.frameRate)
                      : name === 'template'
                        ? new KickTemplateStage(config, lowRate)
                        : new F0Stage(config, lowRate, this.frameRate);
            this.stages.push(stage);
            this.frames.push(createStageFrame());
            this.latencyS[name] = stage.latencyS;
            if (stage.provides.kick && this.owners.kick < 0) this.owners.kick = index;
            if (stage.provides.bassline && this.owners.env < 0) this.owners.env = index;
            if (stage.provides.pitch) this.owners.pitch = index;
        });
        this.owners.notes = this.owners.pitch >= 0 ? this.owners.pitch : this.owners.env;
    }

    public get stageCount(): number {
        return this.stages.length;
    }

    public reset(): void {
        this.front.reset();
        for (const stage of this.stages) stage.reset();
        this.context.lastKickTime = -Infinity;
    }

    // One hop of full-rate audio ending at `endTime`.
    public process(input: Float32Array, start: number, endTime: number): StageFrame {
        const count = this.front.process(input, start, this.hopSamples, this.low);
        const out = this.frame;
        clearStageFrame(out);
        for (let i = 0; i < this.stages.length; i++) {
            const frame = this.frames[i];
            clearStageFrame(frame);
            this.stages[i].process(this.low, count, endTime, frame, this.context);
            if (i === this.owners.kick && frame.kickOnset === 1) this.context.lastKickTime = frame.kickTime;
        }
        const { kick, env, notes, pitch } = this.owners;
        if (kick >= 0) {
            out.kickOnset = this.frames[kick].kickOnset;
            out.kickTime = this.frames[kick].kickTime;
            out.kickStrength = this.frames[kick].kickStrength;
        }
        if (env >= 0) out.bassEnv = this.frames[env].bassEnv;
        if (notes >= 0) {
            out.noteOnset = this.frames[notes].noteOnset;
            out.noteTime = this.frames[notes].noteTime;
        }
        if (pitch >= 0) {
            out.pitchHz = this.frames[pitch].pitchHz;
            out.confidence = this.frames[pitch].confidence;
        }
        return out;
    }
}
