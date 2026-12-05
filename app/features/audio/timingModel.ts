// Where the audio comes from, as far as delay is concerned. 'file' is the dev file source, the only one that plays
// through the context's destination.
export type CaptureKind = 'screen' | 'device' | 'file';

// Deliberate display delay (look-ahead experiment, D11). 0 unless the experiment is adopted; never a user setting.
export const DISPLAY_DELAY_MS = 0;

// Range and step of the user sync offset. Positive makes beat-driven visuals later, negative earlier.
export const SYNC_OFFSET_MIN_MS = -200;
export const SYNC_OFFSET_MAX_MS = 200;
export const SYNC_OFFSET_STEP_MS = 5;
export const DEFAULT_SYNC_OFFSET_MS = 0;

// Estimated delay from the listener hearing a sound to its samples reaching the AudioContext, per source kind. 0 means
// not measured or not stable; the findings document says where each figure comes from. Nothing is subtracted for it
// automatically: the user sync offset is the correction. `screen` is the mean of two tab loopback runs (4.67 ms each,
// rounded to 5 ms, contract C4); `device` stays 0 because its two runs, through Voicemeeter, were 47.6 ms apart
// (docs/agents/capture-delay.md, AC9 results).
export const CAPTURE_DELAY_MS: Readonly<Record<CaptureKind, number>> = Object.freeze({
    screen: 5,
    device: 0,
    file: 0,
});

export interface TimingSettings {
    displayDelayMs: number;
    userSyncOffsetMs: number;
}

// The audio-clock time a render loop should read time-stamped values at.
// renderTime = audioNow - (displayDelayMs + userSyncOffsetMs) / 1000
export function renderTime(audioNow: number, settings: TimingSettings): number {
    return audioNow - (settings.displayDelayMs + settings.userSyncOffsetMs) / 1000;
}

// A stored or typed value as a valid offset: non-numbers and non-finite values give DEFAULT_SYNC_OFFSET_MS, others are
// clamped to the range and rounded to the step.
export function clampSyncOffsetMs(value: unknown): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return DEFAULT_SYNC_OFFSET_MS;
    }
    const clamped = Math.min(SYNC_OFFSET_MAX_MS, Math.max(SYNC_OFFSET_MIN_MS, value));
    // Adding 0 turns a rounded -0 into 0, so the value never prints or compares as negative zero.
    return Math.round(clamped / SYNC_OFFSET_STEP_MS) * SYNC_OFFSET_STEP_MS + 0;
}

export interface FeatureDelayInput {
    sampleRate: number;
    fftSize: number;
    hopSeconds: number;
    batchFrames: number;
    captureKind: CaptureKind;
}

// Upper bound on how long after a sound a feature frame describing it reaches the main thread:
// half the analysis window + one hop + one batch (batchFrames * hopSeconds) + CAPTURE_DELAY_MS[captureKind] / 1000.
export function featureDelaySeconds(input: FeatureDelayInput): number {
    const halfWindow = input.fftSize / input.sampleRate / 2;
    const batch = input.batchFrames * input.hopSeconds;
    return halfWindow + input.hopSeconds + batch + CAPTURE_DELAY_MS[input.captureKind] / 1000;
}

// The audio-clock time every field of a BassFrame is read at. The one place BassSource shifts anything: the hub's
// bands and onsets, the layers and the gate-input ring all take this time, so they cannot drift apart on the display
// delay or the user's sync offset.
export function bassReadTime(audioNow: number, settings: TimingSettings): number {
    return renderTime(audioNow, settings);
}

// A preallocated ring of (time, value) pairs for a value the hub reads unshifted, read back at a shifted time the way
// the hub reads its frames: the newest pair at or before the time, the oldest when the time precedes all of them. Times
// must not go backwards; one that does (a seek, a restarted source) clears the ring, since the old pairs belong to a
// clock that no longer applies.
export class TimeRing {
    private readonly times: Float64Array;
    private readonly values: Float64Array;
    private start = 0;
    private count = 0;

    public constructor(capacity: number) {
        this.times = new Float64Array(capacity);
        this.values = new Float64Array(capacity);
    }

    public get size(): number {
        return this.count;
    }

    public clear(): void {
        this.start = 0;
        this.count = 0;
    }

    // Records `value` at `time`. The same time again replaces the newest value, so a second read at one clock time
    // does not use up a slot.
    public push(time: number, value: number): void {
        const capacity = this.times.length;
        if (this.count > 0) {
            const newest = (this.start + this.count - 1) % capacity;
            if (time === this.times[newest]) {
                this.values[newest] = value;
                return;
            }
            if (time < this.times[newest]) {
                this.clear();
            }
        }
        let slot: number;
        if (this.count === capacity) {
            slot = this.start;
            this.start = (this.start + 1) % capacity;
        } else {
            slot = (this.start + this.count) % capacity;
            this.count++;
        }
        this.times[slot] = time;
        this.values[slot] = value;
    }

    // 0 when empty.
    public readAt(time: number): number {
        if (this.count === 0) {
            return 0;
        }
        const capacity = this.times.length;
        let age = this.count - 1;
        while (age > 0 && this.times[(this.start + age) % capacity] > time) {
            age--;
        }
        return this.values[(this.start + age) % capacity];
    }
}
