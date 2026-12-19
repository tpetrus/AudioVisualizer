import { describe, expect, it } from 'vitest';
import { BassSource, type BassTracker } from '~/features/audio/hub/bassSource';
import { createBassFrame } from '~/features/audio/hub/bassTypes';
import type { TimingSettings } from '~/features/audio/timingModel';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { CUBES_BASS_PRESENCE, createCubesBassEnvelope, stepCubesBass, stepCubesBassInput } from './cubesBass';
import { createCubesFocusedState, stepCubesFocused } from './cubesFocused';

const DT = 1 / 60;
const SETTINGS = { bassBump: true, bgPulse: 1 };
const RESPONSE = { sensitivity: 0.6, smoothing: 0.85 };
const SOURCE = {} as AnalyserNode;

class FakeTracker implements BassTracker {
    now = 10;
    timing: TimingSettings = { displayDelayMs: 0, userSyncOffsetMs: 0 };
    audioNow = () => this.now;
    getSource = () => SOURCE;
    fillTiming = (out: TimingSettings) => {
        out.displayDelayMs = this.timing.displayDelayMs;
        out.userSyncOffsetMs = this.timing.userSyncOffsetMs;
    };
}

// A real BassSource over the fake hub and layers, with a tracker whose clock the spec advances one frame at a time.
function setup() {
    const hub = new FakeAudioHub();
    const layers = new FakeAudioHubLayers(hub);
    const tracker = new FakeTracker();
    const source = new BassSource(hub, layers);
    source.acquire(tracker);
    return { hub, layers, tracker, reader: source.reader('cubes') };
}

// A settled bed, a hit, a decay: the gate-input bass the hub would report.
function levels(): number[] {
    return [...Array<number>(60).fill(0.05), 0.2, 0.2, 0.2, 0.1, 0.05, 0.05, 0.05];
}

describe('the cubes on BassSource', () => {
    it('is the old computation frame for frame at sync offset 0, with the presence weight off', () => {
        const { hub, layers, tracker, reader } = setup();
        const frame = createBassFrame();
        const before = createCubesBassEnvelope();
        const after = createCubesBassEnvelope(frame, false);
        const focusedBefore = createCubesFocusedState();
        const focusedAfter = createCubesFocusedState();
        const columnsBefore = new Float32Array(21);
        const columnsAfter = new Float32Array(21);
        let peak = 0;
        levels().forEach((pulse, i) => {
            hub.setGateBass(pulse);
            layers.set({ kick: i % 10 === 0 ? 1 : pulse, bassline: pulse * 2, snare: 0.1 });
            // The tracker's slots carry the same kick and bassline, so the old computation is the reference.
            hub.setTrackerBass(0, layers.layers.kick, layers.layers.bassline);
            tracker.now += DT;
            reader.read(frame);

            const old = stepCubesBass(before, hub.snapshot.gateBass, DT, SETTINGS);
            const next = stepCubesBassInput(after, frame.gateInput, DT, SETTINGS);
            expect(next).toBe(old);
            peak = Math.max(peak, next);

            const { kick, snare } = layers.layers;
            const body = { swell: 0.4, pulse: 0.2, tension: 0 };
            stepCubesFocused(columnsBefore, { ...body, kick, snare }, RESPONSE, focusedBefore, DT);
            const input = { ...body, kick: frame.kickStrength, snare };
            stepCubesFocused(columnsAfter, input, RESPONSE, focusedAfter, DT);
            expect(Array.from(columnsAfter)).toEqual(Array.from(columnsBefore));
        });
        expect(peak).toBeGreaterThan(0);
    });

    it('follows the render time with a sync offset: the gate input is an older value than the newest', () => {
        const { hub, tracker, reader } = setup();
        tracker.timing = { displayDelayMs: 0, userSyncOffsetMs: 100 };
        const frame = createBassFrame();
        const seen: number[] = [];
        for (let i = 0; i < 20; i++) {
            hub.setGateBass(i + 1);
            tracker.now = 10 + i * 0.05;
            reader.read(frame);
            seen.push(frame.gateInput);
        }
        // 100 ms of offset at 50 ms per frame: two frames behind the newest, where the old read gave the newest.
        expect(hub.snapshot.gateBass.pulse).toBe(20);
        expect(seen[19]).toBeCloseTo(18, 6);
    });

    it('weights the pulse by the presence when on, and shows nothing for a bass that is not there', () => {
        expect(CUBES_BASS_PRESENCE).toBe(true);
        const frame = createBassFrame();
        const weighted = createCubesBassEnvelope(frame);
        const plain = createCubesBassEnvelope();
        let weightedPeak = 0;
        let plainPeak = 0;
        for (const pulse of levels()) {
            frame.presence = 0;
            weightedPeak = Math.max(weightedPeak, stepCubesBassInput(weighted, pulse, DT, SETTINGS));
            plainPeak = Math.max(plainPeak, stepCubesBassInput(plain, pulse, DT, SETTINGS));
        }
        expect(plainPeak).toBeGreaterThan(0);
        expect(weightedPeak).toBe(0);
    });
});
