import { describe, expect, it } from 'vitest';
import { LAYER_GATES, SALIENCE_GATE_MAX_DT } from './layerConfig';
import { SalienceGate } from './salienceGate';

const DT = 1 / 60;

describe('SalienceGate', () => {
    it('outputs 0 on the first step whatever the input, so a restart does not flash', () => {
        const gate = new SalienceGate(LAYER_GATES.bassline);
        expect(gate.step(1, DT)).toBe(0);
        expect(gate.value).toBe(0);
    });

    it('stays 0 for a constant input', () => {
        const gate = new SalienceGate(LAYER_GATES.bassline);
        for (let i = 0; i < 600; i++) {
            expect(gate.step(0.6, DT)).toBe(0);
        }
    });

    it('rises fast above a quiet history, then falls back slowly and reaches exactly 0', () => {
        const gate = new SalienceGate(LAYER_GATES.bassline);
        for (let i = 0; i < 120; i++) gate.step(0.05, DT);
        const rise = gate.step(1, DT);
        expect(rise).toBeGreaterThan(0.5);
        gate.step(1, DT);
        const peak = gate.step(1, DT);
        const later = gate.step(0.05, DT);
        expect(later).toBeLessThan(peak);
        expect(later).toBeGreaterThan(peak * 0.5);
        for (let i = 0; i < 600; i++) gate.step(0.05, DT);
        expect(gate.value).toBe(0);
    });

    it('stops standing out when the input stays high for a few seconds', () => {
        const gate = new SalienceGate(LAYER_GATES.bassline);
        for (let i = 0; i < 60; i++) gate.step(0, DT);
        gate.step(1, DT);
        expect(gate.value).toBeGreaterThan(0.3);
        for (let i = 0; i < 60 * 15; i++) gate.step(1, DT);
        expect(gate.value).toBe(0);
    });

    it('treats a non-finite or negative input as 0', () => {
        const gate = new SalienceGate(LAYER_GATES.kick);
        gate.step(0, DT);
        for (const bad of [NaN, Infinity, -1, -Infinity]) {
            expect(gate.step(bad, DT)).toBe(0);
        }
    });

    it('clamps dt: a stall moves the state no more than the largest step', () => {
        const stalled = new SalienceGate(LAYER_GATES.kick);
        const clamped = new SalienceGate(LAYER_GATES.kick);
        stalled.step(0, DT);
        clamped.step(0, DT);
        stalled.step(1, 100);
        clamped.step(1, SALIENCE_GATE_MAX_DT);
        expect(stalled.value).toBe(clamped.value);
        // Bad values count as no time at all.
        const same = new SalienceGate(LAYER_GATES.kick);
        same.step(0, DT);
        expect(same.step(1, NaN)).toBe(0);
        expect(same.step(1, -1)).toBe(0);
        expect(same.step(1, Infinity)).toBe(0);
    });

    it('reset forgets the history and primes again', () => {
        const gate = new SalienceGate(LAYER_GATES.kick);
        gate.step(0, DT);
        gate.step(1, DT);
        expect(gate.value).toBeGreaterThan(0);
        gate.reset();
        expect(gate.value).toBe(0);
        expect(gate.step(1, DT)).toBe(0);
    });
});
