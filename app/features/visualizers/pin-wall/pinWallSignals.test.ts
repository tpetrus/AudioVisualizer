import { describe, expect, it } from 'vitest';
import { labTestSignals } from '~/test/labThree';
import { createPinWallDriveFrame } from './pinWallDrive';
import {
    KEY_AZIMUTH,
    KEY_AZIMUTH_SWEEP,
    KEY_CALM,
    KEY_ELEVATION,
    KEY_PEAK,
    TIP_BEAT_GAIN,
    TIP_FLASH_GAIN,
    createPinWallFrame,
    mapSignalsToFrame,
} from './pinWallSignals';
import type { PinWallDriveFrame } from './pinWallTypes';

function map(values: Parameters<typeof labTestSignals>[0], drive: Partial<PinWallDriveFrame> = {}) {
    return mapSignalsToFrame(labTestSignals(values), { ...createPinWallDriveFrame(), ...drive }, createPinWallFrame());
}

describe('mapSignalsToFrame', () => {
    const rest = map({});
    it('is calm at rest', () => {
        expect(rest.waveAmp).toBeLessThan(0.1);
        expect(rest.contour).toBe(0);
        expect(rest.amount).toBe(1);
        expect(rest.keyIntensity).toBe(KEY_CALM);
    });
    it('bass and sub raise the wave amplitude', () => {
        expect(map({ bass: 1 }).waveAmp).toBeGreaterThan(rest.waveAmp + 0.2);
        expect(map({ sub: 1 }).waveAmp).toBeGreaterThan(rest.waveAmp + 0.1);
    });
    it('brightness tightens the waves', () => {
        expect(map({ brightness: 1 }).waveFreq).toBeGreaterThan(rest.waveFreq);
    });
    it('locks one wave to the bar and sends the others along at the pace of the set (AC5)', () => {
        const still = map({ barPhase: 0.25, beatPosition: 8 });
        expect(still.wavePhase[0]).toBe(0.25);
        expect(still.wavePhase[1]).toBe(0);
        const slow = map({ beatPosition: 8 }, { pace: 1 });
        const fast = map({ beatPosition: 8 }, { pace: 2 });
        expect(slow.wavePhase[1]).toBeGreaterThan(0);
        expect(slow.wavePhase[2]).toBeLessThan(0);
        expect(fast.wavePhase[1]).toBeCloseTo(2 * slow.wavePhase[1], 9);
        expect(fast.wavePhase[2]).toBeCloseTo(2 * slow.wavePhase[2], 9);
        expect(fast.alongPhase).toBeCloseTo(2 * slow.alongPhase, 9);
        expect(slow.alongPhase).toBeGreaterThan(0);
    });
    it('brightens the key light with the intensity and sweeps it with the pace', () => {
        expect(map({}, { intensity: 1 }).keyIntensity).toBeCloseTo(KEY_PEAK, 9);
        const start = map({});
        expect([start.keyAzimuth, start.keyElevation]).toEqual([KEY_AZIMUTH, KEY_ELEVATION]);
        const swept = Array.from({ length: 200 }, (_, i) => map({}, { pace: i * 0.1 }).keyAzimuth - KEY_AZIMUTH);
        expect(Math.max(...swept)).toBeCloseTo(KEY_AZIMUTH_SWEEP, 2);
        expect(Math.min(...swept)).toBeCloseTo(-KEY_AZIMUTH_SWEEP, 2);
    });
    it('fades the beat pulse out by 180 BPM, where it would light the wall more than three times a second', () => {
        expect(map({ tempo: 128 }).tipFlash).toBeCloseTo(TIP_BEAT_GAIN, 6);
        expect(map({ tempo: 172 }).tipFlash).toBeGreaterThan(0);
        expect(map({ tempo: 172 }).tipFlash).toBeLessThan(TIP_BEAT_GAIN);
        expect(map({ tempo: 180 }).tipFlash).toBe(0);
        expect(map({ tempo: 200, flash: 1 }).tipFlash).toBe(TIP_FLASH_GAIN);
    });
    it('lead drives the contour and its hue', () => {
        const lead = map({ lead: 0.8, leadHue: 0.3, time: 1 });
        expect(lead.contour).toBe(0.8);
        expect(lead.leadHue).toBe(0.3);
        expect(lead.contourLevel).not.toBe(rest.contourLevel);
    });
    it('a section change retracts the wall, then raises the next pattern', () => {
        const start = map({ sectionCount: 1, sectionAge: 0.01, tempo: 120 });
        const mid = map({ sectionCount: 1, sectionAge: 0.4, tempo: 120 });
        const done = map({ sectionCount: 1, sectionAge: 2, tempo: 120 });
        expect(start.amount).toBeGreaterThan(0.9);
        expect(mid.amount).toBeLessThan(start.amount);
        expect(start.pattern).toBe(0);
        expect(done.pattern).toBe(1);
        expect(done.amount).toBe(1);
    });
    it('puts the flash and a beat pulse on the tips, never on the key light', () => {
        const offBeat = map({ beatPhase: 0.5 });
        expect(offBeat.tipFlash).toBeCloseTo(TIP_BEAT_GAIN * 0.125, 6);
        expect(map({ beatPhase: 0 }).tipFlash).toBeCloseTo(TIP_BEAT_GAIN, 6);
        const flash = map({ flash: 1, beatPhase: 0.5 });
        expect(flash.tipFlash).toBeCloseTo(TIP_FLASH_GAIN + TIP_BEAT_GAIN * 0.125, 6);
        expect(flash.keyIntensity).toBe(KEY_CALM);
    });
    it('writes into the object it is given', () => {
        const frame = createPinWallFrame();
        expect(mapSignalsToFrame(labTestSignals({ bass: 1 }), createPinWallDriveFrame(), frame)).toBe(frame);
    });
});
