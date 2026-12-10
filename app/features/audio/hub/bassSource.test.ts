import { describe, expect, it, vi } from 'vitest';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { renderTime, type TimingSettings } from '~/features/audio/timingModel';
import { HUB_BANDS } from '~/features/rhythm/rhythmConfig';
import {
    BassSource,
    parseBassSelection,
    readDevBassSelection,
    requestedKind,
    type BassSourceSelection,
    type BassTracker,
} from './bassSource';
import { telemetryProbeCount } from '~/features/audio/devTelemetry';
import { createBassFrame } from './bassTypes';

const SUB = HUB_BANDS.indexOf('sub');
const KICK = HUB_BANDS.indexOf('kick');
const SOURCE = {} as AnalyserNode;

class FakeTracker implements BassTracker {
    now: number | undefined = 10;
    source: AnalyserNode | undefined = SOURCE;
    timing: TimingSettings = { displayDelayMs: 0, userSyncOffsetMs: 0 };
    audioNow = () => this.now;
    getSource = () => this.source;
    fillTiming = (out: TimingSettings) => {
        out.displayDelayMs = this.timing.displayDelayMs;
        out.userSyncOffsetMs = this.timing.userSyncOffsetMs;
    };
}

// A hub whose values are a pure function of the render time it is updated at, so a field read at the wrong time shows.
// The legacy backing unless a spec asks for another: most specs here pin the legacy signals' behavior.
function setup(selection: BassSourceSelection = 'legacy') {
    const hub = new FakeAudioHub();
    const layers = new FakeAudioHubLayers(hub);
    const tracker = new FakeTracker();
    const updates: number[] = [];
    layers.update.mockImplementation((now?: number) => {
        updates.push(now as number);
        const t = now as number;
        layers.set({ kick: t * 0.01, bassline: t * 0.02, low: 0.5 });
        // The presence is the hub's own (S5), not the layers' low band.
        hub.setBassPresence(t * 0.03);
        const bands = new Array<number>(HUB_BANDS.length).fill(0);
        bands[SUB] = t * 0.004;
        bands[KICK] = t * 0.005;
        hub.setBands(bands);
        // The pulse is the audio of the moment of the update: the audio time, not the render time.
        hub.setGateBass((tracker.now as number) * 0.1);
    });
    const source = new BassSource(hub, layers, selection);
    const release = source.acquire(tracker);
    return { hub, layers, tracker, updates, source, release };
}

describe('BassSource (AC17: every field at the render time)', () => {
    it('reads each field at renderTime(audioNow, timing) with a display delay and a sync offset', () => {
        const { tracker, source, updates } = setup();
        const timing = { displayDelayMs: 40, userSyncOffsetMs: 100 };
        tracker.timing = timing;
        const reader = source.reader('cubes');
        const frame = createBassFrame();

        const times = [10, 10.1, 10.2, 10.3, 10.4];
        const gate: number[] = [];
        for (const now of times) {
            tracker.now = now;
            reader.read(frame);
            gate.push(frame.gateInput);
            const t = renderTime(now, timing);
            expect(updates.at(-1)).toBeCloseTo(t, 9);
            expect(frame.kickStrength).toBeCloseTo(t * 0.01, 6);
            expect(frame.bassEnv).toBeCloseTo(t * 0.02, 6);
            expect(frame.presence).toBeCloseTo(t * 0.03, 6);
            expect(frame.lowEnd).toBeCloseTo(t * 0.005, 6);
        }
        // The pulse at render time 10.4 - 0.14 = 10.26 is the one recorded at audio time 10.2, not the newest (10.4).
        expect(gate[4]).toBeCloseTo(10.2 * 0.1, 6);
        // Early on the render time precedes every pair, so the oldest is used.
        expect(gate[0]).toBeCloseTo(10 * 0.1, 6);
        expect(gate[2]).toBeCloseTo(10 * 0.1, 6);
        expect(gate[3]).toBeCloseTo(10.1 * 0.1, 6);
    });

    it('takes audioNow from the caller when given', () => {
        const { source, updates, tracker } = setup();
        tracker.timing = { displayDelayMs: 0, userSyncOffsetMs: -50 };
        tracker.now = 99;
        source.reader('cubes').read(createBassFrame(), 5);
        expect(updates).toEqual([5.05]);
    });
});

describe('BassSource', () => {
    it('reports one kick onset per new render time and the same values on a repeated read', () => {
        const { hub, tracker, source, layers } = setup();
        const reader = source.reader('bass-ink');
        const a = createBassFrame();
        const b = createBassFrame();

        reader.read(a);
        expect(a.kickOnset).toBe(0);
        hub.fireOnset('kick');
        tracker.now = 10.016;
        reader.read(a);
        reader.read(b);
        expect(a.kickOnset).toBe(1);
        expect(b).toEqual(a);
        expect(layers.update).toHaveBeenCalledTimes(2);
        tracker.now = 10.033;
        reader.read(a);
        expect(a.kickOnset).toBe(0);
    });

    it('recomputes when the same audio time meets a different sync offset', () => {
        const { tracker, source, updates } = setup();
        const reader = source.reader('cubes');
        const frame = createBassFrame();
        reader.read(frame);
        tracker.timing = { displayDelayMs: 0, userSyncOffsetMs: 50 };
        reader.read(frame);
        expect(updates).toEqual([10, 9.95]);
    });

    it('reads rest values with no tracker, no clock or no source, and recovers', () => {
        const hub = new FakeAudioHub();
        const layers = new FakeAudioHubLayers(hub);
        const source = new BassSource(hub, layers);
        const frame = createBassFrame();
        Object.assign(frame, { kickOnset: 1, kickStrength: 1, bassEnv: 1, presence: 1, lowEnd: 1, gateInput: 1 });
        source.reader('cubes').read(frame);
        expect(frame).toEqual(createBassFrame());

        const tracker = new FakeTracker();
        source.acquire(tracker);
        tracker.now = undefined;
        frame.gateInput = 1;
        source.reader('cubes').read(frame);
        expect(frame.gateInput).toBe(0);

        tracker.now = 3;
        tracker.source = undefined;
        frame.gateInput = 1;
        source.reader('cubes').read(frame);
        expect(frame.gateInput).toBe(0);
        expect(layers.update).not.toHaveBeenCalled();

        tracker.source = SOURCE;
        hub.setGateBass(0.5);
        source.reader('cubes').read(frame);
        expect(frame.gateInput).toBe(0.5);
    });

    it('clears the ring and the kick count on a source change', () => {
        const { hub, tracker, source } = setup();
        const reader = source.reader('cubes');
        const frame = createBassFrame();
        reader.read(frame);
        tracker.source = {} as AnalyserNode;
        tracker.now = 2;
        hub.fireOnset('kick');
        reader.read(frame);
        // The ring holds only the new source's pair, and the kick before the first read is not an onset.
        expect(frame.gateInput).toBeCloseTo(0.2, 6);
        expect(frame.kickOnset).toBe(0);
    });

    it('releases once, keeps the first tracker while held and rests after the last release', () => {
        const { source, release } = setup();
        const other = new FakeTracker();
        other.source = undefined;
        const second = source.acquire(other);
        const frame = createBassFrame();
        source.reader('cubes').read(frame);
        expect(frame.kickStrength).toBeGreaterThan(0);
        release();
        release();
        source.reader('cubes').read(frame);
        expect(frame.kickStrength).toBeGreaterThan(0);
        second();
        source.reader('cubes').read(frame);
        expect(frame).toEqual(createBassFrame());
    });

    it('serves a request for the tracker backing with the tracker (no fallback)', () => {
        const { source } = setup('tracker');
        expect(source.reader('cubes').activeKind).toBe('tracker');
        expect(source.reader('cubes')).toBe(source.reader('cubes'));
    });

    it('takes kick onset, strength and bass level from the tracker and the rest from the legacy values', () => {
        const { hub, tracker, source } = setup('tracker');
        const reader = source.reader('cubes');
        const frame = createBassFrame();
        reader.read(frame);
        // The first read after a start reports no onset for kicks that came before it.
        hub.setTrackerBass(3, 0.4, 0.5);
        tracker.now = 10.1;
        reader.read(frame);
        expect(frame.kickOnset).toBe(1);
        expect(frame.kickStrength).toBeCloseTo(0.4, 6);
        expect(frame.bassEnv).toBeCloseTo(0.5, 6);
        // The legacy values (here a pure function of the render time) stay for the other fields.
        expect(frame.presence).toBeCloseTo(10.1 * 0.03, 6);
        expect(frame.gateInput).toBeCloseTo(10.1 * 0.1, 6);
        // Same render time: same values, no second onset.
        reader.read(frame);
        expect(frame.kickOnset).toBe(1);
        tracker.now = 10.2;
        reader.read(frame);
        expect(frame.kickOnset).toBe(0);
    });

    it('counts a tracker kick once when a render tick skips frames, and keeps most of its strength at 30 fps', () => {
        const { hub, tracker, source } = setup('tracker');
        const reader = source.reader('cubes');
        const frame = createBassFrame();
        reader.read(frame);
        let onsets = 0;
        let kicksSeen = 0;
        // Frames come every 10 ms and a kick falls on every 50th; the render ticks are 33 ms apart (30 fps), so each reveals
        // about three frames at once. The hub's value for a tick is that of the newest revealed frame: the cumulative kick
        // count and the strength, which decays with the tracker's 0.12 s time constant.
        const kickFrames = (k: number): number => Math.floor(k / 50);
        for (let tick = 1; tick <= 90; tick++) {
            const k = Math.floor((tick / 30) * 100 + 1e-6);
            const count = kickFrames(k);
            const sinceKick = (k - count * 50) * 0.01;
            const strength = count > 0 ? Math.exp(-sinceKick / 0.12) : 0;
            hub.setTrackerBass(count, strength);
            tracker.now = 10 + tick / 30;
            reader.read(frame);
            onsets += frame.kickOnset;
            kicksSeen = count;
            // Whatever frames were skipped, a kick's strength is at least what two skipped frames leave of it.
            if (frame.kickOnset === 1) expect(frame.kickStrength).toBeGreaterThan(Math.exp(-0.03 / 0.12) - 1e-9);
        }
        expect(kicksSeen).toBeGreaterThan(5);
        expect(onsets).toBe(kicksSeen);
    });

    it('reports a tracker kick once when the render time steps back over it and moves on again', () => {
        const { hub, tracker, source } = setup('tracker');
        const reader = source.reader('cubes');
        const frame = createBassFrame();
        const onsets: number[] = [];
        // Each step is one render time and the cumulative count the hub reveals at it. The sync offset grows at the third,
        // so the time goes back before the kick and the count drops to 0 for a moment.
        const steps: [number, number][] = [
            [10, 0],
            [10.02, 1],
            [10.01, 0],
            [10.03, 1],
            [10.05, 1],
            [10.07, 2],
        ];
        for (const [now, count] of steps) {
            hub.setTrackerBass(count, 0.5);
            tracker.now = now;
            reader.read(frame);
            onsets.push(frame.kickOnset);
        }
        expect(onsets).toEqual([0, 1, 0, 0, 0, 1]);
    });

    it('lets views of different kinds share one source without cross-talk', () => {
        const { hub, tracker, source, layers } = setup({ cubes: 'tracker', 'bass-ink': 'legacy' });
        layers.update.mockImplementation((now?: number) => {
            layers.set({ kick: 0.9, bassline: 0.8, low: 0.5 });
            hub.setGateBass((now as number) * 0.1);
            hub.fireOnset('kick', { time: now as number });
        });
        const cubes = createBassFrame();
        const ink = createBassFrame();
        source.reader('cubes').read(cubes);
        source.reader('bass-ink').read(ink);
        hub.setTrackerBass(1, 0.3, 0.2);
        tracker.now = 10.1;
        source.reader('cubes').read(cubes);
        source.reader('bass-ink').read(ink);
        expect(cubes.kickStrength).toBeCloseTo(0.3, 6);
        expect(cubes.bassEnv).toBeCloseTo(0.2, 6);
        expect(ink.kickStrength).toBeCloseTo(0.9, 6);
        expect(ink.bassEnv).toBeCloseTo(0.8, 6);
        // Each view counts its own backing: the tracker's one kick and the hub's one onset both show once.
        expect(cubes.kickOnset).toBe(1);
        expect(ink.kickOnset).toBe(1);
        // Legacy views never read the tracker's values.
        hub.setTrackerBass(1, 0.7, 0.7);
        tracker.now = 10.2;
        source.reader('bass-ink').read(ink);
        expect(ink.kickStrength).toBeCloseTo(0.9, 6);
    });
});

describe('the DEV switch', () => {
    it('parses one kind for all readers or a list of reader:kind pairs, ignoring what it does not know', () => {
        expect(parseBassSelection('legacy')).toBe('legacy');
        expect(parseBassSelection(' tracker ')).toBe('tracker');
        expect(parseBassSelection('cubes:tracker, bass-ink:legacy,nope:tracker,cubes:wrong')).toEqual({
            cubes: 'tracker',
            'bass-ink': 'legacy',
        });
        expect(parseBassSelection('nope')).toBeUndefined();
        expect(parseBassSelection('')).toBeUndefined();
        expect(parseBassSelection(null)).toBeUndefined();
    });

    it('resolves the requested kind per reader', () => {
        // With nothing asked for, every reader reads the tracker (S9).
        expect(requestedKind(undefined, 'cubes')).toBe('tracker');
        expect(requestedKind('legacy', 'cubes')).toBe('legacy');
        expect(requestedKind({ cubes: 'legacy' }, 'cubes')).toBe('legacy');
        expect(requestedKind({ cubes: 'legacy' }, 'bass-ink')).toBe('tracker');
    });

    it('reads the query parameter first, then the storage key', () => {
        // This file runs in node, so stand in for the two globals.
        const store = new Map<string, string>([['av.dev.bassSource', 'cubes:tracker']]);
        vi.stubGlobal('window', {
            location: { search: '' },
            localStorage: { getItem: (key: string) => store.get(key) ?? null },
        });
        expect(readDevBassSelection()).toEqual({ cubes: 'tracker' });
        vi.stubGlobal('window', { location: { search: '?bass=tracker' }, localStorage: { getItem: () => 'legacy' } });
        expect(readDevBassSelection()).toBe('tracker');
        vi.stubGlobal('window', {
            location: { search: '' },
            localStorage: {
                getItem: () => {
                    throw new Error('blocked');
                },
            },
        });
        expect(readDevBassSelection()).toBeUndefined();
        vi.unstubAllGlobals();
    });

    it('applies a selection to activeKind', () => {
        const { source } = setup({ cubes: 'legacy' });
        expect(source.reader('cubes').activeKind).toBe('legacy');
    });
});

describe('BassSource holders and views', () => {
    it('does not clear the gate-input ring when a second reader mounts mid-play', () => {
        const { tracker, source } = setup();
        tracker.timing = { displayDelayMs: 0, userSyncOffsetMs: 100 };
        const reader = source.reader('cubes');
        const frame = createBassFrame();
        for (const now of [10, 10.1, 10.2, 10.3, 10.4]) {
            tracker.now = now;
            reader.read(frame);
        }
        const second = source.acquire(tracker);
        tracker.now = 10.5;
        reader.read(frame);
        // The pair recorded at 10.4 is still there: a cleared ring would only hold the 10.5 pair.
        expect(frame.gateInput).toBeCloseTo(10.4 * 0.1, 6);
        second();
    });

    it('gives each view one kick onset per kick, whatever time each reads at', () => {
        const { hub, source } = setup();
        const a = source.reader('cubes');
        const b = source.reader('bass-ink');
        const frame = createBassFrame();
        a.read(frame, 1);
        b.read(frame, 1.5);
        hub.fireOnset('kick');
        a.read(frame, 2);
        expect(frame.kickOnset).toBe(1);
        b.read(frame, 2.5);
        expect(frame.kickOnset).toBe(1);
        a.read(frame, 3);
        expect(frame.kickOnset).toBe(0);
        b.read(frame, 3.5);
        expect(frame.kickOnset).toBe(0);
    });

    it('does not repeat a kick onset on a stalled clock', () => {
        const { hub, source } = setup();
        const reader = source.reader('cubes');
        const frame = createBassFrame();
        reader.read(frame, 1);
        hub.fireOnset('kick');
        reader.read(frame, 1.016);
        expect(frame.kickOnset).toBe(1);
        reader.read(frame, 1.016);
        expect(frame.kickOnset).toBe(1);
        reader.read(frame, 1.033);
        expect(frame.kickOnset).toBe(0);
        reader.read(frame, 1.033);
        expect(frame.kickOnset).toBe(0);
    });

    it('registers one probe while held and removes it on the last release', () => {
        const before = telemetryProbeCount();
        const { source, release } = setup();
        expect(telemetryProbeCount()).toBe(before + 1);
        const second = source.acquire();
        expect(telemetryProbeCount()).toBe(before + 1);
        release();
        expect(telemetryProbeCount()).toBe(before + 1);
        second();
        expect(telemetryProbeCount()).toBe(before);
    });
});
