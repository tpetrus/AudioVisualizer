import { describe, expect, it } from 'vitest';
import { createPinGrid, fillHeightField, hash01, patternRelief, stepSprings } from './pinWallField';
import { createPinWallFrame } from './pinWallSignals';

const grid = createPinGrid(32, 20);

function heightsFor(change: (f: ReturnType<typeof createPinWallFrame>) => void) {
    const frame = createPinWallFrame();
    change(frame);
    const heights = new Float32Array(grid.count);
    fillHeightField(heights, grid, frame);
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
});

describe('hash01', () => {
    it('is deterministic and in range', () => {
        expect(hash01(3, 9)).toBe(hash01(3, 9));
        expect(hash01(3, 9)).not.toBe(hash01(9, 3));
        for (let i = 0; i < 50; i++) {
            const v = hash01(i, 7);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(1);
        }
    });
});

describe('patternRelief', () => {
    it('gives each pattern its own relief inside 0..1', () => {
        const maps = [0, 1, 2, 3].map((p) => Array.from({ length: grid.count }, (_, i) => patternRelief(p, grid, i)));
        for (const map of maps) {
            expect(Math.min(...map)).toBeGreaterThanOrEqual(0);
            expect(Math.max(...map)).toBeLessThanOrEqual(1);
            expect(Math.max(...map) - Math.min(...map)).toBeGreaterThan(0.3);
        }
        expect(maps[0]).not.toEqual(maps[1]);
        expect(maps[2]).not.toEqual(maps[3]);
    });
    it('makes tiles flat across a tile', () => {
        const a = patternRelief(2, grid, 5 * grid.cols + 5);
        const b = patternRelief(2, grid, 5 * grid.cols + 6);
        expect(a).toBe(b);
    });
});

describe('fillHeightField', () => {
    it('stays within 0..1 and is flat when fully retracted', () => {
        const strong = heightsFor((f) => {
            f.waveAmp = 1;
            f.ringStrength = 1;
            f.ringRadius = 1;
            f.scanStrength = 1;
        });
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
    it('pushes a ring of pins out at the ring radius', () => {
        const rest = heightsFor(() => {});
        const ring = heightsFor((f) => {
            f.ringStrength = 1;
            f.ringRadius = 0.8;
        });
        let best = 0;
        let bestI = 0;
        for (let i = 0; i < grid.count; i++) {
            if (ring[i] - rest[i] > best) {
                best = ring[i] - rest[i];
                bestI = i;
            }
        }
        expect(best).toBeGreaterThan(0.1);
        expect(Math.abs(grid.r[bestI] - 0.8)).toBeLessThan(0.2);
    });
    it('lifts the pins on the scan line', () => {
        const rest = heightsFor(() => {});
        const scan = heightsFor((f) => {
            f.scanStrength = 1;
            f.scanY = 0;
        });
        let best = 0;
        let bestI = 0;
        for (let i = 0; i < grid.count; i++) {
            if (scan[i] - rest[i] > best) {
                best = scan[i] - rest[i];
                bestI = i;
            }
        }
        expect(best).toBeGreaterThan(0.03);
        expect(Math.abs(grid.y[bestI])).toBeLessThan(0.15);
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
