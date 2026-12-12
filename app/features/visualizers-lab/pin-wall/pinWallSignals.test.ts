import { describe, expect, it } from 'vitest';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { labTestSignals } from '~/test/labThree';
import { KEY_BASE, createPinWallFrame, mapSignalsToFrame } from './pinWallSignals';

function map(values: Parameters<typeof labTestSignals>[0]) {
    return mapSignalsToFrame(labTestSignals(values), createPinWallFrame());
}

describe('mapSignalsToFrame', () => {
    const rest = map({});
    it('is calm at rest', () => {
        expect(rest.waveAmp).toBeLessThan(0.1);
        expect(rest.ringStrength).toBe(0);
        expect(rest.scanStrength).toBe(0);
        expect(rest.glint).toBe(0);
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
    it('kick drives the ring and its radius grows with age', () => {
        const early = map({ kickStrength: 1, kickAge: 0.1 });
        const late = map({ kickStrength: 1, kickAge: 0.5 });
        expect(early.ringStrength).toBe(1);
        expect(late.ringRadius).toBeGreaterThan(early.ringRadius);
        expect(map({ kickStrength: 1, kickAge: 2 }).ringStrength).toBe(0);
        expect(map({ kickStrength: 0, kickAge: SIGNAL_NEVER }).ringStrength).toBe(0);
    });
    it('snare drives the scan line down the wall', () => {
        const early = map({ snareStrength: 1, snareAge: 0.05 });
        const late = map({ snareStrength: 1, snareAge: 0.5 });
        expect(early.scanStrength).toBe(1);
        expect(late.scanY).toBeLessThan(early.scanY);
        expect(map({ snareStrength: 1, snareAge: 3 }).scanStrength).toBe(0);
        expect(map({ snareStrength: 1, snareAge: 3 }).scanY).toBeLessThan(-1);
    });
    it('hats drive the glints and reseed over time', () => {
        expect(map({ hats: 1 }).glint).toBeGreaterThan(0);
        expect(map({ time: 1 }).glintSlot).not.toBe(map({ time: 0 }).glintSlot);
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
    it('only flash changes the scene-wide brightness', () => {
        expect(map({ flash: 1 }).keyIntensity).toBeGreaterThan(KEY_BASE);
        const loud = map({
            bass: 1,
            sub: 1,
            kickStrength: 1,
            kickAge: 0,
            snareStrength: 1,
            snareAge: 0,
            hats: 1,
            lead: 1,
        });
        expect(loud.keyIntensity).toBe(KEY_BASE);
    });
    it('writes into the object it is given', () => {
        const frame = createPinWallFrame();
        expect(mapSignalsToFrame(labTestSignals({ bass: 1 }), frame)).toBe(frame);
    });
});
