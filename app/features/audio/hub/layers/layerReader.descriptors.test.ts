import { describe, expect, it, vi } from 'vitest';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { LayerReader } from './layerReader';
import { DOMINANT_HOLD_SECONDS } from './layerConfig';
import { DOMINANT_LAYERS, NO_DOMINANT_LAYER, type LayerSpectrumSource } from './types';

// Specs of the reader's descriptors (lead, percussive, brightness) with a synthetic analyser: the audio is a function
// of audio time, the hub is a fake whose render time is the audio clock minus a sync offset.

vi.mock('~/features/audio/devTelemetry', () => ({ registerTelemetryProbe: () => () => undefined }));

const SAMPLE_RATE = 48000;
const BIN_COUNT = 1024;
const BIN_HZ = SAMPLE_RATE / 2048;
const HOP = 1024 / SAMPLE_RATE;
const FLOOR = 1e-10;
const TONE_PARTIALS: [number, number][] = [
    [1000, 1e-2],
    [2000, 5e-3],
    [3000, 2e-3],
];

function random(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state * 1664525 + 1013904223) % 4294967296;
        return (state + 1) / 4294967297;
    };
}

interface Audio {
    tone: boolean;
    // True for the first 100 ms of every half second: a broadband hit.
    hit: boolean;
}

type Scenario = (time: number) => Audio;

// The analyser the reader would tap: a hop of the scenario's audio at the clock's time, one per half window.
class ScenarioSource implements LayerSpectrumSource {
    readonly binCount = BIN_COUNT;
    readonly binHz = BIN_HZ;
    readonly clock = { audio: 0 };
    private readonly next = random(11);
    private lastHop = -Infinity;
    constructor(private readonly scenario: Scenario) {}

    poll(out: Float32Array): number | undefined {
        const time = this.clock.audio;
        if (time - this.lastHop < HOP) return undefined;
        this.lastHop = time;
        const audio = this.scenario(time);
        out.fill(FLOOR);
        if (audio.tone) {
            for (const [hz, power] of TONE_PARTIALS) out[Math.round(hz / BIN_HZ)] += power;
        }
        if (audio.hit) {
            for (let k = 0; k < BIN_COUNT; k++) out[k] += -Math.log(this.next()) * 3e-5;
        }
        return time;
    }

    dispose(): void {}
}

const drums: Scenario = (time) => ({ tone: false, hit: time % 0.5 < 0.1 });
// Drums throughout, a harmonic tone from 4 s to 7 s.
const drumsWithTone: Scenario = (time) => ({ tone: time >= 4 && time < 7, hit: time % 0.5 < 0.1 });

// Steps a reader over a scenario at a frame rate and sync offset, recording what `observe` reads each frame.
function play(
    scenario: Scenario,
    seconds: number,
    { fps = 60, offset = 0 }: { fps?: number; offset?: number } = {},
    observe?: (audioTime: number, reader: LayerReader) => void,
): LayerReader {
    const hub = new FakeAudioHub();
    const source = new ScenarioSource(scenario);
    const reader = new LayerReader({ hub, spectrum: source });
    const frames = Math.round(seconds * fps);
    let lastKick = -Infinity;
    for (let i = 1; i <= frames; i++) {
        const audio = i / fps;
        source.clock.audio = audio;
        const render = audio - offset;
        // The hub reveals each hit as an onset when its render time reaches it.
        const hitStart = Math.floor(render / 0.5) * 0.5;
        if (hitStart > lastKick && render >= hitStart) {
            lastKick = hitStart;
            hub.fireOnset('kick', { time: hitStart, strength: 0.9 });
        }
        hub.snapshot.onsets.kick.sinceSeconds = Math.max(0, render - hub.snapshot.onsets.kick.lastTime);
        hub.setBands([0.1, 0.5, 0.2, 0.3, 0.3, 0.2]);
        reader.update(render);
        observe?.(audio, reader);
    }
    return reader;
}

function mean(values: number[]): number {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

describe('LayerReader descriptors', () => {
    it('raises lead while a harmonic tone plays over the drums and lets it fall after (AC3)', () => {
        const lead: [number, number][] = [];
        const percussive: [number, number][] = [];
        play(drumsWithTone, 10, {}, (time, reader) => {
            lead.push([time, reader.layers.lead]);
            percussive.push([time, reader.layers.percussive]);
        });
        const during = (from: number, to: number, series: [number, number][]) =>
            series.filter(([time]) => time >= from && time < to).map(([, value]) => value);
        expect(Math.max(...during(2, 4, lead))).toBeLessThan(0.1);
        expect(mean(during(4.5, 6.5, lead))).toBeGreaterThan(0.4);
        expect(Math.max(...during(9, 10, lead))).toBeLessThan(0.1);
        // The hits are a smaller share of the sound while the tone holds, so percussive moves toward harmonic.
        expect(mean(during(2, 4, percussive))).toBeGreaterThan(0.1);
        expect(mean(during(4.5, 6.5, percussive))).toBeLessThan(mean(during(2, 4, percussive)) * 0.8);
        expect(mean(during(8, 10, percussive))).toBeGreaterThan(mean(during(4.5, 6.5, percussive)));
    });

    it('reads brightness and keeps everything in 0..1', () => {
        let min = Infinity;
        let max = -Infinity;
        let brightness = 0;
        play(drumsWithTone, 8, {}, (_time, reader) => {
            const { lead, percussive } = reader.layers;
            brightness = reader.layers.brightness;
            min = Math.min(min, lead, percussive, brightness);
            max = Math.max(max, lead, percussive, brightness);
        });
        expect(min).toBeGreaterThanOrEqual(0);
        expect(max).toBeLessThanOrEqual(1);
        expect(brightness).toBeGreaterThan(0);
    });

    it('describes the hub render time: a 100 ms sync offset delays the rise by 100 ms (AC12)', () => {
        const firstAbove = (offset: number) => {
            let first = Infinity;
            play(drumsWithTone, 6, { offset }, (time, reader) => {
                if (time > 3.5 && reader.layers.lead > 0.2) first = Math.min(first, time);
            });
            return first;
        };
        const plain = firstAbove(0);
        const delayed = firstAbove(0.1);
        expect(plain).toBeGreaterThan(4);
        expect(delayed - plain).toBeGreaterThan(0.07);
        expect(delayed - plain).toBeLessThan(0.14);
    });

    it('gives the same percussive value at 30, 60 and 144 frames per second (hops, not frames, drive it)', () => {
        const averageAt = (fps: number) => {
            const values: number[] = [];
            play(drums, 6, { fps }, (time, reader) => {
                if (time > 2) values.push(reader.layers.percussive);
            });
            return mean(values);
        };
        const at60 = averageAt(60);
        expect(at60).toBeGreaterThan(0.1);
        expect(Math.abs(averageAt(30) - at60)).toBeLessThan(0.06);
        expect(Math.abs(averageAt(144) - at60)).toBeLessThan(0.06);
    });
});

describe('LayerReader percussive fallback', () => {
    function fallbackRig(energy: number, kick: number, hops: 'none' | 'one') {
        const hub = new FakeAudioHub();
        let polled = false;
        const source: LayerSpectrumSource = {
            binCount: BIN_COUNT,
            binHz: BIN_HZ,
            poll: (out) => {
                if (hops === 'none' || polled) return undefined;
                polled = true;
                out.fill(1e-4);
                return 0.5;
            },
            dispose: () => undefined,
        };
        const reader = new LayerReader({ hub, spectrum: source });
        hub.setBands(new Array<number>(6).fill(energy));
        reader.update(1);
        hub.fireOnset('kick', { time: 1.02, strength: kick });
        hub.snapshot.onsets.kick.sinceSeconds = 0;
        reader.update(1.02);
        return reader;
    }

    it('is 0 on the first step after a restart, whatever the hub shows', () => {
        const hub = new FakeAudioHub();
        hub.setBands(new Array<number>(6).fill(0.5));
        hub.fireOnset('kick', { time: 1, strength: 0.9 });
        const reader = new LayerReader({ hub });
        reader.update(1);
        expect(reader.layers.percussive).toBe(0);
    });

    it('uses the hub onset strength over the band energy without hops', () => {
        expect(fallbackRig(0.4, 0.2, 'none').layers.percussive).toBeCloseTo(0.5, 5);
        expect(fallbackRig(0.4, 0.9, 'none').layers.percussive).toBe(1);
    });

    it('uses it while fewer than three hops are held, and is 0 when the hub is at rest', () => {
        expect(fallbackRig(0.4, 0.2, 'one').layers.percussive).toBeCloseTo(0.5, 5);
        expect(fallbackRig(0.01, 0.9, 'one').layers.percussive).toBe(0);
    });
});

describe('LayerReader hop ring', () => {
    it('reads 0 for the descriptors while no hop is at or before the render time', () => {
        const hub = new FakeAudioHub();
        const source: LayerSpectrumSource = {
            binCount: BIN_COUNT,
            binHz: BIN_HZ,
            poll: (out) => {
                out.fill(1e-3);
                return 100;
            },
            dispose: () => undefined,
        };
        const reader = new LayerReader({ hub, spectrum: source });
        for (let t = 1; t < 2; t += 0.05) reader.update(t);
        expect(reader.layers.lead).toBe(0);
        expect(reader.layers.brightness).toBe(0);
    });

    it('starts a new run when the analyser clock goes backwards', () => {
        const hub = new FakeAudioHub();
        const times = [1, 1.03, 1.06, 0.2, 0.23, 0.26];
        let next = 0;
        const source: LayerSpectrumSource = {
            binCount: BIN_COUNT,
            binHz: BIN_HZ,
            poll: (out) => {
                if (next >= times.length) return undefined;
                out.fill(1e-6);
                return times[next++];
            },
            dispose: () => undefined,
        };
        const reader = new LayerReader({ hub, spectrum: source });
        for (let i = 0; i < 8; i++) reader.update(1.1 + i * 0.02);
        expect(next).toBe(times.length);
        expect(Number.isFinite(reader.layers.brightness)).toBe(true);
        expect(reader.layers.brightness).toBeGreaterThan(0);
    });
});

describe('LayerReader dominant layer (AC9)', () => {
    // Drums alone for 6 s, then a sustained lead tone alone for 6 s, then drums alone again.
    const section = (time: number) => (time < 6 ? 'drums' : time < 12 ? 'lead' : 'drums');
    const scenario: Scenario = (time) => ({
        tone: section(time) === 'lead',
        hit: section(time) === 'drums' && time % 0.5 < 0.1,
    });

    it('reports drums, then lead, then drums, switching once per change and never within the hold time', () => {
        const hub = new FakeAudioHub();
        const source = new ScenarioSource(scenario);
        const reader = new LayerReader({ hub, spectrum: source });
        const fps = 60;
        const answers: { time: number; dominant: number }[] = [];
        let lastKick = -Infinity;
        for (let i = 1; i <= 18 * fps; i++) {
            const time = i / fps;
            source.clock.audio = time;
            const hitStart = Math.floor(time / 0.5) * 0.5;
            if (section(time) === 'drums' && hitStart > lastKick) {
                lastKick = hitStart;
                hub.fireOnset('kick', { time: hitStart, strength: 0.9 });
            }
            hub.snapshot.onsets.kick.sinceSeconds = Math.max(0, time - hub.snapshot.onsets.kick.lastTime);
            hub.setBands(section(time) === 'drums' ? [0.1, 0.5, 0.1, 0.1, 0.1, 0.2] : [0, 0, 0, 0.1, 0.3, 0.1]);
            reader.update(time);
            answers.push({ time, dominant: reader.layers.dominant });
        }

        // The sequence of distinct answers once something stands out, ignoring the -1 before the first.
        const changes: { time: number; dominant: number }[] = [];
        for (const answer of answers) {
            const previous = changes.at(-1)?.dominant ?? NO_DOMINANT_LAYER;
            if (answer.dominant !== previous) changes.push(answer);
        }
        const named = changes.filter((change) => change.dominant !== NO_DOMINANT_LAYER);
        expect(named.map((change) => DOMINANT_LAYERS[change.dominant])).toEqual(['drums', 'lead', 'drums']);
        // The lead section starts at 6 s and the drums come back at 12 s: each switch lands inside its own section.
        expect(named[1].time).toBeGreaterThan(6);
        expect(named[1].time).toBeLessThan(12);
        expect(named[2].time).toBeGreaterThan(12);
        for (let i = 1; i < changes.length; i++) {
            expect(changes[i].time - changes[i - 1].time).toBeGreaterThanOrEqual(DOMINANT_HOLD_SECONDS - 1e-9);
        }
    });
});

describe('LayerReader cost', () => {
    // Advisory: a generous bound, and only the fastest of ten batches counts, so a busy CI runner that stalls some of them
    // is not a failure; the plan's target is 0.3 ms per frame.
    it('costs under 1 ms per update with live-sized hops', () => {
        const hub = new FakeAudioHub();
        const source = new ScenarioSource(drumsWithTone);
        const reader = new LayerReader({ hub, spectrum: source });
        hub.setBands([0.1, 0.5, 0.2, 0.3, 0.3, 0.2]);
        const updates = 200;
        let fastest = Infinity;
        for (let batch = 0, i = 1; batch < 10; batch++) {
            const start = performance.now();
            for (let n = 0; n < updates; n++, i++) {
                source.clock.audio = i / 60;
                reader.update(i / 60);
            }
            fastest = Math.min(fastest, (performance.now() - start) / updates);
        }
        expect(fastest).toBeLessThan(1);
    });
});
