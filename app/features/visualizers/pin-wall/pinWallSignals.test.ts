import { describe, expect, it } from 'vitest';
import { labTestSignals } from '~/test/labThree';
import { KEY_BASE, TIP_BEAT_GAIN, TIP_FLASH_GAIN, createPinWallFrame, mapSignalsToFrame } from './pinWallSignals';

function map(values: Parameters<typeof labTestSignals>[0]) {
    return mapSignalsToFrame(labTestSignals(values), createPinWallFrame());
}

describe('mapSignalsToFrame', () => {
    const rest = map({});
    it('is calm at rest', () => {
        expect(rest.waveAmp).toBeLessThan(0.1);
        expect(rest.contour).toBe(0);
        expect(rest.amount).toBe(1);
        expect(rest.keyIntensity).toBe(KEY_BASE);
    });
    it('bass and sub raise the wave amplitude', () => {
        expect(map({ bass: 1 }).waveAmp).toBeGreaterThan(rest.waveAmp + 0.2);
        expect(map({ sub: 1 }).waveAmp).toBeGreaterThan(rest.waveAmp + 0.1);
    });
    it('brightness tightens the waves', () => {
        expect(map({ brightness: 1 }).waveFreq).toBeGreaterThan(rest.waveFreq);
    });
    it('locks wave phases to the bar and the beat count', () => {
        const a = map({ barPhase: 0.25, beatPosition: 8 });
        expect(a.wavePhase[0]).toBe(0.25);
        expect(a.wavePhase[1]).toBe(1);
        expect(a.wavePhase[2]).toBe(-2);
    });
    it('drifts the variation along the rings with the beat count', () => {
        expect(map({ beatPosition: 8 }).alongPhase).toBe(2);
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
        expect(flash.keyIntensity).toBe(KEY_BASE);
    });
    it('writes into the object it is given', () => {
        const frame = createPinWallFrame();
        expect(mapSignalsToFrame(labTestSignals({ bass: 1 }), frame)).toBe(frame);
    });
});
