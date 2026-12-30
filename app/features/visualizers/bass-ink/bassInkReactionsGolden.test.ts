// @vitest-environment jsdom
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asTracker, FakeRhythmTracker } from '~/test/fakeEngines';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers, type HubLayerValues } from '~/test/fakeAudioHubLayers';
import { FakeBassSource } from '~/test/fakeBassSource';
import { installFakeResizeObserver } from '~/test/fakeResizeObserver';
import { FakeRenderer } from '~/test/fakeThree';
import { asWebAudio, FakeAnalyserNode, FakeAudioContext } from '~/test/fakeWebAudio';
import type { BassInkControlValues } from './bassInkControls';
import { BrightnessMix } from './brightnessMix';
import { DustField } from './dustField';
import { useBassInkScene } from './useBassInkScene';

// An independent record of what bass ink's scene computes on every frame, taken before its reaction maths moved out of
// the hook. A scripted, synthetic performance drives the real hook, and everything it reports to telemetry or hands to
// its renderers is compared with a committed fixture. So the reaction modules run real here: only the renderer, the
// cloud, the post-processing and the dev tools are stood in, and the test does not import anything that may move.
//
// Regenerate on purpose only, then format the fixture:
//   UPDATE_BASS_INK_GOLDEN=1 npx vitest run app/features/visualizers/bass-ink/bassInkReactionsGolden.test.ts
//   npx prettier --write app/features/visualizers/bass-ink/fixtures

vi.mock('three', async (importOriginal) => {
    const { threeFakes } = await import('~/test/fakeThree');
    return { ...(await importOriginal<typeof import('three')>()), ...threeFakes };
});

vi.mock('~/features/audio/devFileSource', () => ({ getActivePlayback: vi.fn() }));

const telemetry = vi.hoisted(() => ({
    columns: [] as string[],
    read: undefined as ((out: Float32Array) => void) | undefined,
}));
vi.mock('~/features/audio/devTelemetry', () => ({
    registerTelemetryProbe: (_name: string, columns: string[], read: (out: Float32Array) => void) => {
        telemetry.columns = columns;
        telemetry.read = read;
        return () => {};
    },
    tickTelemetry: () => {},
}));

// Keeps only the latest arguments of each call, so thousands of frames do not pile up in spies.
interface RecordedCloud {
    isCore: boolean;
    texture: number[];
    swell: number;
    punch: number;
    response: number;
    breathing: number;
    kicks: { count: number; times: Float32Array; strengths: Float32Array } | undefined;
    spectrum: { image: { data: Uint8Array; width: number; height: number } } | undefined;
    headCoordinate: number;
}
const clouds = vi.hoisted(() => ({ instances: [] as unknown[] }));
vi.mock('./inkCloud', async () => {
    const { Object3D } = await import('three');
    return {
        InkCloud: class {
            object = new Object3D();
            surfaceScale = 1;
            preparedIndex = -1;
            activeIndex = 0;
            blendProgress = 0;
            transitioning = false;
            isCore: boolean;
            texture: number[] = [];
            swell = 0;
            punch = 0;
            response = 1;
            breathing = 0;
            kicks: unknown;
            spectrum: unknown;
            headCoordinate = 0;
            constructor(_points: number, _seed: number, _maxPointSize: number, options?: object) {
                this.isCore = options !== undefined;
                clouds.instances.push(this);
            }
            prepareFormation(index: number) {
                this.preparedIndex = index;
            }
            beginTransition() {}
            update(_cue: unknown, breathing: number, kicks: unknown) {
                this.breathing = breathing;
                this.kicks = kicks;
            }
            setTexture(...args: number[]) {
                this.texture = args;
            }
            setPunch(punch: number) {
                this.punch = punch;
            }
            setSwell(swell: number) {
                this.swell = swell;
            }
            setSpectrum(texture: unknown, headCoordinate: number) {
                this.spectrum = texture;
                this.headCoordinate = headCoordinate;
            }
            setResponse(wave: number) {
                this.response = wave;
            }
            setViewport() {}
            setRadius() {}
            setFormationAlpha() {}
            showFormation() {}
            dispose() {}
            restPosition(_index: number, out: Float32Array) {
                out[0] = 1;
                out[1] = 0;
                out[2] = 0;
            }
        },
    };
});
vi.mock('./bassInkPost', () => ({
    BassInkPost: class {
        active = false;
        apply() {}
        setSize() {}
        render() {}
        dispose() {}
    },
}));
vi.mock('./enhanced/bassInkEnhanced', () => ({ buildBassInkEnhanced: vi.fn() }));

const FIXTURE = join(import.meta.dirname, 'fixtures', 'bassInkReactionsGolden.json');
const UPDATE = process.env.UPDATE_BASS_INK_GOLDEN === '1';
const SECONDS = 36;
// Values are stored every SAMPLE_FRAMES frames (off the beat grid); every frame still goes into the totals.
const SAMPLE_FRAMES = 23;
// Every SPECTRUM_SAMPLES-th stored frame also stores the whole newest row of the spectrum texture.
const SPECTRUM_SAMPLES = 4;
const TOLERANCE = 1e-6;

// The telemetry columns that are reaction values. The others describe the camera, the aurora or the tracker itself.
const PROBE_VALUES = [
    'in',
    'out',
    'fast',
    'slow',
    'ratio',
    'phase',
    'tension',
    'lockWeight',
    'kicks',
    'transitions',
    'formation',
    'gateOpen',
    'gateIn',
    'gateRaw',
    'mid',
    'swell',
    'glow',
    'focused',
    'field',
    'detail',
    'stars',
    'coreSwell',
    'rawSwell',
    'swellBump',
    'secLevel',
    'secTrend',
    'secPhase',
    'coreGate',
    'presenceSmooth',
    'corePulse',
    'orbitSpeed',
];
const RENDER_VALUES = [
    'dustHigh',
    'starHats',
    'starHigh',
    'starMid',
    'starLead',
    'shellMid',
    'shellHigh',
    'shellTurbulence',
    'coreMid',
    'coreHigh',
    'coreTurbulence',
    'shellSetSwell',
    'coreSetSwell',
    'shellPunch',
    'corePunch',
    'shellWave',
    'breathing',
    'kickTime',
    'kickStrength',
    'kickCount',
    'mixKickFired',
    'mixStrength',
    'mixGlow',
    'rowSum',
    'rowMoment',
];
const VALUES = [...PROBE_VALUES, ...RENDER_VALUES];

interface Scenario {
    name: string;
    focused: (t: number) => boolean;
    aurora: boolean;
    // Which analyser the hook is given at `t`; undefined is a lost source.
    source: (t: number) => 'first' | 'second' | undefined;
    reduced: (t: number) => boolean;
}

const always = () => true;
const never = () => false;
const first = () => 'first' as const;
const lostAndBack = (t: number) => (t < 12 ? 'first' : t < 14.5 ? undefined : 'second');
const SCENARIOS: Scenario[] = [
    { name: 'focused', focused: always, aurora: true, source: first, reduced: never },
    { name: 'full', focused: never, aurora: true, source: first, reduced: never },
    { name: 'full without aurora', focused: never, aurora: false, source: first, reduced: never },
    { name: 'switching', focused: (t) => t < 11 || t >= 24.2, aurora: false, source: first, reduced: never },
    { name: 'source loss, focused', focused: always, aurora: true, source: lostAndBack, reduced: never },
    { name: 'source loss, full', focused: never, aurora: false, source: lostAndBack, reduced: never },
    {
        name: 'reduced motion',
        focused: (t) => t < 18 || t >= 28,
        aurora: true,
        source: first,
        reduced: (t) => t < 10 || (t >= 14 && t < 29),
    },
];

// Frame lengths in milliseconds: mostly 60 fps, with stretches at 144 and 30 fps and one stall.
function frameDeltas(): number[] {
    const deltas: number[] = [];
    let time = 0;
    let stalled = false;
    for (let frame = 0; time < SECONDS * 1000; frame++) {
        const part = frame % 211;
        let delta = part >= 140 && part < 170 ? 1000 / 144 : part >= 190 ? 1000 / 30 : 1000 / 60;
        if (!stalled && time >= 13_000) {
            delta = 400;
            stalled = true;
        }
        deltas.push(delta);
        time += delta;
    }
    return deltas;
}

// A small seeded generator (mulberry32), so every run plays the same performance.
function seeded(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let x = Math.imul(state ^ (state >>> 15), 1 | state);
        x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
}

// The performance at `t` seconds, at 120 BPM: a groove, a bass cut with rising highs (16 to 22 s), a louder return that
// reads as a drop, a new song at 26 s, silence from 30 to 34 s, and music again.
function music(t: number, random: () => number) {
    const on = t < 0.5 || (t >= 30 && t < 34) ? 0 : 1;
    const cut = t >= 16 && t < 22;
    const dropped = t >= 22 && t < 30;
    const newSong = t >= 26;
    const beat = t % 0.5;
    const bass = cut ? 0 : on * (dropped ? 1 : 0.62);
    const kick = cut ? 0 : on * Math.exp(-beat / 0.08);
    const snare = on * Math.exp(-((t + 0.5) % 1) / 0.1);
    const hat = on * Math.exp(-((t + 0.25) % 0.5) / 0.06);
    const sweep = cut ? (t - 16) / 6 : 0;
    // The kick layer's own shape climbs for 100 ms before it falls, so a kick's strength has a peak to follow.
    const climbing = cut ? 0 : on * (beat < 0.1 ? 0.5 + 5 * beat : Math.exp(-(beat - 0.1) / 0.08));
    const wave = (rate: number, offset = 0) => on * (0.5 + 0.5 * Math.sin(2 * Math.PI * (t * rate + offset)));
    const presence = on * (cut ? 0.03 : t >= 14.5 && t < 16 ? 0.5 : 0.75 + 0.2 * random());

    const midCenter = 60 + 45 * Math.sin(t * 1.3) + (newSong ? 30 : 0);
    const highCenter = 420 + 220 * Math.sin(t * 0.9);
    const spectrum = (bin: number): number => {
        const noise = 14 * random();
        if (bin < 6) return on * (bass * (105 + 110 * Math.exp(-beat / 0.15) + 3 * bin) + noise);
        if (bin < 170) {
            const hump = Math.exp(-(((bin - midCenter) / 18) ** 2));
            return on * (45 + 120 * hump + 60 * snare * wave(0.2, bin / 90) + noise);
        }
        const hump = Math.exp(-(((bin - highCenter) / 80) ** 2));
        return on * (20 + 90 * hump + 70 * hat + 130 * sweep + noise);
    };

    const layers: HubLayerValues = {
        bassline: bass * (0.5 + 0.4 * wave(0.7)),
        kick: 0.9 * kick,
        snare: 0.8 * snare,
        hats: 0.85 * hat,
        low: bass * wave(0.45, 0.3),
        mid: wave(0.6, 0.1),
        high: Math.min(1, 0.6 * wave(1.1) + sweep),
        lead: wave(0.35, 0.6),
        percussive: on * (cut ? 0.15 : 0.7),
        brightness: wave(0.15),
        dominant: (Math.floor(t / 3) % 4) - 1,
    };

    return {
        spectrum,
        layers,
        bass: {
            kickOnset: kick > 0.85 ? 1 : 0,
            kickStrength: climbing * (0.95 + 0.05 * random()),
            bassEnv: bass * (0.4 + 0.5 * wave(0.55)),
            presence,
            lowEnd: bass * (0.4 + 0.5 * Math.exp(-beat / 0.12)),
            gateInput: on * (cut ? 0.01 : 0.06 + (dropped ? 0.3 : 0.2) * Math.exp(-beat / 0.1)),
        },
        rhythm: {
            bandOnsets: [kick, snare, hat],
            bpm: on ? 120 : 0,
            tempoConfidence: on && t >= 2 ? 0.9 : 0.15,
            beatPhase: (t * 2) % 1,
            barPhase: (t / 2) % 1,
            beatCount: Math.floor(t * 2),
            novelty: cut || (t >= 26 && t < 28) ? 0.7 : 0.1,
            songChangeCount: newSong ? 1 : 0,
            pitch: newSong ? 7 : 2,
        },
    };
}

type Value = number | null;
interface Played {
    frames: number;
    columns: string[];
    // Every frame's value per name.
    series: Value[][];
    // Every kick the scene reported to the brightness mix, as [frame, strength].
    kicks: [number, number][];
    // The newest spectrum row on each frame that stores one.
    rows: number[][];
    // Frames on which the focused look was on.
    focused: boolean[];
}

function play(scenario: Scenario): Played {
    const motionListeners = new Set<(event: { matches: boolean }) => void>();
    let reduced = scenario.reduced(0);
    vi.stubGlobal('matchMedia', () => ({
        matches: reduced,
        addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) =>
            motionListeners.add(listener),
        removeEventListener: (_type: string, listener: (event: { matches: boolean }) => void) =>
            motionListeners.delete(listener),
    }));
    installFakeResizeObserver();
    clouds.instances = [];
    telemetry.read = undefined;
    const dustUpdate = vi.spyOn(DustField.prototype, 'update');
    const mixUpdate = vi.spyOn(BrightnessMix.prototype, 'update');
    const mixGlow = vi.spyOn(BrightnessMix.prototype, 'requestBassGlow');

    const tracker = new FakeRhythmTracker();
    const hub = new FakeAudioHub();
    const layers = new FakeAudioHubLayers(hub);
    const bass = new FakeBassSource();
    // Like the real reader, the layers only change when the scene asks for them.
    let pending: Partial<HubLayerValues> = {};
    layers.update.mockImplementation(() => layers.set(pending));

    const analysers = {
        first: new FakeAnalyserNode(new FakeAudioContext()),
        second: new FakeAnalyserNode(new FakeAudioContext()),
    };
    const bytes = new Uint8Array(analysers.first.frequencyBinCount);
    analysers.first.setByteFrequencyData(bytes);
    analysers.second.setByteFrequencyData(bytes);
    const nodeFor = (t: number) => {
        const which = scenario.source(t);
        return which && asWebAudio<AnalyserNode>(analysers[which]);
    };

    // Written out in full, so a new default in the settings panel does not move the golden.
    const settings: BassInkControlValues = {
        focused: scenario.focused(0),
        intensity: 0.7,
        turbulence: 1,
        density: 0.25,
        cameraDrift: 0.3,
        trails: 0.8,
        glow: 0.4,
        aurora: scenario.aurora,
        auroraStyle: 'conical',
        colorA: '#ff4fa3',
        colorB: '#ffb21e',
        colorC: '#3fc8ff',
        colorSpeed: 0.2,
    };
    const valuesRef = { current: settings };
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 800 });
    Object.defineProperty(container, 'clientHeight', { value: 600 });
    const containerRef = { current: container };
    const rhythm = asTracker(tracker);
    const reader = bass.reader('bass-ink');
    const onViewChanged = () => {};
    let analyser = nodeFor(0);
    const hook = renderHook(
        (source: { analyser: AnalyserNode | undefined }) =>
            useBassInkScene(containerRef, {
                analyser: source.analyser,
                hub,
                layers,
                bassSource: reader,
                rhythm,
                valuesRef,
                cameraLocked: true,
                onViewChanged,
            }),
        { initialProps: { analyser } },
    );
    const renderer = FakeRenderer.last;

    const random = seeded(20260730);
    const deltas = frameDeltas();
    const played: Played = {
        frames: deltas.length,
        columns: [],
        series: VALUES.map(() => []),
        kicks: [],
        rows: [],
        focused: [],
    };
    let probe = new Float32Array(0);
    let probeIndex: number[] = [];
    let time = 0;
    for (let frame = 0; frame < deltas.length; frame++) {
        const t = time / 1000;
        const input = music(t, random);
        for (let bin = 0; bin < bytes.length; bin++) bytes[bin] = Math.min(255, Math.round(input.spectrum(bin)));
        pending = input.layers;
        bass.set(input.bass);
        const { bandOnsets, pitch, ...state } = input.rhythm;
        Object.assign(tracker.state, state, { beatsPerBar: 4 });
        tracker.state.bandOnsets.set(bandOnsets);
        tracker.state.chroma.fill(0.1);
        tracker.state.chroma[pitch] = 0.9;
        hub.snapshot.bands.fill(input.layers.mid ?? 0);
        hub.setGateBass(input.bass.gateInput, input.bass.lowEnd);

        settings.focused = scenario.focused(t);
        const nextAnalyser = nodeFor(t);
        if (nextAnalyser !== analyser) {
            analyser = nextAnalyser;
            hook.rerender({ analyser });
        }
        if (scenario.reduced(t) !== reduced) {
            reduced = scenario.reduced(t);
            motionListeners.forEach((listener) => listener({ matches: reduced }));
        }

        dustUpdate.mockClear();
        mixUpdate.mockClear();
        mixGlow.mockClear();
        renderer.renderFrame(time);
        time += deltas[frame];

        if (frame === 0) {
            played.columns = [...telemetry.columns];
            probe = new Float32Array(played.columns.length);
            probeIndex = PROBE_VALUES.map((name) => played.columns.indexOf(name));
        }
        telemetry.read!(probe);
        const recorded = clouds.instances as RecordedCloud[];
        const shell = recorded.filter((cloud) => !cloud.isCore).at(-1)!;
        const core = recorded.filter((cloud) => cloud.isCore).at(-1)!;
        const [, dustHigh, , stars] = dustUpdate.mock.calls.at(-1)!;
        const [, kickFired, strength] = mixUpdate.mock.calls.at(-1)!;
        const ring = shell.kicks!;
        const newest = ring.count > 0 ? (ring.count - 1) % ring.times.length : undefined;
        const { data, width, height } = shell.spectrum!.image;
        const offset = Math.round(shell.headCoordinate * height - 0.5) * width;
        let rowSum = 0;
        let rowMoment = 0;
        for (let column = 0; column < width; column++) {
            rowSum += data[offset + column] / 255;
            rowMoment += ((data[offset + column] / 255) * column) / width;
        }
        const values: Value[] = [
            ...probeIndex.map((index) => probe[index]),
            dustHigh,
            stars ? stars[0] : null,
            stars ? stars[1] : null,
            stars ? stars[2] : null,
            stars ? stars[3] : null,
            ...shell.texture,
            ...core.texture,
            shell.swell,
            core.swell,
            shell.punch,
            core.punch,
            shell.response,
            shell.breathing,
            newest === undefined ? null : ring.times[newest],
            newest === undefined ? null : ring.strengths[newest],
            ring.count,
            kickFired ? 1 : 0,
            strength,
            mixGlow.mock.calls.at(-1)![0],
            rowSum,
            rowMoment,
        ];
        values.forEach((value, i) => played.series[i].push(value));
        if (kickFired) played.kicks.push([frame, strength]);
        if (frame % (SAMPLE_FRAMES * SPECTRUM_SAMPLES) === 0) {
            played.rows.push(Array.from(data.subarray(offset, offset + width)));
        }
        played.focused.push(settings.focused);
    }
    hook.unmount();
    return played;
}

// One scenario as stored. Rows are strings so the fixture stays small once formatted.
interface Stored {
    frames: number;
    // The values on every SAMPLE_FRAMES-th frame, space separated in the order of `values`; "-" is no value.
    samples: string[];
    // One number for each block of SAMPLE_FRAMES frames, mixing every value of every frame in it, so a difference
    // between two samples is caught and placed.
    blocks: string;
    // Per value over every frame: the sum, the sum weighted by how late the frame is (which moves when a signal only
    // shifts in time) and the maximum.
    sums: string;
    moments: string;
    maxima: string;
    kicks: string[];
    rows: string[];
}

const round = (value: Value) => (value === null || !Number.isFinite(value) ? '-' : String(+value.toFixed(7)));
const line = (values: Value[]) => values.map(round).join(' ');
const parse = (text: string): Value[] => text.split(' ').map((part) => (part === '-' ? null : Number(part)));

function summarize(played: Played): Stored {
    const { frames, series } = played;
    const samples: string[] = [];
    const blocks: number[] = [];
    for (let frame = 0; frame < frames; frame++) {
        if (frame % SAMPLE_FRAMES === 0) {
            samples.push(line(series.map((values) => values[frame])));
            blocks.push(0);
        }
        let mixed = 0;
        for (let i = 0; i < series.length; i++) {
            // A missing value counts as -1, so it differs from 0. The weights tell values and frames apart.
            mixed += (series[i][frame] ?? -1) * (1 + (i % 7) / 7) * (1 + (frame % SAMPLE_FRAMES) / SAMPLE_FRAMES);
        }
        blocks[blocks.length - 1] += mixed;
    }
    const total = (values: Value[], weight: (frame: number) => number) =>
        values.reduce<number>((sum, value, frame) => sum + (value ?? -1) * weight(frame), 0);
    return {
        frames,
        samples,
        blocks: line(blocks),
        sums: line(series.map((values) => total(values, () => 1))),
        moments: line(series.map((values) => total(values, (frame) => frame / frames))),
        maxima: line(series.map((values) => Math.max(...values.map((value) => value ?? -1)))),
        kicks: played.kicks.map(([frame, strength]) => `${frame} ${round(strength)}`),
        rows: played.rows.map((row) => row.join(' ')),
    };
}

// Compares two stored lines, naming the first value that moved. A plain loop: an `expect` per value would be slow.
function compare(actual: string, expected: string, tolerance: number, where: (index: number) => string): void {
    const a = parse(actual);
    const e = parse(expected);
    expect(a.length, `${where(0)}: number of values`).toBe(e.length);
    for (let i = 0; i < a.length; i++) {
        const got = a[i];
        const want = e[i];
        const same = got === null || want === null ? got === want : Math.abs(got - want) <= tolerance;
        if (!same) expect.fail(`${where(i)}: got ${got}, expected ${want}`);
    }
}

interface Golden {
    columns: string[];
    values: string[];
    scenarios: Record<string, Stored>;
}

const recorded: Golden = { columns: [], values: VALUES, scenarios: {} };

describe('the reactions of bass ink over a scripted performance', () => {
    let golden: Golden | undefined;
    beforeEach(() => {
        // A missing fixture must fail rather than be written, or a lost golden would pass silently.
        if (!UPDATE) golden = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Golden;
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each(SCENARIOS)('gives the frozen frames: $name', (scenario) => {
        const played = play(scenario);
        expectLively(scenario, played);
        const actual = summarize(played);
        if (UPDATE) {
            recorded.columns = played.columns;
            recorded.scenarios[scenario.name] = actual;
            // Only a run of every scenario writes, so a filtered run cannot leave a partial golden.
            if (Object.keys(recorded.scenarios).length === SCENARIOS.length)
                writeFileSync(FIXTURE, `${JSON.stringify(recorded, null, 4)}\n`);
            return;
        }
        const name = scenario.name;
        expect(played.columns, `${name}: telemetry columns`).toEqual(golden!.columns);
        expect(VALUES, `${name}: captured values`).toEqual(golden!.values);
        const expected = golden!.scenarios[name];
        expect(actual.frames, `${name}: frames`).toBe(expected.frames);
        expect(actual.samples.length, `${name}: samples`).toBe(expected.samples.length);
        actual.samples.forEach((sample, row) =>
            compare(
                sample,
                expected.samples[row],
                TOLERANCE,
                (i) => `${name}, frame ${row * SAMPLE_FRAMES}, ${VALUES[i]}`,
            ),
        );
        compare(actual.blocks, expected.blocks, TOLERANCE * SAMPLE_FRAMES, (i) => {
            const from = i * SAMPLE_FRAMES;
            return `${name}, a value in frames ${from} to ${from + SAMPLE_FRAMES - 1}`;
        });
        for (const kind of ['sums', 'moments', 'maxima'] as const) {
            const tolerance = kind === 'maxima' ? TOLERANCE : TOLERANCE * actual.frames;
            compare(actual[kind], expected[kind], tolerance, (i) => `${name}, all frames, ${kind} of ${VALUES[i]}`);
        }
        expect(actual.kicks.length, `${name}: kicks`).toBe(expected.kicks.length);
        actual.kicks.forEach((kick, i) =>
            compare(kick, expected.kicks[i], TOLERANCE, () => `${name}, kick ${i} [frame strength]`),
        );
        expect(actual.rows.length, `${name}: spectrum rows`).toBe(expected.rows.length);
        actual.rows.forEach((row, r) =>
            compare(row, expected.rows[r], 0, (column) => {
                const frame = r * SAMPLE_FRAMES * SPECTRUM_SAMPLES;
                return `${name}, frame ${frame}, spectrum column ${column}`;
            }),
        );
    });
});

// A golden of a performance in which nothing happens would pass any refactor, so each scenario must do real work.
function expectLively(scenario: Scenario, played: Played): void {
    const { name } = scenario;
    const of = (value: string, keep: (frame: number) => boolean = () => true) =>
        played.series[VALUES.indexOf(value)].filter((_, frame) => keep(frame)).map((v) => v ?? -1);
    const distinct = (values: number[]) => new Set(values).size;
    expect(distinct(of('swell')), `${name}: swell varies`).toBeGreaterThan(50);
    expect(played.kicks.length, `${name}: kicks`).toBeGreaterThan(0);
    expect(Math.max(...of('corePulse')), `${name}: core pulse`).toBeGreaterThan(0);
    if (played.focused.some((focused) => !focused)) {
        const full = (frame: number) => !played.focused[frame];
        expect(distinct(of('field', full)), `${name}: field varies`).toBeGreaterThan(50);
        expect(Math.max(...of('gateOpen', full)), `${name}: bass gate opens`).toBe(1);
        const kicksFull = played.kicks.filter(([frame]) => full(frame));
        expect(kicksFull.length, `${name}: kicks from the gate`).toBeGreaterThan(0);
    }
    if (played.focused.some(Boolean)) {
        expect(distinct(of('stars')), `${name}: stars vary`).toBeGreaterThan(50);
    }
    // These two need the whole arc (cut, drop, silence), which every scenario plays.
    expect(Math.max(...of('transitions')), `${name}: transitions`).toBeGreaterThan(0);
    expect(distinct(of('secPhase')), `${name}: section phase changes`).toBeGreaterThan(1);
}
