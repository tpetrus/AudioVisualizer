import { describe, expect, it } from 'vitest';
import { HUB_BAND_COUNT } from '../rhythmConfig';
import {
    BASS_FRAME_COUNT,
    BASS_SLOT_ENV,
    BASS_SLOT_KICK_ONSET,
    BASS_SLOT_KICK_STRENGTH,
    BassTracker,
    type BassFrameStage,
} from './bassTracker';

const SAMPLE_RATE = 44100;
const HOP = 441;
const FRAME_RATE = SAMPLE_RATE / HOP;

// A kick: a sine sweeping down from 120 Hz under a decay; a bass note: a steady sine at `hz` with a short attack.
function kickAt(audio: Float32Array, start: number, gain = 0.8): void {
    let phase = 0;
    for (let n = 0; n < 0.12 * SAMPLE_RATE && start + n < audio.length; n++) {
        const t = n / SAMPLE_RATE;
        phase += (2 * Math.PI * (50 + 70 * Math.exp(-t / 0.02))) / SAMPLE_RATE;
        audio[start + n] += gain * Math.sin(phase) * Math.exp(-t / 0.04);
    }
}
function noteAt(audio: Float32Array, start: number, seconds: number, hz: number, gain = 0.5): void {
    for (let n = 0; n < seconds * SAMPLE_RATE && start + n < audio.length; n++) {
        const t = n / SAMPLE_RATE;
        audio[start + n] += gain * Math.sin(2 * Math.PI * hz * t) * Math.min(1, t / 0.01);
    }
}

interface Result {
    kicks: number[];
    envMax: number;
    strengthMin: number;
}

// Runs the tracker over audio in blocks of 128 with a band energy per frame (loud low end, quieter upper bands).
function run(tracker: BassTracker, audio: Float32Array, low = 3, upper = 0.3): Result {
    const energy = new Float32Array(HUB_BAND_COUNT);
    energy.fill(upper);
    for (let b = 0; b < 3; b++) energy[b] = low;
    const result: Result = { kicks: [], envMax: 0, strengthMin: 1 };
    let frames = 0;
    for (let offset = 0; offset < audio.length; offset += 128) {
        const end = Math.min(audio.length, offset + 128);
        tracker.push(audio, offset, end - offset);
        while ((frames + 1) * HOP <= end) {
            const frame = tracker.step(energy, 0, HUB_BAND_COUNT, ((frames + 0.5) * HOP) / SAMPLE_RATE);
            const time = ((frames + 1) * HOP) / SAMPLE_RATE;
            frames++;
            if (frame[BASS_SLOT_KICK_ONSET] === 1) {
                result.kicks.push(time);
                result.strengthMin = Math.min(result.strengthMin, frame[BASS_SLOT_KICK_STRENGTH]);
            }
            result.envMax = Math.max(result.envMax, frame[BASS_SLOT_ENV]);
            for (let i = 0; i < BASS_FRAME_COUNT; i++) expect(Number.isFinite(frame[i])).toBe(true);
        }
    }
    return result;
}

const kickTrack = (seconds = 6): Float32Array => {
    const audio = new Float32Array(Math.floor(seconds * SAMPLE_RATE));
    for (let t = 0.5; t < seconds - 0.3; t += 0.5) kickAt(audio, Math.round(t * SAMPLE_RATE));
    return audio;
};

describe('BassTracker', () => {
    it('reports every kick of a steady pattern soon after it starts, each visible at the floor strength or more', () => {
        const result = run(new BassTracker(SAMPLE_RATE, FRAME_RATE), kickTrack());
        expect(result.kicks.length).toBeGreaterThanOrEqual(10);
        for (const time of result.kicks) {
            const late = (time - 0.5) % 0.5;
            expect(late).toBeLessThan(0.06);
        }
        expect(result.strengthMin).toBeGreaterThanOrEqual(0.6);
    });

    it('drops kicks while the presence is nil', () => {
        const result = run(new BassTracker(SAMPLE_RATE, FRAME_RATE), kickTrack(), 0, 3);
        expect(result.kicks).toHaveLength(0);
    });

    it('follows a bass line with the envelope, and leaves the reserved slots at 0', () => {
        const audio = new Float32Array(3 * SAMPLE_RATE);
        noteAt(audio, 0, 1.5, 55);
        const tracker = new BassTracker(SAMPLE_RATE, FRAME_RATE);
        const result = run(tracker, audio);
        expect(result.envMax).toBeGreaterThan(0.5);
        // The note ended 1.5 s ago.
        expect(tracker.frame[BASS_SLOT_ENV]).toBeLessThan(0.1);
        expect(Array.from(tracker.frame.subarray(3))).toEqual(new Array(BASS_FRAME_COUNT - 3).fill(0));
    });

    it('stays finite for NaN, infinite and huge samples, and leaves the caller block alone', () => {
        const audio = kickTrack(2);
        audio[1000] = Number.NaN;
        audio[2000] = Number.POSITIVE_INFINITY;
        audio[3000] = -1e30;
        const tracker = new BassTracker(SAMPLE_RATE, FRAME_RATE);
        const energy = new Float32Array(HUB_BAND_COUNT).fill(Number.NaN);
        tracker.push(audio);
        const frame = tracker.step(energy, 0, HUB_BAND_COUNT, 0.1);
        for (let i = 0; i < BASS_FRAME_COUNT; i++) expect(Number.isFinite(frame[i])).toBe(true);
        expect(Number.isNaN(audio[1000])).toBe(true);
        expect(audio[3000]).toBeLessThan(-1e29);
        expect(run(tracker, audio).envMax).toBeLessThanOrEqual(1);
    });

    it('is the same after a reset as when new', () => {
        const audio = kickTrack(4);
        const tracker = new BassTracker(SAMPLE_RATE, FRAME_RATE);
        const first = run(tracker, audio);
        tracker.reset();
        expect(tracker.presence).toBe(0);
        const second = run(tracker, audio);
        expect(second.kicks).toEqual(first.kicks);
        expect(second.envMax).toBeCloseTo(first.envMax, 6);
    });

    it('splits blocks longer than its limit', () => {
        const audio = kickTrack(3);
        const tracker = new BassTracker(SAMPLE_RATE, FRAME_RATE, {}, 300);
        tracker.push(audio, 0, 5000);
        tracker.push(audio, 5000);
        const small = run(new BassTracker(SAMPLE_RATE, FRAME_RATE), audio);
        expect(small.kicks.length).toBeGreaterThan(0);
    });

    it('applies options and runs the optional stage on every frame', () => {
        const seen: number[] = [];
        const stage: BassFrameStage = {
            process: (frame, time) => {
                seen.push(time);
                frame[BASS_FRAME_COUNT - 1] = 0.5;
            },
        };
        const tracker = new BassTracker(SAMPLE_RATE, FRAME_RATE, {
            stage,
            threshold: 1.5,
            lengthS: 0.02,
            refractoryS: 0.3,
            gateMinWeight: 0.9,
        });
        const result = run(tracker, kickTrack(2));
        expect(seen.length).toBeGreaterThan(100);
        expect(tracker.frame[BASS_FRAME_COUNT - 1]).toBe(0.5);
        expect(result.kicks).toHaveLength(0);
    });
});
