import { BAND_COUNT } from '../../app/features/rhythm/rhythmConfig';
import type { PhaseSpan } from './labels';
import type { ReplayTick } from './pipeline';

// The per-tick raw inputs of the section-energy tracker for one track, as bass ink would feed them, with no audio in it.
// `recordFeatures` fills one from a replay; a committed fixture is the same thing quantized (see `encodeFixture`), so the
// CI test and the dev script score the same numbers. The band onsets are kept raw (not as an onset rate), so retuning the
// onset rate's threshold, decay or band mask needs no re-extraction from audio.
export interface TrackFeatures {
    track: string;
    // Ticks per second; tick k is at k / hz seconds.
    hz: number;
    count: number;
    bass: Float32Array;
    mid: Float32Array;
    high: Float32Array;
    presence: Float32Array;
    // `bandOnsets` (kick, mid, high), 0..1 per band, per tick.
    onsets: Float32Array[];
    songChangeCount: Int32Array;
    drop: Uint8Array;
}

export function createTrackFeatures(track: string, hz: number, count: number): TrackFeatures {
    return {
        track,
        hz,
        count,
        bass: new Float32Array(count),
        mid: new Float32Array(count),
        high: new Float32Array(count),
        presence: new Float32Array(count),
        onsets: Array.from({ length: BAND_COUNT }, () => new Float32Array(count)),
        songChangeCount: new Int32Array(count),
        drop: new Uint8Array(count),
    };
}

// A recorder for `replayTicks`: call `record(tick)` per tick, then `finish()` for the features. The tick count is not
// known up front, so the arrays are grown by doubling and trimmed at the end.
export class FeatureRecorder {
    private features: TrackFeatures;
    private count = 0;

    constructor(
        private readonly track: string,
        private readonly hz: number,
        expectedTicks = 1024,
    ) {
        this.features = createTrackFeatures(track, hz, Math.max(1, expectedTicks));
    }

    record(tick: ReplayTick): void {
        if (this.count === this.features.count) this.grow();
        const f = this.features;
        const k = this.count++;
        f.bass[k] = tick.bassLevel;
        f.mid[k] = tick.mid;
        f.high[k] = tick.high;
        f.presence[k] = tick.presence;
        for (let b = 0; b < BAND_COUNT; b++) f.onsets[b][k] = tick.rhythm.bandOnsets[b];
        f.songChangeCount[k] = tick.rhythm.songChangeCount;
        f.drop[k] = tick.drop ? 1 : 0;
    }

    finish(): TrackFeatures {
        const f = this.features;
        const n = this.count;
        return {
            track: f.track,
            hz: f.hz,
            count: n,
            bass: f.bass.slice(0, n),
            mid: f.mid.slice(0, n),
            high: f.high.slice(0, n),
            presence: f.presence.slice(0, n),
            onsets: f.onsets.map((band) => band.slice(0, n)),
            songChangeCount: f.songChangeCount.slice(0, n),
            drop: f.drop.slice(0, n),
        };
    }

    private grow(): void {
        const old = this.features;
        const next = createTrackFeatures(this.track, this.hz, old.count * 2);
        next.bass.set(old.bass);
        next.mid.set(old.mid);
        next.high.set(old.high);
        next.presence.set(old.presence);
        old.onsets.forEach((band, b) => next.onsets[b].set(band));
        next.songChangeCount.set(old.songChangeCount);
        next.drop.set(old.drop);
        this.features = next;
    }
}

// The committed form. Levels are per-mille integers in space-separated strings (so Prettier leaves the lines alone and a
// file stays near 150 KB for a 100 s track); the song-change counter and the drop cue are stored as the ticks where they
// change, since they are nearly constant.
export interface FeatureFixture {
    version: 1;
    track: string;
    hz: number;
    count: number;
    // What the encoding is: one line a reader of the JSON can follow.
    note: string;
    bass: string;
    mid: string;
    high: string;
    presence: string;
    onsets: string[];
    // [tick, count] pairs: songChangeCount takes `count` from `tick` on.
    songChanges: [number, number][];
    // [first tick, last tick] pairs where the set director's drop cue is on.
    drops: [number, number][];
    // The D10-mapped label spans and the labelled drop starts the fixture is scored against.
    labels: PhaseSpan[];
    dropStarts: number[];
}

const NOTE =
    'Per-tick raw section-energy inputs from npm run phase:check -- --write-fixtures (derived, no audio). Levels are ' +
    'per-mille integers; onsets are the raw bandOnsets (kick, mid, high).';

function encodeSeries(values: Float32Array): string {
    const parts = new Array<string>(values.length);
    for (let i = 0; i < values.length; i++) parts[i] = String(Math.round(values[i] * 1000));
    return parts.join(' ');
}

function decodeSeries(text: string, count: number): Float32Array {
    const out = new Float32Array(count);
    if (text.length === 0) return out;
    const parts = text.split(' ');
    for (let i = 0; i < count && i < parts.length; i++) out[i] = Number(parts[i]) / 1000;
    return out;
}

export function encodeFixture(features: TrackFeatures, labels: PhaseSpan[], dropStarts: number[]): FeatureFixture {
    const songChanges: [number, number][] = [];
    for (let k = 0; k < features.count; k++) {
        const value = features.songChangeCount[k];
        const last = songChanges[songChanges.length - 1];
        if ((last ? last[1] : 0) !== value) songChanges.push([k, value]);
    }
    const drops: [number, number][] = [];
    let start = -1;
    for (let k = 0; k <= features.count; k++) {
        const on = k < features.count && features.drop[k] === 1;
        if (on && start < 0) start = k;
        else if (!on && start >= 0) {
            drops.push([start, k - 1]);
            start = -1;
        }
    }
    return {
        version: 1,
        track: features.track,
        hz: features.hz,
        count: features.count,
        note: NOTE,
        bass: encodeSeries(features.bass),
        mid: encodeSeries(features.mid),
        high: encodeSeries(features.high),
        presence: encodeSeries(features.presence),
        onsets: features.onsets.map(encodeSeries),
        songChanges,
        drops,
        labels,
        dropStarts,
    };
}

export function decodeFixture(fixture: FeatureFixture): TrackFeatures {
    const count = fixture.count;
    const features = createTrackFeatures(fixture.track, fixture.hz, count);
    features.bass = decodeSeries(fixture.bass, count);
    features.mid = decodeSeries(fixture.mid, count);
    features.high = decodeSeries(fixture.high, count);
    features.presence = decodeSeries(fixture.presence, count);
    features.onsets = fixture.onsets.map((text) => decodeSeries(text, count));
    let at = 0;
    let value = 0;
    for (let k = 0; k < count; k++) {
        while (at < fixture.songChanges.length && fixture.songChanges[at][0] <= k) value = fixture.songChanges[at++][1];
        features.songChangeCount[k] = value;
    }
    for (const [first, last] of fixture.drops) features.drop.fill(1, first, Math.min(count, last + 1));
    return features;
}

// What the features round to in a fixture, so a live run can be compared with the committed one on the same numbers.
export function quantize(features: TrackFeatures): TrackFeatures {
    return decodeFixture(encodeFixture(features, [], []));
}
