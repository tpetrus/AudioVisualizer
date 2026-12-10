import { BandOnsets } from '../../../app/features/rhythm/bandOnsets';
import {
    BASS_SLOT_ENV,
    BASS_SLOT_KICK_ONSET,
    BASS_SLOT_KICK_STRENGTH,
    BassTracker,
    type BassTrackerOptions,
} from '../../../app/features/rhythm/bass/bassTracker';
import { OnsetExtractor } from '../../../app/features/rhythm/onsetExtractor';
import { HUB_BAND_COUNT } from '../../../app/features/rhythm/rhythmConfig';

// The BassTracker offline (slice S8a of docs/plans/bass-isolation-r3): the band energies the extractor frames carry are
// recorded once per track (`BandTrace`), then the tracker runs over the audio and those frames as often as a sweep wants,
// with different options, without the extractor. The worklet would call `tracker.push` with every block before the
// extractor sees it and `tracker.step` from the frame sink; here each frame's step follows the push of the block that
// contains its last sample, which is the same order.

const BLOCK = 128;

// What the extractor frames of a track carried that the tracker reads.
export interface BandTrace {
    sampleRate: number;
    frameRate: number;
    // Per frame: the index one past its last sample, its centre time and its band energies (HUB_BAND_COUNT per frame).
    endSamples: number[];
    times: number[];
    energy: number[];
}

export function createBandTrace(sampleRate: number, frameRate: number): BandTrace {
    return { sampleRate, frameRate, endSamples: [], times: [], energy: [] };
}

export function recordFrame(trace: BandTrace, endSample: number, time: number, energy: ArrayLike<number>): void {
    trace.endSamples.push(endSample);
    trace.times.push(time);
    for (let b = 0; b < HUB_BAND_COUNT; b++) trace.energy.push(energy[b]);
}

// The band trace of a track on its own (the extractor and the band detector, as the worklet runs them).
export function traceBands(audio: Float32Array, sampleRate: number): BandTrace {
    const extractor = new OnsetExtractor(sampleRate);
    const bandOnsets = new BandOnsets(sampleRate, extractor.frameRate);
    const trace = createBandTrace(sampleRate, extractor.frameRate);
    const FFT_HALF = 512;
    for (let offset = 0; offset < audio.length; offset += BLOCK) {
        extractor.push(audio.subarray(offset, Math.min(audio.length, offset + BLOCK)), (frame) => {
            const time = (frame.endSample - FFT_HALF) / sampleRate;
            bandOnsets.push(frame, time, () => {});
            recordFrame(trace, frame.endSample, time, bandOnsets.energy);
        });
    }
    return trace;
}

export interface TrackerRun {
    // Frames per second of the per-frame arrays.
    hz: number;
    // The time (audio seconds, the end of the frame's audio) of every frame that reported a kick, with its strength.
    kickReports: number[];
    kickStrengths: number[];
    // Per frame: the envelope, the kick strength and the presence.
    env: Float32Array;
    kickStrength: Float32Array;
    presence: Float32Array;
}

export function runTracker(audio: Float32Array, trace: BandTrace, options: BassTrackerOptions = {}): TrackerRun {
    const frames = trace.endSamples.length;
    const tracker = new BassTracker(trace.sampleRate, trace.frameRate, options, BLOCK);
    const run: TrackerRun = {
        hz: trace.frameRate,
        kickReports: [],
        kickStrengths: [],
        env: new Float32Array(frames),
        kickStrength: new Float32Array(frames),
        presence: new Float32Array(frames),
    };
    let frameIndex = 0;
    for (let offset = 0; offset < audio.length && frameIndex < frames; offset += BLOCK) {
        const end = Math.min(audio.length, offset + BLOCK);
        tracker.push(audio, offset, end - offset);
        while (frameIndex < frames && trace.endSamples[frameIndex] <= end) {
            const i = frameIndex++;
            const frame = tracker.step(trace.energy, i * HUB_BAND_COUNT, HUB_BAND_COUNT, trace.times[i]);
            const report = trace.endSamples[i] / trace.sampleRate;
            if (frame[BASS_SLOT_KICK_ONSET] === 1) {
                run.kickReports.push(report);
                run.kickStrengths.push(frame[BASS_SLOT_KICK_STRENGTH]);
            }
            run.env[i] = frame[BASS_SLOT_ENV];
            run.kickStrength[i] = frame[BASS_SLOT_KICK_STRENGTH];
            run.presence[i] = tracker.presence;
        }
    }
    return run;
}
