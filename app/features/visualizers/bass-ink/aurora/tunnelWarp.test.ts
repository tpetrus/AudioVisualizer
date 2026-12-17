import { describe, expect, it } from 'vitest';
import { auroraTunnelConfig as config } from './auroraTunnelConfig';
import { TunnelWarp, tunnelWarpEnvelope } from './tunnelWarp';

describe('tunnelWarpEnvelope', () => {
    it('is 0 at both ends of the fade, outside it and on garbage', () => {
        for (const p of [0, 1, -0.5, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
            expect(tunnelWarpEnvelope(p)).toBe(0);
        }
    });

    it('rises smoothly to a peak of 1 a little before the middle, and falls back', () => {
        let peak = 0;
        let peakAt = 0;
        let previous = 0;
        for (let i = 1; i < 1000; i++) {
            const p = i / 1000;
            const value = tunnelWarpEnvelope(p);
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(1);
            // No step anywhere: a thousandth of the fade never moves it by more than a hundredth.
            expect(Math.abs(value - previous)).toBeLessThan(0.01);
            previous = value;
            if (value > peak) {
                peak = value;
                peakAt = p;
            }
        }
        expect(peak).toBeCloseTo(1, 4);
        expect(peakAt).toBeGreaterThan(0.25);
        expect(peakAt).toBeLessThan(0.5);
    });
});

describe('TunnelWarp', () => {
    it('follows the envelope while a fade runs and it is allowed', () => {
        const warp = new TunnelWarp();
        warp.step(true, 0.37, 1 / 60, true);
        expect(warp.level).toBeCloseTo(tunnelWarpEnvelope(0.37), 10);
        warp.step(true, 0, 1 / 60, true);
        expect(warp.level).toBe(0);
    });

    it('eases to 0 over warpReleaseSeconds when the fade is cut off or the warp is not allowed', () => {
        for (const [transitioning, allowed] of [
            [false, true],
            [true, false],
        ]) {
            const warp = new TunnelWarp();
            warp.step(true, 0.4, 1 / 60, true);
            const start = warp.level;
            warp.step(transitioning, 0.4, config.warpReleaseSeconds / 2, allowed);
            expect(warp.level).toBeCloseTo(start - 0.5, 6);
            warp.step(transitioning, 0.4, config.warpReleaseSeconds, allowed);
            expect(warp.level).toBe(0);
        }
    });

    it('advances the extra drift phase by warpBoost times the level, wrapped to 0..1', () => {
        const warp = new TunnelWarp();
        warp.step(true, 0.4, 0.5, true);
        expect(warp.phase).toBeCloseTo(config.warpBoost * warp.level * 0.5, 10);
        for (let i = 0; i < 600; i++) {
            warp.step(true, 0.4, 1 / 60, true);
            expect(warp.phase).toBeGreaterThanOrEqual(0);
            expect(warp.phase).toBeLessThan(1);
        }
        // At rest the phase holds, so the tunnel keeps where the jump left it.
        warp.step(false, 0, 10, true);
        const held = warp.phase;
        warp.step(false, 0, 1, true);
        expect(warp.phase).toBe(held);
    });

    it('treats a bad time step as no time', () => {
        const warp = new TunnelWarp();
        warp.step(true, 0.4, 1 / 60, true);
        const { level, phase } = warp;
        warp.step(false, 0.4, Number.NaN, true);
        warp.step(false, 0.4, -1, true);
        expect(warp.level).toBe(level);
        expect(warp.phase).toBe(phase);
    });
});
