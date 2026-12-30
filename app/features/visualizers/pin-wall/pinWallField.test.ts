import { describe, expect, it } from 'vitest';
import { createPinGrid, fillHeightField, KNEE_START, patternRelief, softKnee, stepSprings } from './pinWallField';
import { createPinWallFrame } from './pinWallSignals';
import { ZONE_PROFILE_SIZE } from './pinWallZones';

const grid = createPinGrid(32, 20);

const flatProfile = new Float32Array(ZONE_PROFILE_SIZE);

function heightsFor(change: (f: ReturnType<typeof createPinWallFrame>) => void, profile = flatProfile) {
    const frame = createPinWallFrame();
    change(frame);
    const heights = new Float32Array(grid.count);
    fillHeightField(heights, grid, frame, profile);
    return heights;
}

describe('createPinGrid', () => {
    it('centers the grid with the top row at y = 1', () => {
        expect(grid.count).toBe(640);
        expect(grid.y[0]).toBeCloseTo(1);
        expect(grid.y[grid.count - 1]).toBeCloseTo(-1);
        expect(grid.x[0]).toBeCloseTo(-grid.aspect);
        expect(grid.r[0]).toBeCloseTo(Math.hypot(grid.aspect, 1));
    });

    it('gives each pin its square radius and its place along its ring side', () => {
        // The corners are on the rim, the middle of the top row too, at the middle of its side.
        expect(grid.u[0]).toBeCloseTo(1);
        const topMiddle = Math.floor(grid.cols / 2);
        expect(grid.u[topMiddle]).toBeCloseTo(1);
        expect(Math.abs(grid.along[topMiddle])).toBeLessThan(0.1);
        for (let i = 0; i < grid.count; i++) {
            expect(grid.u[i]).toBeLessThanOrEqual(1 + 1e-6);
            expect(Math.abs(grid.along[i])).toBeLessThanOrEqual(1 + 1e-6);
        }
    });
});

describe('patternRelief', () => {
    it('gives each pattern its own relief inside 0..1', () => {
        const maps = [0, 1, 2].map((p) => Array.from({ length: grid.count }, (_, i) => patternRelief(p, grid, i)));
        for (const map of maps) {
            expect(Math.min(...map)).toBeGreaterThanOrEqual(0);
            expect(Math.max(...map)).toBeLessThanOrEqual(1);
            expect(Math.max(...map) - Math.min(...map)).toBeGreaterThan(0.3);
        }
        expect(maps[0]).not.toEqual(maps[1]);
        expect(maps[1]).not.toEqual(maps[2]);
    });
});

describe('fillHeightField', () => {
    it('stays within 0..1 and is flat when fully retracted', () => {
        const strong = heightsFor((f) => (f.waveAmp = 1), new Float32Array(ZONE_PROFILE_SIZE).fill(2));
        expect(Math.min(...strong)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...strong)).toBeLessThanOrEqual(1);
        const flat = heightsFor((f) => {
            f.amount = 0;
        });
        expect(Math.max(...flat)).toBe(0);
    });
    it('raises taller waves with a larger waveAmp and moves them with the phase', () => {
        const spread = (h: Float32Array) => Math.max(...h) - Math.min(...h);
        const lo = heightsFor((f) => (f.waveAmp = 0.05));
        const hi = heightsFor((f) => (f.waveAmp = 0.5));
        expect(spread(hi)).toBeGreaterThan(spread(lo));
        const moved = heightsFor((f) => {
            f.waveAmp = 0.5;
            f.wavePhase[0] = 0.3;
        });
        expect(moved).not.toEqual(hi);
    });
    it('lifts the pins at the square radius the zone profile peaks at, and varies them along the ring', () => {
        const rest = heightsFor(() => {});
        // A profile with one bump at u = 0.5, the middle of each wedge.
        const profile = new Float32Array(ZONE_PROFILE_SIZE);
        for (let k = 0; k < ZONE_PROFILE_SIZE; k++) {
            const u = k / (ZONE_PROFILE_SIZE - 1);
            profile[k] = 0.6 * Math.exp(-(((u - 0.5) / 0.08) ** 2));
        }
        const lifted = heightsFor(() => {}, profile);
        const near: number[] = [];
        for (let i = 0; i < grid.count; i++) {
            const gain = lifted[i] - rest[i];
            if (Math.abs(grid.u[i] - 0.5) < 0.05) near.push(gain);
            else if (Math.abs(grid.u[i] - 0.5) > 0.35) expect(gain).toBeLessThan(0.01);
        }
        expect(near.length).toBeGreaterThan(10);
        expect(Math.max(...near)).toBeGreaterThan(0.35);
        // The variation along the ring: not every pin of the ring gains the same.
        expect(Math.max(...near) - Math.min(...near)).toBeGreaterThan(0.05);
        // And it drifts with the along phase.
        const drifted = heightsFor((f) => (f.alongPhase = 0.5), profile);
        expect(drifted).not.toEqual(lifted);
    });
});

describe('softKnee', () => {
    it('passes low heights through, squeezes the rest and never reaches 1', () => {
        expect(softKnee(-0.5)).toBe(0);
        expect(softKnee(NaN)).toBe(0);
        expect(softKnee(0.4)).toBe(0.4);
        expect(softKnee(KNEE_START)).toBe(KNEE_START);
        expect(softKnee(1)).toBeGreaterThan(0.9);
        expect(softKnee(2)).toBeLessThan(1);
        for (let h = 0.01; h < 2; h += 0.01) {
            const step = softKnee(h) - softKnee(h - 0.01);
            expect(step).toBeGreaterThan(0);
            expect(step).toBeLessThanOrEqual(0.01 + 1e-9);
        }
    });
});

describe('stepSprings', () => {
    it('moves toward the target and settles', () => {
        const h = new Float32Array([0]);
        const v = new Float32Array([0]);
        const t = new Float32Array([1]);
        for (let i = 0; i < 120; i++) stepSprings(h, v, t, h.length, 1 / 60, 260, 2 * 0.6 * Math.sqrt(260));
        expect(h[0]).toBeCloseTo(1, 2);
        expect(Math.abs(v[0])).toBeLessThan(0.01);
    });
    it('stays bounded at dt = 1/30 and for a long dt', () => {
        const h = new Float32Array([0, 1]);
        const v = new Float32Array(2);
        const t = new Float32Array([1, 0]);
        for (let i = 0; i < 300; i++) {
            stepSprings(h, v, t, h.length, i % 2 ? 1 / 30 : 0.2, 260, 2 * 0.6 * Math.sqrt(260));
            expect(Math.abs(h[0])).toBeLessThan(3);
        }
        expect(h[0]).toBeCloseTo(1, 2);
        expect(h[1]).toBeCloseTo(0, 2);
    });
    it('does nothing for a zero dt', () => {
        const h = new Float32Array([0]);
        stepSprings(h, new Float32Array(1), new Float32Array([1]), 1, 0, 260, 10);
        expect(h[0]).toBe(0);
    });
});
