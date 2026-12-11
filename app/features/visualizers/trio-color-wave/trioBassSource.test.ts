import { describe, expect, it } from 'vitest';
import { BassSource, type BassTracker } from '~/features/audio/hub/bassSource';
import { createBassFrame } from '~/features/audio/hub/bassTypes';
import type { TimingSettings } from '~/features/audio/timingModel';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { BANDS } from './trioColorWaveConfig';
import { stepTrioGates } from './trioFocused';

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
    return { hub, layers, tracker, reader: source.reader('trio-color-wave') };
}

describe('the trio on BassSource', () => {
    it('opens the gates exactly as the layers did, frame for frame at sync offset 0', () => {
        const { hub, layers, tracker, reader } = setup();
        const frame = createBassFrame();
        const before = new Float32Array(BANDS.length);
        const after = new Float32Array(BANDS.length);
        let peak = 0;
        for (let i = 0; i < 80; i++) {
            layers.set({
                bassline: Math.abs(Math.sin(i / 7)),
                kick: i % 10 === 0 ? 1 : 0.1,
                low: Math.abs(Math.cos(i / 5)) * 0.6,
                mid: 0.2,
                snare: i % 16 === 0 ? 0.9 : 0,
                lead: 0.4,
                high: 0.1,
                hats: 0.3,
            });
            // The tracker's slots carry the same kick and bassline, so the old computation is the reference.
            hub.setTrackerBass(0, layers.layers.kick, layers.layers.bassline);
            tracker.now += DT;
            reader.read(frame);

            // The old call read the bassline and the kick off the layers themselves.
            stepTrioGates(layers.layers, { bassEnv: layers.layers.bassline, kickStrength: layers.layers.kick }, before);
            stepTrioGates(layers.layers, frame, after);
            expect(Array.from(after)).toEqual(Array.from(before));
            peak = Math.max(peak, after[2]);
        }
        expect(peak).toBeGreaterThan(0);
    });

    it('reads the bassline and the kick the hub reveals at the render time, with a sync offset set', () => {
        // The hub reveals the tracker's slots at the render time the source updates it to, so both fields describe it;
        // the trio reads no gate input, so the offset moves nothing else the trio shows.
        const { hub, tracker, reader } = setup();
        tracker.timing = { displayDelayMs: 0, userSyncOffsetMs: 100 };
        const frame = createBassFrame();
        for (let i = 0; i < 20; i++) {
            hub.setTrackerBass(0, i / 20, (i + 1) / 20);
            tracker.now = 10 + i * 0.05;
            reader.read(frame);
            expect(frame.bassEnv).toBeCloseTo((i + 1) / 20, 6);
            expect(frame.kickStrength).toBeCloseTo(i / 20, 6);
        }
    });
});
