import { describe, expect, it } from 'vitest';
import { PIN_WALL_FULL_CAP, PIN_WALL_LOW_CAP, pinWallBudgetFor, resolvePinWallTier } from './pinWallBudget';
import { BACKING_OFFSET, CAMERA_DISTANCE, CAMERA_FOV, LOW_TIER_PITCH_SCALE, PIN_PITCH } from './pinWallConfig';
import { buildQuadrants, fitWall } from './pinWallLayout';

// The kept pin count at 21:9 with no cap, rounded up to the next 100: the rule the budget's literals follow.
function ultrawideCap(pitch: number): number {
    const extent = fitWall(
        { fovDeg: CAMERA_FOV, distance: CAMERA_DISTANCE, backingOffset: BACKING_OFFSET, pitch },
        21 / 9,
    );
    const count = buildQuadrants({ extent, pitch, cap: Infinity, capacity: 20000 }).count;
    return Math.ceil(count / 100) * 100;
}

describe('pinWallBudgetFor', () => {
    it('keeps the literal caps equal to the recomputed 21:9 counts', () => {
        expect(PIN_WALL_FULL_CAP).toBe(ultrawideCap(PIN_PITCH));
        expect(PIN_WALL_LOW_CAP).toBe(ultrawideCap(PIN_PITCH * LOW_TIER_PITCH_SCALE));
    });
    it('gives the full tier the base pitch and 6 sides', () => {
        expect(pinWallBudgetFor('full')).toEqual({ pitch: PIN_PITCH, cap: PIN_WALL_FULL_CAP, radialSegments: 6 });
    });
    it('gives the low tier a wider pitch, fewer pins and thinner geometry', () => {
        const low = pinWallBudgetFor('low');
        const full = pinWallBudgetFor('full');
        expect(low.pitch).toBeCloseTo(PIN_PITCH * LOW_TIER_PITCH_SCALE);
        expect(low.cap).toBeLessThan(full.cap);
        expect(low.radialSegments).toBeLessThan(full.radialSegments);
    });
});

describe('resolvePinWallTier', () => {
    it('forces low and high and lets auto follow the device', () => {
        expect(resolvePinWallTier('low', false)).toBe('low');
        expect(resolvePinWallTier('high', true)).toBe('full');
        expect(resolvePinWallTier('auto', true)).toBe('low');
        expect(resolvePinWallTier('auto', false)).toBe('full');
    });
});
