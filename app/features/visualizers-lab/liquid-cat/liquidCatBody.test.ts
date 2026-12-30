import { describe, expect, it } from 'vitest';
import { deformX, placeHead, placeTail, SPREAD_HEIGHT } from './liquidCatBody';
import { LIQUID_CAT_POSES, PoseBlend } from './liquidCatPoses';
import type { LiquidCatValues } from './liquidCatSignals';

const REST: LiquidCatValues = {
    squash: 1,
    spread: 0,
    lean: 0,
    headLean: 0,
    melt: 0,
    puddle: 0,
    ripple: 0,
    ripplePhase: 0,
    eyes: 1,
    tailSwing: 0,
    gloss: 1,
    exposure: 1,
    glint: 0,
    liveliness: 1,
};

describe('deformX', () => {
    it('spreads the ground end and leaves the top alone', () => {
        const values = { squash: 0.5, spread: 1 };
        expect(deformX(1, 0, 0, values)).toBe(2);
        expect(deformX(1, SPREAD_HEIGHT, 0, values)).toBe(1);
        expect(deformX(1, 5, 0, values)).toBe(1);
    });

    it('leans in proportion to the squashed height', () => {
        expect(deformX(0, 1, 0.2, { squash: 0.5, spread: 0 })).toBeCloseTo(0.1);
    });
});

describe('placeHead', () => {
    it('is the head itself at rest', () => {
        const { head } = new PoseBlend(1);
        const out = new Float32Array(4);
        placeHead(head, REST, out);
        expect([...out]).toEqual([head[0], head[1], 1, 1]);
    });

    it('floats above the ground while the body melts, flattened less than the body', () => {
        LIQUID_CAT_POSES.forEach((_, index) => {
            const { head } = new PoseBlend(index);
            const out = new Float32Array(4);
            placeHead(head, { ...REST, squash: 0.25 }, out);
            expect(out[1]).toBeGreaterThan(head[2] * 0.4);
            expect(out[3]).toBeGreaterThan(0.6);
            expect(out[2]).toBeGreaterThan(1);
        });
    });
});

describe('placeTail', () => {
    const points = 9;
    const place = (index: number, values: LiquidCatValues) => {
        const out = new Float32Array(points * 3);
        placeTail(new PoseBlend(index).tail, values, points, out);
        return out;
    };

    it('runs from the root to the tip, tapering and above the ground', () => {
        const { tail } = new PoseBlend(1);
        const out = place(1, REST);
        expect(out[0]).toBeCloseTo(tail[0]);
        expect(out[1]).toBeCloseTo(tail[1]);
        expect(out[(points - 1) * 3]).toBeCloseTo(tail[6]);
        expect(out[points * 3 - 1]).toBeLessThan(out[2]);
        for (let i = 0; i < points; i++) expect(out[i * 3 + 1]).toBeGreaterThan(0);
    });

    it('swings the tip of a standing tail far more than its root, or one on the ground', () => {
        const swing = (index: number, point: number) =>
            place(index, { ...REST, tailSwing: 0.2 })[point * 3] - place(index, REST)[point * 3];
        expect(swing(2, points - 1)).toBeCloseTo(0.2);
        expect(swing(2, 0)).toBe(0);
        expect(swing(0, points - 1)).toBeLessThan(0.05);
    });
});
