import { describe, expect, it } from 'vitest';
import { createTrackFeatures, decodeFixture, encodeFixture, FeatureRecorder, quantize } from './features';
import type { ReplayTick } from './pipeline';

function tick(k: number, drop: boolean, songChangeCount: number): ReplayTick {
    return {
        index: k,
        time: k / 60,
        dt: 1 / 60,
        bassLevel: 0.1234 + k / 1000,
        mid: 0.5,
        high: 0.25,
        presence: 0.75,
        drop,
        rhythm: {
            bandOnsets: Float32Array.of(0.1, 0.2, k % 2 ? 0.9 : 0),
            songChangeCount,
        } as unknown as ReplayTick['rhythm'],
    };
}

function record(count: number): ReturnType<FeatureRecorder['finish']> {
    // A tiny expected size forces the recorder to grow.
    const recorder = new FeatureRecorder('t', 60, 2);
    for (let k = 0; k < count; k++) recorder.record(tick(k, k >= 3 && k < 6, k >= 8 ? 2 : k >= 5 ? 1 : 0));
    return recorder.finish();
}

describe('FeatureRecorder', () => {
    it('keeps every tick, growing as needed, and trims to the ticks recorded', () => {
        const features = record(10);
        expect(features.count).toBe(10);
        expect(features.bass).toHaveLength(10);
        expect(features.bass[4]).toBeCloseTo(0.1274);
        expect(features.onsets[2][1]).toBeCloseTo(0.9);
        expect(Array.from(features.drop)).toEqual([0, 0, 0, 1, 1, 1, 0, 0, 0, 0]);
        expect(Array.from(features.songChangeCount)).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 2, 2]);
    });
});

describe('the fixture encoding', () => {
    it('round-trips to per-mille precision, with the drop spans and song changes as ticks', () => {
        const features = record(10);
        const fixture = encodeFixture(features, [{ start: 0, end: 1, phase: 2 }], [0.5]);
        expect(fixture.songChanges).toEqual([
            [5, 1],
            [8, 2],
        ]);
        expect(fixture.drops).toEqual([[3, 5]]);
        expect(fixture.labels).toEqual([{ start: 0, end: 1, phase: 2 }]);
        expect(fixture.dropStarts).toEqual([0.5]);
        const decoded = decodeFixture(JSON.parse(JSON.stringify(fixture)));
        expect(decoded.count).toBe(10);
        for (let k = 0; k < 10; k++) {
            expect(decoded.bass[k]).toBeCloseTo(features.bass[k], 3);
            expect(decoded.onsets[2][k]).toBeCloseTo(features.onsets[2][k], 3);
        }
        expect(Array.from(decoded.drop)).toEqual(Array.from(features.drop));
        expect(Array.from(decoded.songChangeCount)).toEqual(Array.from(features.songChangeCount));
    });

    it('closes a drop that runs to the last tick', () => {
        const features = createTrackFeatures('t', 60, 4);
        features.drop.fill(1, 2);
        expect(encodeFixture(features, [], []).drops).toEqual([[2, 3]]);
    });

    it('decodes an empty series as zeros', () => {
        const fixture = encodeFixture(createTrackFeatures('t', 60, 3), [], []);
        fixture.bass = '';
        expect(Array.from(decodeFixture(fixture).bass)).toEqual([0, 0, 0]);
    });

    it('quantizes to what a fixture holds', () => {
        const features = createTrackFeatures('t', 60, 1);
        features.bass[0] = 0.12345;
        expect(quantize(features).bass[0]).toBeCloseTo(0.123, 5);
    });
});
