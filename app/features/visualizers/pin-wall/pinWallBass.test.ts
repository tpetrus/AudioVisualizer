import { describe, expect, it } from 'vitest';
import { createBassFrame } from '~/features/audio/hub/bassTypes';
import {
    createBassRipple,
    createBassScatter,
    scatterShare,
    stepBassScatter,
    createPinWallBassBump,
    pinWallBassConfig,
    shapeBassPulse,
    stepBassRipple,
} from './pinWallBass';

const DT = 1 / 60;

describe('createPinWallBassBump', () => {
    it("uses bass ink's sensitive swell envelope, weighted by the bass's presence", () => {
        const frame = createBassFrame();
        const run = (presence: number) => {
            frame.presence = presence;
            const bump = createPinWallBassBump(frame);
            for (let i = 0; i < 120; i++) bump.step(0.02, DT);
            let peak = 0;
            // A soft note: the level rises by a third.
            for (let i = 0; i < 12; i++) peak = Math.max(peak, bump.step(0.027, DT));
            return peak;
        };
        expect(run(1)).toBeGreaterThan(0.3);
        expect(run(0)).toBe(0);
    });
});

describe('shapeBassPulse', () => {
    it('is 0 without the bass, lifts any pulse by the floor and bends it by the curve once the bass is there', () => {
        const { floor, curve, presenceLo, presenceHi } = pinWallBassConfig;
        expect(shapeBassPulse(1, 0)).toBe(0);
        expect(shapeBassPulse(1, presenceLo)).toBe(0);
        expect(shapeBassPulse(0, presenceHi)).toBeCloseTo(floor);
        expect(shapeBassPulse(0.5, 1)).toBeCloseTo(floor + (1 - floor) * 0.5 ** curve);
        expect(shapeBassPulse(1, 1)).toBe(1);
        expect(shapeBassPulse(Number.NaN, Number.NaN)).toBe(0);
    });
});

describe('stepBassRipple', () => {
    it('sends a pulse from the apex to the rim as a crest with a trough behind it', () => {
        const ripple = createBassRipple(65);
        const last = ripple.profile.length - 1;
        for (let i = 0; i < 10; i++) stepBassRipple(ripple, 0, DT);
        stepBassRipple(ripple, 1, DT);
        stepBassRipple(ripple, 1, DT);
        expect(ripple.pulse).toBe(1);
        expect(ripple.profile[0]).toBeGreaterThan(0.9);
        expect(ripple.profile[last]).toBe(0);
        // Track where each point's crest and trough fall.
        const crestFrame = new Array<number>(last + 1).fill(-1);
        const crest = new Array<number>(last + 1).fill(0);
        let lowest = 0;
        for (let frame = 0; frame < 50; frame++) {
            stepBassRipple(ripple, 0, DT);
            for (let k = 0; k <= last; k++) {
                if (ripple.profile[k] > crest[k]) {
                    crest[k] = ripple.profile[k];
                    crestFrame[k] = frame;
                }
                lowest = Math.min(lowest, ripple.profile[k]);
            }
        }
        // The rim's crest comes 1 / speed seconds after the apex's.
        expect(crestFrame[last]).toBeGreaterThan(crestFrame[last / 2]);
        expect(Math.abs(crestFrame[last] - 60 / pinWallBassConfig.speed)).toBeLessThan(4);
        expect(crest[last]).toBeGreaterThan(0.9);
        expect(lowest).toBeLessThan(-0.3);
        expect(lowest).toBeGreaterThanOrEqual(-pinWallBassConfig.troughDepth - 1e-6);
    });

    it('pushes on the rise of the pulse only, so a held swell leaves the wall at rest', () => {
        const ripple = createBassRipple(9);
        stepBassRipple(ripple, 1, 1 / 60);
        expect(ripple.push).toBe(1);
        for (let i = 0; i < 180; i++) stepBassRipple(ripple, 1, 1 / 60);
        expect(ripple.push).toBeLessThan(0.01);
        expect(Math.max(...ripple.profile)).toBeLessThan(0.01);
    });

    it('clamps the pulse, ignores a negative dt and keeps the history bounded through a long frame', () => {
        const ripple = createBassRipple(9);
        stepBassRipple(ripple, 3, -1);
        expect(ripple.pulse).toBe(1);
        expect(ripple.push).toBe(1);
        stepBassRipple(ripple, 0.5, 10);
        expect(ripple.samples.every(Number.isFinite)).toBe(true);
        expect(ripple.profile.every(Number.isFinite)).toBe(true);
    });
});

describe('stepBassScatter', () => {
    it('kicks on a strong push, eases in, falls back, and waits out its cooldown', () => {
        const { scatterCooldown } = pinWallBassConfig;
        const scatter = createBassScatter();
        stepBassScatter(scatter, 0.3, DT);
        expect(scatter.impulse).toBe(0);
        stepBassScatter(scatter, 0.9, DT);
        expect(scatter.impulse).toBeCloseTo(0.9);
        expect(scatter.level).toBeGreaterThan(0.2);
        expect(scatter.level).toBeLessThan(0.9);
        let peak = 0;
        for (let i = 0; i < 6; i++) {
            stepBassScatter(scatter, 0, DT);
            peak = Math.max(peak, scatter.level);
        }
        expect(peak).toBeGreaterThan(0.6);
        // A second hit inside the cooldown does not kick again.
        const before = scatter.impulse;
        stepBassScatter(scatter, 1, DT);
        expect(scatter.impulse).toBeLessThan(before);
        for (let i = 0; i < Math.ceil(scatterCooldown * 60) + 60; i++) stepBassScatter(scatter, 0, DT);
        expect(scatter.level).toBeLessThan(0.05);
        stepBassScatter(scatter, 1, DT);
        expect(scatter.impulse).toBe(1);
        stepBassScatter(scatter, 0, -1);
        expect(scatter.impulse).toBe(1);
    });
});

describe('scatterShare', () => {
    it('gives each cell a fixed share in 0.4..1.4 that differs between cells', () => {
        const shares = Array.from({ length: 200 }, (_, cell) => scatterShare(cell));
        expect(scatterShare(17)).toBe(scatterShare(17));
        expect(Math.min(...shares)).toBeGreaterThanOrEqual(0.4);
        expect(Math.max(...shares)).toBeLessThan(1.4);
        expect(Math.max(...shares) - Math.min(...shares)).toBeGreaterThan(0.8);
    });
});
