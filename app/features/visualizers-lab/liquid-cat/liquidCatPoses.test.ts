import { describe, expect, it } from 'vitest';
import { FORMATION_COUNT } from '~/features/visualizers/shared/reactions/reactionTypes';
import { CAPSULES, LIQUID_CAT_POSES, POSE_NUMBERS, PoseBlend } from './liquidCatPoses';

describe('LIQUID_CAT_POSES', () => {
    it('has one full, finite pose per formation, all different', () => {
        expect(LIQUID_CAT_POSES).toHaveLength(FORMATION_COUNT);
        for (const pose of LIQUID_CAT_POSES) {
            expect(pose).toHaveLength(POSE_NUMBERS);
            expect(pose.every(Number.isFinite)).toBe(true);
        }
        expect(new Set(LIQUID_CAT_POSES.map((pose) => pose.join())).size).toBe(FORMATION_COUNT);
    });

    it('keeps every part on the ground or above it, with a visible thickness', () => {
        LIQUID_CAT_POSES.forEach((_, index) => {
            const { capsules, radii, head } = new PoseBlend(index);
            for (let i = 0; i < CAPSULES; i++) {
                expect(radii[i * 2]).toBeGreaterThan(0.05);
                expect(radii[i * 2 + 1]).toBeGreaterThan(0.05);
                expect(capsules[i * 4 + 1]).toBeGreaterThan(0);
                expect(capsules[i * 4 + 3]).toBeGreaterThan(0);
            }
            expect(head[1]).toBeGreaterThan(head[2]);
        });
    });
});

describe('PoseBlend', () => {
    it('blends every number from the pose it shows to the pose it heads for', () => {
        const blend = new PoseBlend(0);
        blend.headFor(1);
        blend.show(0.5);
        blend.current.forEach((value, i) =>
            expect(value).toBeCloseTo((LIQUID_CAT_POSES[0][i] + LIQUID_CAT_POSES[1][i]) / 2),
        );
        blend.show(1);
        expect([...blend.current]).toEqual([...LIQUID_CAT_POSES[1]]);
    });

    it('starts a change in the middle of another from what shows', () => {
        const blend = new PoseBlend(0);
        blend.headFor(1);
        blend.show(0.5);
        const shown = [...blend.current];
        blend.headFor(2);
        blend.show(0);
        expect([...blend.current]).toEqual(shown);
    });
});
