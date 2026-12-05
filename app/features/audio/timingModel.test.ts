import { describe, expect, it } from 'vitest';
import {
    bassReadTime,
    CAPTURE_DELAY_MS,
    clampSyncOffsetMs,
    DEFAULT_SYNC_OFFSET_MS,
    DISPLAY_DELAY_MS,
    featureDelaySeconds,
    renderTime,
    SYNC_OFFSET_MAX_MS,
    SYNC_OFFSET_MIN_MS,
    TimeRing,
} from './timingModel';

describe('renderTime', () => {
    it('is the audio time when nothing is delayed', () => {
        expect(renderTime(12.5, { displayDelayMs: 0, userSyncOffsetMs: 0 })).toBe(12.5);
    });

    it('reads earlier for a positive total and later for a negative one', () => {
        expect(renderTime(10, { displayDelayMs: 0, userSyncOffsetMs: 100 })).toBeCloseTo(9.9, 12);
        expect(renderTime(10, { displayDelayMs: 50, userSyncOffsetMs: 50 })).toBeCloseTo(9.9, 12);
        expect(renderTime(10, { displayDelayMs: 0, userSyncOffsetMs: -40 })).toBeCloseTo(10.04, 12);
    });

    it('has no display delay by default', () => {
        expect(DISPLAY_DELAY_MS).toBe(0);
    });
});

describe('clampSyncOffsetMs', () => {
    it('keeps valid values', () => {
        expect(clampSyncOffsetMs(40)).toBe(40);
        expect(clampSyncOffsetMs(-200)).toBe(-200);
        expect(clampSyncOffsetMs(200)).toBe(200);
    });

    it('gives the default for anything that is not a finite number', () => {
        for (const value of ['5', null, undefined, {}, NaN, Infinity, -Infinity]) {
            expect(clampSyncOffsetMs(value)).toBe(DEFAULT_SYNC_OFFSET_MS);
        }
    });

    it('clamps to the range', () => {
        expect(clampSyncOffsetMs(1000)).toBe(SYNC_OFFSET_MAX_MS);
        expect(clampSyncOffsetMs(-1000)).toBe(SYNC_OFFSET_MIN_MS);
    });

    it('rounds to the step and never returns negative zero', () => {
        expect(clampSyncOffsetMs(42)).toBe(40);
        expect(clampSyncOffsetMs(43)).toBe(45);
        expect(Object.is(clampSyncOffsetMs(-2), 0)).toBe(true);
    });
});

describe('featureDelaySeconds', () => {
    const base = { sampleRate: 48000, fftSize: 2048, hopSeconds: 0.01, batchFrames: 8 };

    it('adds half a window, a hop and a batch', () => {
        const expected = 2048 / 48000 / 2 + 0.01 + 0.08;
        expect(featureDelaySeconds({ ...base, captureKind: 'file' })).toBeCloseTo(expected, 12);
    });

    it('adds the capture delay of the source kind: 5 ms measured for tab audio, none for a device or a file', () => {
        expect(CAPTURE_DELAY_MS).toEqual({ screen: 5, device: 0, file: 0 });
        expect(Object.isFrozen(CAPTURE_DELAY_MS)).toBe(true);
        expect(featureDelaySeconds({ ...base, captureKind: 'device' })).toBe(
            featureDelaySeconds({ ...base, captureKind: 'file' }),
        );
        expect(featureDelaySeconds({ ...base, captureKind: 'screen' })).toBeCloseTo(
            featureDelaySeconds({ ...base, captureKind: 'file' }) + 0.005,
            12,
        );
    });
});

describe('bassReadTime', () => {
    it('is renderTime', () => {
        const settings = { displayDelayMs: 30, userSyncOffsetMs: 50 };
        expect(bassReadTime(2, settings)).toBe(renderTime(2, settings));
        expect(bassReadTime(2, settings)).toBeCloseTo(1.92, 9);
    });
});

describe('TimeRing', () => {
    it('reads 0 when empty and the oldest value before every pair', () => {
        const ring = new TimeRing(3);
        expect(ring.readAt(1)).toBe(0);
        ring.push(1, 10);
        ring.push(2, 20);
        expect(ring.readAt(0)).toBe(10);
    });

    it('reads the newest pair at or before the time', () => {
        const ring = new TimeRing(3);
        ring.push(1, 10);
        ring.push(2, 20);
        ring.push(3, 30);
        expect(ring.readAt(2)).toBe(20);
        expect(ring.readAt(2.9)).toBe(20);
        expect(ring.readAt(99)).toBe(30);
    });

    it('replaces the newest value at the same time and drops the oldest when full', () => {
        const ring = new TimeRing(2);
        ring.push(1, 10);
        ring.push(1, 11);
        expect(ring.size).toBe(1);
        ring.push(2, 20);
        ring.push(3, 30);
        expect(ring.size).toBe(2);
        expect(ring.readAt(0)).toBe(20);
    });

    it('clears when time goes backwards, and on request', () => {
        const ring = new TimeRing(4);
        ring.push(5, 50);
        ring.push(6, 60);
        ring.push(1, 10);
        expect(ring.size).toBe(1);
        expect(ring.readAt(9)).toBe(10);
        ring.clear();
        expect(ring.size).toBe(0);
    });
});
