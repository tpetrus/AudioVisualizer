import { AudioHub } from '../../app/features/audio/hub/audioHub';
import { BandOnsets } from '../../app/features/rhythm/bandOnsets';
import { Fft } from '../../app/features/rhythm/fft';
import { OnsetExtractor, packFrame } from '../../app/features/rhythm/onsetExtractor';
import { RhythmAnalyzer } from '../../app/features/rhythm/rhythmAnalyzer';
import {
    BATCH_FRAMES,
    FEATURE_ONSET_BAND_COUNT,
    FFT_SIZE,
    FRAME_STRIDE,
    HUB_BAND_COUNT,
} from '../../app/features/rhythm/rhythmConfig';
import { FEATURE_MESSAGE_VERSION, type FeatureBatch, type RhythmState } from '../../app/features/rhythm/types';
import { BASS_INK_ANALYSER } from '../../app/features/visualizers/bass-ink/bassInkAnalyser';
import { bassInkConfig } from '../../app/features/visualizers/bass-ink/bassInkConfig';
import { bassInkSceneConfig } from '../../app/features/visualizers/bass-ink/bassInkSceneConfig';
import { bassBinCount, bassLevel, EnergyTracker } from '../../app/features/visualizers/bass-ink/energyEnvelope';
import { SetDirector } from '../../app/features/visualizers/bass-ink/setDirector';
import {
    createBandLevelState,
    readBandLevels,
    type BandLevels,
} from '../../app/features/visualizers/shared/bandLevels';
import { applyAgc } from '../scorecard/engine/agc';
import { RENDER_HZ } from '../scorecard/engine/replay';

// The offline replay phase-check measures with: the app's own rhythm and hub pipeline over decoded PCM on the 60 Hz
// render clock, modeled on scripts/scorecard/engine/setDirector.ts. At every render tick it hands the caller what bass
// ink would have in hand at that moment: the analyser's absolute bass, mid and high levels, the hub's bass presence, the
// rhythm state (tempo, beats, band onsets, song changes) and the set director's drop cue. The per-tick callback is the
// seam a later offline check (the bounce check against .beats.json) plugs into, so it needs no second replay loop.
//
// Fidelity notes. The analyser is emulated from the post-gain audio with the Web Audio spec's steps (a Blackman window
// over the last fftSize samples, magnitudes over fftSize, one smoothing step per read, the dB-to-byte mapping), read once
// per 60 Hz tick over all bins with a real FFT. A browser reads it at the animation frame's real time, so the levels
// differ slightly from a live run. The rhythm state reaches the tick at batch arrival times exactly as in replay.ts.

export const PHASE_CHECK_HZ = RENDER_HZ;

// One render tick's view. The object and its arrays are reused: copy what you keep.
export interface ReplayTick {
    index: number;
    // Seconds on the audio clock.
    time: number;
    // Seconds since the previous tick (0 at the first).
    dt: number;
    // The bass ink analyser's absolute levels, 0..1.
    bassLevel: number;
    mid: number;
    high: number;
    // The hub's bass presence, 0..1.
    presence: number;
    // True while the set director's cue is the drop.
    drop: boolean;
    // The tracker's state after this tick's phase update (bpm, tempoConfidence, beatCount, beatPhase, bandOnsets, ...).
    rhythm: Readonly<RhythmState>;
}

const BLACKMAN_ALPHA = 0.16;

// The analyser's smoothed byte spectrum from audio samples. Allocates once, at construction.
export class AnalyserBytes {
    readonly bytes: Uint8Array;
    private readonly size = BASS_INK_ANALYSER.fftSize;
    private readonly fft: Fft;
    private readonly window: Float32Array;
    private readonly re: Float32Array;
    private readonly im: Float32Array;
    private readonly smoothed: Float64Array;

    constructor() {
        const size = this.size;
        this.fft = new Fft(size);
        this.window = new Float32Array(size);
        const a0 = (1 - BLACKMAN_ALPHA) / 2;
        const a2 = BLACKMAN_ALPHA / 2;
        for (let n = 0; n < size; n++) {
            this.window[n] = a0 - 0.5 * Math.cos((2 * Math.PI * n) / size) + a2 * Math.cos((4 * Math.PI * n) / size);
        }
        this.re = new Float32Array(size);
        this.im = new Float32Array(size);
        this.smoothed = new Float64Array(size / 2);
        this.bytes = new Uint8Array(size / 2);
    }

    // One getByteFrequencyData call at the moment the audio has reached sample `end` (exclusive). Samples before the
    // start of the audio read as silence.
    read(pcm: Float32Array, end: number): void {
        const { size, re, im, window, smoothed, bytes } = this;
        const start = end - size;
        for (let n = 0; n < size; n++) {
            const index = start + n;
            re[n] = index >= 0 && index < pcm.length ? pcm[index] * window[n] : 0;
            im[n] = 0;
        }
        this.fft.forward(re, im);
        const tau = BASS_INK_ANALYSER.smoothingTimeConstant;
        const { minDecibels, maxDecibels } = BASS_INK_ANALYSER;
        const range = maxDecibels - minDecibels;
        for (let bin = 0; bin < size / 2; bin++) {
            const magnitude = Math.hypot(re[bin], im[bin]) / size;
            smoothed[bin] = tau * smoothed[bin] + (1 - tau) * magnitude;
            const decibels = 20 * Math.log10(smoothed[bin]);
            bytes[bin] = Math.min(255, Math.max(0, Math.floor((255 * (decibels - minDecibels)) / range)));
        }
    }
}

export interface ReplayOptions {
    // Applies the engine's automatic gain control to the PCM first (default true).
    agc?: boolean;
}

// Replays `pcm` and calls `onTick` once per render tick, in time order. Deterministic.
export function replayTicks(
    pcm: Float32Array,
    sampleRate: number,
    onTick: (tick: ReplayTick) => void,
    options: ReplayOptions = {},
): void {
    const audio = options.agc === false ? pcm : applyAgc(pcm, sampleRate);
    const extractor = new OnsetExtractor(sampleRate);
    const analyzer = new RhythmAnalyzer(extractor.frameRate);
    const state = analyzer.state;
    const analyser = new AnalyserBytes();
    const binHz = sampleRate / BASS_INK_ANALYSER.fftSize;
    const bassBins = bassBinCount(sampleRate, BASS_INK_ANALYSER.fftSize, bassInkConfig.energy.bassCutoffHz);
    const bandState = createBandLevelState(bassInkSceneConfig.orbit.columns);
    const bands: BandLevels = { bass: 0, mids: 0, highs: 0, combined: 0 };
    // The hub carries the bass presence; its gate-input reader is not read here.
    const hub = new AudioHub({ gateBass: { level: () => 0, dispose: () => {} } });
    const bandOnsets = new BandOnsets(sampleRate, extractor.frameRate);
    const onsetCapacity = BATCH_FRAMES * FEATURE_ONSET_BAND_COUNT;
    const batch: FeatureBatch = {
        version: FEATURE_MESSAGE_VERSION,
        time0: 0,
        count: 0,
        frames: new Float32Array(0),
        frameTimes: new Float64Array(BATCH_FRAMES),
        bandEnergy: new Float32Array(BATCH_FRAMES * HUB_BAND_COUNT),
        onsetCount: 0,
        onsetBand: new Uint8Array(onsetCapacity),
        onsetTime: new Float64Array(onsetCapacity),
        onsetStrength: new Float32Array(onsetCapacity),
    };
    const energy = new EnergyTracker();
    const director = new SetDirector();
    const dt = 1 / RENDER_HZ;
    const tick: ReplayTick = {
        index: 0,
        time: 0,
        dt: 0,
        bassLevel: 0,
        mid: 0,
        high: 0,
        presence: 0,
        drop: false,
        rhythm: state,
    };

    let index = 0;
    // One animation frame: the tracker's phase to the render time, the hub and analyser read, the director steps.
    const renderTick = (): void => {
        const time = index * dt;
        analyzer.updatePhase(time);
        hub.update(time);
        analyser.read(audio, Math.floor(time * sampleRate));
        readBandLevels(analyser.bytes, binHz, bassInkSceneConfig.orbit.bandEdges, bandState, bands);
        tick.index = index;
        tick.time = time;
        tick.dt = index === 0 ? 0 : dt;
        tick.bassLevel = bassLevel(analyser.bytes, bassBins);
        tick.mid = bands.mids;
        tick.high = bands.highs;
        tick.presence = hub.snapshot.bassPresence;
        energy.update(tick.bassLevel, dt);
        director.update(state, energy, time);
        tick.drop = director.cue.phase === 'drop';
        index++;
        onTick(tick);
    };

    // The tracker analyzes whole batches when the last frame arrives; ticks before that have not seen them.
    const frames = new Float32Array(BATCH_FRAMES * FRAME_STRIDE);
    const times = new Float64Array(BATCH_FRAMES);
    let queued = 0;
    const kickBand = new Uint8Array(onsetCapacity);
    const kickTime = new Float64Array(onsetCapacity);
    const kickStrength = new Float32Array(onsetCapacity);
    let kicks = 0;
    const onOnset = (band: number, eventTime: number, strength: number): void => {
        if (kicks >= onsetCapacity) return;
        kickBand[kicks] = band;
        kickTime[kicks] = eventTime;
        kickStrength[kicks] = strength;
        kicks++;
    };
    const deliver = (arrival: number): void => {
        while (index * dt < arrival) renderTick();
        analyzer.pushKicks(kickBand, kickTime, kickStrength, kicks);
        kicks = 0;
        for (let i = 0; i < queued; i++) {
            analyzer.pushFrame(times[i], frames, i * FRAME_STRIDE);
            analyzer.updatePhase(times[i]);
        }
        batch.count = queued;
        batch.frameTimes.set(times.subarray(0, queued));
        hub.onBatch(batch);
        queued = 0;
    };
    const blockSize = 128;
    for (let offset = 0; offset < audio.length; offset += blockSize) {
        extractor.push(audio.subarray(offset, Math.min(audio.length, offset + blockSize)), (frame) => {
            const time = (frame.endSample - FFT_SIZE / 2) / sampleRate;
            packFrame(frame, frames, queued * FRAME_STRIDE);
            times[queued] = time;
            bandOnsets.push(frame, time, onOnset);
            batch.bandEnergy.set(bandOnsets.energy, queued * HUB_BAND_COUNT);
            if (++queued === BATCH_FRAMES) deliver(time);
        });
    }
    const seconds = audio.length / sampleRate;
    while (index * dt <= seconds) renderTick();
}
