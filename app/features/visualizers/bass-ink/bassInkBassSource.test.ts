import { describe, expect, it } from 'vitest';
import { BassBump, GATE_BASS_BUMP } from '~/features/audio/hub/bassBump';
import { BassSource, type BassTracker } from '~/features/audio/hub/bassSource';
import { createBassFrame } from '~/features/audio/hub/bassTypes';
import type { TimingSettings } from '~/features/audio/timingModel';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import type { BandLevels } from '~/features/visualizers/shared/bandLevels';
import { BASS_PRESENCE, createGateBump } from '~/features/visualizers/shared/reactions/bassSwell';
import { stepFocusedBands } from '~/features/visualizers/shared/reactions/rig/focusedLayers';

const DT = 1 / 60;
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
    return { hub, layers, tracker, reader: source.reader('bass-ink') };
}

// A settled bed, a hit, a decay: the gate-input bass the hub would report.
function levels(): number[] {
    return [...Array<number>(60).fill(0.05), 0.2, 0.2, 0.2, 0.1, 0.05, 0.05, 0.05];
}

describe('bass ink on BassSource', () => {
    it('is the old computation frame for frame at sync offset 0, with the presence weight off', () => {
        const { hub, layers, tracker, reader } = setup();
        const frame = createBassFrame();
        const before = new BassBump(GATE_BASS_BUMP);
        const after = createGateBump(frame, false);
        const bandsBefore: BandLevels = { bass: 0, mids: 0, highs: 0, combined: 0 };
        const bandsAfter: BandLevels = { bass: 0, mids: 0, highs: 0, combined: 0 };
        let peak = 0;
        levels().forEach((pulse, i) => {
            hub.setGateBass(pulse);
            layers.set({ kick: i % 10 === 0 ? 1 : pulse, bassline: pulse * 2, low: pulse });
            // The tracker's slots carry the same kick and bassline, so the old computation is the reference.
            hub.setTrackerBass(0, layers.layers.kick, layers.layers.bassline);
            tracker.now += DT;
            reader.read(frame);

            const old = before.step(hub.snapshot.gateBass.pulse, DT);
            const next = after.step(frame.gateInput, DT);
            expect(next).toBe(old);
            peak = Math.max(peak, next);
            expect(frame.kickStrength).toBe(layers.layers.kick);

            stepFocusedBands(layers.layers, bandsBefore);
            stepFocusedBands(layers.layers, bandsAfter, frame.bassEnv);
            expect(bandsAfter).toEqual(bandsBefore);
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
        expect(hub.snapshot.gateBass.pulse).toBe(20);
        expect(seen[19]).toBeCloseTo(18, 6);
    });

    it('weights the swell by the presence when on, and shows nothing for a bass that is not there', () => {
        expect(BASS_PRESENCE).toBe(true);
        const frame = createBassFrame();
        const weighted = createGateBump(frame);
        const plain = createGateBump(frame, false);
        let weightedPeak = 0;
        let plainPeak = 0;
        for (const pulse of levels()) {
            frame.presence = 0;
            weightedPeak = Math.max(weightedPeak, weighted.step(pulse, DT));
            plainPeak = Math.max(plainPeak, plain.step(pulse, DT));
        }
        expect(plainPeak).toBeGreaterThan(0);
        expect(weightedPeak).toBe(0);
    });
});
