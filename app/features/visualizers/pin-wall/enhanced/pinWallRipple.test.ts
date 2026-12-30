import { describe, expect, it } from 'vitest';
import { pinWallEnhancedConfig } from './pinWallEnhancedConfig';
import { createRipplePool, hasLiveRipple, ripple, sampleRipples, stepRipplePool } from './pinWallRipple';

const { speed, width, lifetime } = pinWallEnhancedConfig.ripples;

describe('ripple', () => {
    it('peaks at the ring front, which travels out at the configured speed', () => {
        const t = 0.15;
        const front = speed * t;
        expect(ripple(front, t)).toBeGreaterThan(ripple(front - width, t));
        expect(ripple(front, t)).toBeGreaterThan(ripple(front + width, t));
        const later = 0.35;
        expect(ripple(speed * later, later)).toBeGreaterThan(ripple(front, later));
    });

    it('has a Gaussian profile of the configured width', () => {
        const t = 0.2;
        const front = speed * t;
        const peak = ripple(front, t);
        expect(ripple(front + width, t) / peak).toBeCloseTo(Math.exp(-0.5), 6);
    });

    it('decays with age and is exactly zero before the kick and from the end of its lifetime', () => {
        expect(ripple(0.5, 0.1)).toBeGreaterThan(0);
        expect(ripple(speed * 0.3, 0.3)).toBeLessThan(ripple(speed * 0.1, 0.1));
        expect(ripple(1, -0.01)).toBe(0);
        expect(ripple(speed * lifetime, lifetime)).toBe(0);
        expect(ripple(0, lifetime + 1)).toBe(0);
    });
});

describe('ripple pool', () => {
    it('starts empty and spawns a ring only when kickAge drops with a kick to show', () => {
        const pool = createRipplePool();
        expect(hasLiveRipple(pool)).toBe(false);
        stepRipplePool(pool, 0.016, 1000, 0);
        expect(hasLiveRipple(pool)).toBe(false);
        // A new kick: kickAge falls.
        stepRipplePool(pool, 0.016, 0, 0.8);
        expect(hasLiveRipple(pool)).toBe(true);
        expect(Math.max(...pool.strength)).toBeCloseTo(0.8);
        // The age keeps growing: no second ring.
        stepRipplePool(pool, 0.016, 0.016, 0.8);
        stepRipplePool(pool, 0.016, 0.032, 0.8);
        expect(pool.strength.filter((s) => s > 0)).toHaveLength(1);
    });

    it('ignores a falling kickAge with no strength and clamps strength to 1', () => {
        const pool = createRipplePool();
        stepRipplePool(pool, 0.016, 5, 0);
        stepRipplePool(pool, 0.016, 0, 0);
        expect(hasLiveRipple(pool)).toBe(false);
        stepRipplePool(pool, 0.016, 5, 1);
        stepRipplePool(pool, 0.016, 0, 3);
        expect(Math.max(...pool.strength)).toBe(1);
    });

    it('ages rings out and reuses the oldest slot when the pool is full', () => {
        const pool = createRipplePool(2);
        stepRipplePool(pool, 0.1, 0, 1);
        stepRipplePool(pool, 0.1, 9, 1);
        stepRipplePool(pool, 0.1, 0, 0.5);
        expect(pool.age[0]).toBeGreaterThan(pool.age[1]);
        stepRipplePool(pool, 0.1, 9, 0.5);
        stepRipplePool(pool, 0.1, 0, 0.25);
        // The oldest of the two was replaced.
        expect(Array.from(pool.strength).sort()).toEqual([0.25, 0.5]);
        for (let i = 0; i < 30; i++) stepRipplePool(pool, 0.1, 9, 0);
        expect(hasLiveRipple(pool)).toBe(false);
    });

    it('sums live rings at a distance and leaves free slots out', () => {
        const pool = createRipplePool(2);
        expect(sampleRipples(pool, 0.5)).toBe(0);
        stepRipplePool(pool, 0, 0.3, 1);
        const one = sampleRipples(pool, speed * 0.3);
        expect(one).toBeGreaterThan(0);
        stepRipplePool(pool, 0, 9, 1);
        stepRipplePool(pool, 0, 0.3, 1);
        expect(sampleRipples(pool, speed * 0.3)).toBeCloseTo(one * 2);
    });
});
