import { describe, expect, it } from 'vitest';
import type { TimingSettings } from '~/features/audio/timingModel';
import { BASS_PRESENCE_FULL } from '~/features/rhythm/bass/bassConfig';
import { presenceWeight } from '~/features/rhythm/bass/bassPresence';
import type { RhythmTracker } from '~/features/rhythm/rhythmTracker';
import { HUB_BAND_COUNT } from '~/features/rhythm/rhythmConfig';
import { createRhythmState, FEATURE_MESSAGE_VERSION, type FeatureBatch } from '~/features/rhythm/types';
import { AudioHub } from './audioHub';
import { BassSource, type BassTracker } from './bassSource';
import { createBassFrame } from './bassTypes';
import { LAYER_GATES, ONSET_DECAY_TAU } from './layers/layerConfig';
import { LayerReader } from './layers/layerReader';
import { SalienceGate } from './layers/salienceGate';

// The real hub, with the presence pinned after each update (the hub computes its own from the band energies, which a
// spec cannot steer to an exact value).
class PinnedHub extends AudioHub {
    public pinned = 0;

    public override update(now?: number): void {
        super.update(now);
        this.snapshot.bassPresence = this.pinned;
    }
}

const SOURCE = {} as AnalyserNode;
const FPS = 60;
const FRAMES = 180;
const frameTime = (i: number): number => 1 + i / FPS;

function batch(kicks: number[]): FeatureBatch {
    const times = Float64Array.from({ length: FRAMES }, (_, i) => frameTime(i));
    return {
        version: FEATURE_MESSAGE_VERSION,
        time0: times[0],
        count: FRAMES,
        frames: new Float32Array(0),
        frameTimes: times,
        bandEnergy: new Float32Array(FRAMES * HUB_BAND_COUNT).fill(0.5),
        onsetCount: kicks.length,
        onsetBand: Uint8Array.from(kicks.map(() => 0)),
        onsetTime: Float64Array.from(kicks),
        onsetStrength: Float32Array.from(kicks.map(() => 1)),
    };
}

function rig(presence: number, normalize = true) {
    const hub = new PinnedHub({ gateBass: { level: () => 0, dispose: () => undefined } });
    const tracker = {
        state: createRhythmState(),
        addFeatureListener: () => () => undefined,
        updatePhase: () => undefined,
        getSource: () => undefined,
    };
    hub.start(tracker as unknown as RhythmTracker);
    hub.pinned = presence;
    hub.onBatch(batch([2.0, 3.2]));
    return { hub, reader: new LayerReader({ hub, normalize }) };
}

// Half of a full presence, a weight of 0.5.
const MID = BASS_PRESENCE_FULL / 2;

describe('BassSource, the hub and the layers together', () => {
    it('feeds the kick layer the onset weighted by presenceWeight of a mid presence', () => {
        const { hub, reader } = rig(MID);
        const reference = new SalienceGate(LAYER_GATES.kick);
        let peak = 0;
        for (let i = 0; i < FRAMES; i++) {
            reader.update(frameTime(i));
            const kick = hub.snapshot.onsets.kick;
            const input = kick.strength * Math.exp(-kick.sinceSeconds / ONSET_DECAY_TAU) * presenceWeight(MID);
            expect(reader.layers.kick).toBeCloseTo(reference.step(input, i === 0 ? 0 : 1 / FPS), 9);
            peak = Math.max(peak, reader.layers.kick);
        }
        expect(presenceWeight(MID)).toBeCloseTo(0.5, 6);
        expect(peak).toBeGreaterThan(0);
    });

    it('reads the same weighted layers through BassSource', () => {
        const { hub, reader } = rig(MID);
        const bass = new BassSource(hub, reader, undefined);
        const tracker: BassTracker = {
            audioNow: () => 1,
            getSource: () => SOURCE,
            fillTiming: (out: TimingSettings) => {
                out.displayDelayMs = 0;
                out.userSyncOffsetMs = 0;
            },
        };
        const release = bass.acquire(tracker);
        const frame = createBassFrame();
        let onsets = 0;
        for (let i = 0; i < FRAMES; i++) {
            bass.reader('cubes').read(frame, frameTime(i));
            expect(frame.kickStrength).toBe(reader.layers.kick);
            expect(frame.bassEnv).toBe(reader.layers.bassline);
            expect(frame.presence).toBe(MID);
            onsets += frame.kickOnset;
        }
        expect(onsets).toBeGreaterThan(0);
        release();
    });

    it('lets the dominant layer follow the weighted kick: no drums without presence, drums with normalize off', () => {
        const dominantOf = (presence: number, normalize: boolean): number => {
            const { reader } = rig(presence, normalize);
            let drums = -1;
            for (let i = 0; i < FRAMES; i++) {
                reader.update(frameTime(i));
                if (reader.layers.dominant === 0) drums = 0;
            }
            return drums;
        };
        expect(dominantOf(0, true)).toBe(-1);
        expect(dominantOf(0, false)).toBe(0);
        expect(dominantOf(1, true)).toBe(0);
    });
});
