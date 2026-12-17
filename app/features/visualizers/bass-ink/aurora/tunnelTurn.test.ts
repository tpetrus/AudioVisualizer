import { describe, expect, it } from 'vitest';
import { AURORA_DRIFT_MAX } from '../../shared/auroraDriftConfig';
import { auroraTunnelConfig as config } from './auroraTunnelConfig';
import { TunnelTurn } from './tunnelTurn';

const DT = 1 / 60;

// Flies `seconds` at `rate` drift cycles a second (wrapping), calling `each` after every frame.
function fly(turn: TunnelTurn, seconds: number, rate: number, allowed = true, each?: () => void, start = 0): number {
    let drift = start;
    for (let i = 0; i < Math.round(seconds / DT); i++) {
        drift = (drift + rate * DT) % 1;
        turn.step(DT, drift, allowed);
        each?.();
    }
    return drift;
}

describe('TunnelTurn', () => {
    it('never turns while the tunnel moves slowly', () => {
        const turn = new TunnelTurn(7);
        fly(turn, 120, AURORA_DRIFT_MAX * config.turnFastFloor * 0.9, true, () => {
            expect(turn.yaw).toBe(0);
            expect(turn.pitch).toBe(0);
            expect(turn.roll).toBe(0);
        });
        expect(turn.fastness).toBe(0);
    });

    it('turns at speed within the longest wait, gently and without a step, and the bend returns to 0', () => {
        const turn = new TunnelTurn(7);
        let maxBend = 0;
        let firstTurnAt = -1;
        let frames = 0;
        let previous = { yaw: 0, pitch: 0 };
        let backToZero = false;
        fly(turn, 60, AURORA_DRIFT_MAX, true, () => {
            frames++;
            const bend = Math.hypot(turn.yaw, turn.pitch);
            if (bend > 0 && firstTurnAt < 0) firstTurnAt = frames * DT;
            if (firstTurnAt > 0 && bend === 0) backToZero = true;
            maxBend = Math.max(maxBend, bend);
            // Never a step: a frame moves the bend by a small fraction of its peak.
            expect(Math.abs(turn.yaw - previous.yaw)).toBeLessThan(config.turnBend * 0.02);
            expect(Math.abs(turn.pitch - previous.pitch)).toBeLessThan(config.turnBend * 0.02);
            previous = { yaw: turn.yaw, pitch: turn.pitch };
            expect(turn.roll).toBeGreaterThanOrEqual(0);
            expect(turn.roll).toBeLessThan(Math.PI * 2);
        });
        expect(turn.fastness).toBeGreaterThan(0.99);
        expect(firstTurnAt).toBeGreaterThan(0);
        // The fastness takes a moment to rise, so allow a few seconds past the longest wait.
        expect(firstTurnAt).toBeLessThan(config.turnWaitMax + 4);
        expect(maxBend).toBeGreaterThan(config.turnBend * config.turnSizeMin * 0.9);
        expect(maxBend).toBeLessThanOrEqual(config.turnBend + 1e-12);
        expect(backToZero).toBe(true);
        expect(turn.roll).not.toBe(0);
    });

    it('reads the drift wrap as the short step it is', () => {
        const turn = new TunnelTurn(7);
        // Crossing 1 -> 0 every few frames at a fast rate still counts as fast, not as a huge backward jump.
        fly(turn, 10, AURORA_DRIFT_MAX, true, undefined, 0.99);
        const fast = turn.fastness;
        const slow = new TunnelTurn(7);
        fly(slow, 10, AURORA_DRIFT_MAX * 0.1, true, undefined, 0.99);
        expect(fast).toBeGreaterThan(0.99);
        expect(slow.fastness).toBe(0);
    });

    it('eases the bend out and holds the roll when it is not allowed', () => {
        const turn = new TunnelTurn(7);
        let drift = 0;
        // Fly fast until a turn is well under way.
        for (let i = 0; i < 60 * 60 && Math.hypot(turn.yaw, turn.pitch) < config.turnBend * 0.3; i++) {
            drift = (drift + AURORA_DRIFT_MAX * DT) % 1;
            turn.step(DT, drift, true);
        }
        expect(Math.hypot(turn.yaw, turn.pitch)).toBeGreaterThan(config.turnBend * 0.3);
        fly(turn, 10, AURORA_DRIFT_MAX, false, undefined, drift);
        expect(turn.fastness).toBeLessThan(1e-3);
        expect(Math.hypot(turn.yaw, turn.pitch)).toBeLessThan(config.turnBend * 1e-3);
        const held = turn.roll;
        fly(turn, 5, AURORA_DRIFT_MAX, false, undefined, drift);
        expect(turn.roll).toBeCloseTo(held, 3);
    });

    it('repeats for one seed and differs for another', () => {
        const record = (seed: number) => {
            const turn = new TunnelTurn(seed);
            const yaws: number[] = [];
            fly(turn, 40, AURORA_DRIFT_MAX, true, () => yaws.push(turn.yaw));
            return yaws;
        };
        expect(record(3)).toEqual(record(3));
        expect(record(3)).not.toEqual(record(4));
    });

    it('ignores a bad time step and a bad drift', () => {
        const turn = new TunnelTurn(7);
        fly(turn, 5, AURORA_DRIFT_MAX);
        const before = { ...turn };
        turn.step(Number.NaN, 0.5, true);
        turn.step(0, 0.5, true);
        turn.step(-1, 0.5, true);
        expect({ ...turn }).toEqual(before);
        // A bad drift reads as no speed and leaves the last good drift in place.
        turn.step(DT, Number.NaN, true);
        expect(turn.fastness).toBeLessThan(before.fastness);
    });
});
