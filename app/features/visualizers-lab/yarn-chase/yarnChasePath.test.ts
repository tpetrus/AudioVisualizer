import { describe, expect, it } from 'vitest';
import { createYarnPathState, YARN_PATH, yarnChasePath, yarnWindAt, type YarnPathState } from './yarnChasePath';

function at(u: number, values: Partial<YarnPathState> = {}) {
    return { ...yarnChasePath(u, { ...createYarnPathState(), ...values }, { x: 0, y: 0, z: 0 }) };
}

// The largest distance between the same places of two shapes.
function difference(a: Partial<YarnPathState>, b: Partial<YarnPathState>): number {
    let most = 0;
    for (let i = 0; i <= 200; i++) {
        const p = at(i / 200, a);
        const q = at(i / 200, b);
        most = Math.max(most, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
    }
    return most;
}

describe('yarnChasePath', () => {
    it('crosses the picture and runs far past both edges while loose', () => {
        expect(at(0).x).toBeLessThan(-12);
        expect(at(1).x).toBeGreaterThan(12);
        expect(at(0.5).z).toBeCloseTo(0);
    });

    it('clamps places outside the thread and survives a position that is not a number', () => {
        expect(at(-1)).toEqual(at(0));
        expect(at(2)).toEqual(at(1));
        expect(at(NaN)).toEqual(at(0));
    });

    it('moves with each of wave, jitter and tangle', () => {
        expect(difference({ wave: 0.1 }, { wave: 0.5 })).toBeGreaterThan(0.3);
        expect(difference({}, { jitter: 0.06 })).toBeGreaterThan(0.05);
        expect(difference({}, { tangle: 1 })).toBeGreaterThan(0.4);
    });

    it('grows the tangle continuously from nothing and only in the middle', () => {
        expect(difference({}, { tangle: 0.001 })).toBeLessThan(0.01);
        const edge = at(0.05, { tangle: 1 });
        expect(edge.x).toBeCloseTo(at(0.05).x, 3);
        expect(edge.y).toBeCloseTo(at(0.05).y, 3);
    });

    it('winds into a round ball with a loose end hanging out', () => {
        const P = YARN_PATH;
        for (let i = 0; i <= 100; i++) {
            const u = P.woundFrom + ((P.woundTo - P.woundFrom) * i) / 100;
            const p = at(u, { wind: 1 });
            expect(Math.hypot(p.x - P.ballX, p.y - P.ballY, p.z)).toBeLessThanOrEqual(P.ballRadius + 1e-6);
            expect(Math.hypot(p.x - P.ballX, p.y - P.ballY, p.z)).toBeGreaterThan(P.ballRadius * 0.9);
        }
        const end = at(1, { wind: 1 });
        expect(end.y).toBeLessThan(P.ballY - 0.5);
        expect(end.x).toBeGreaterThan(P.ballX + 1);
    });

    it('winds the left end first and never jumps on the way', () => {
        expect(yarnWindAt(0, 0.4)).toBeGreaterThan(yarnWindAt(1, 0.4));
        expect(yarnWindAt(0.5, 0)).toBe(0);
        expect(yarnWindAt(1, 1)).toBe(1);
        for (let w = 0; w < 1; w += 0.01) expect(difference({ wind: w }, { wind: w + 0.001 })).toBeLessThan(0.1);
    });

    it('hops the ball, not the loose thread', () => {
        expect(at(0.5, { wind: 1, bounce: 0.2 }).y - at(0.5, { wind: 1 }).y).toBeCloseTo(0.2);
        expect(at(0.5, { bounce: 0.2 })).toEqual(at(0.5));
    });

    it('dents the thread at the paw, then carries the wave outward and lets it die', () => {
        const paw = (1.35 - YARN_PATH.xStart) / (YARN_PATH.xEnd - YARN_PATH.xStart);
        const lift = (u: number, age: number) => {
            const dents = createYarnPathState().dents;
            dents.set([age, 0.5]);
            return at(u, { dents }).y - at(u).y;
        };
        expect(lift(paw, 0.05)).toBeGreaterThan(0.3);
        expect(lift(paw, 0)).toBeCloseTo(0);
        const away = paw + 2 / (YARN_PATH.xEnd - YARN_PATH.xStart);
        expect(lift(away, 0.05)).toBeCloseTo(0);
        expect(lift(away, 0.4)).toBeGreaterThan(0.08);
        expect(lift(paw, 2)).toBeCloseTo(0);
    });
});
