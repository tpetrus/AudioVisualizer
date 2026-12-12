import { describe, expect, it } from 'vitest';
import { pathXY, sceneDistance, sceneDistanceUncleared, smax, type ClearanceInputs } from './spinningVortexClearance';
import { CLEARANCE_RADIUS, CLEARANCE_SOFTNESS, RIB_SPACING } from './spinningVortexConfig';

function inputs(over: Partial<ClearanceInputs> = {}): ClearanceInputs {
    return {
        ribTravel: 0,
        spacing: RIB_SPACING,
        wallHeave: 0,
        vaultHeave: 0,
        twist: 0,
        swayX: 0,
        swayY: 0,
        ribPush: 0,
        ...over,
    };
}

// The ranges the signal mapping can reach: sway 0.2 / 0.1, twist 0.06, heave 0.9 + 0.5 and 0.6 + 0.8, rib push 0.35.
const EXTREMES: Partial<ClearanceInputs>[] = [
    {},
    { swayX: 0.2, swayY: 0.1, twist: 0.06 },
    { swayX: -0.2, swayY: 0.1, twist: -0.06 },
    { swayX: 0.2, swayY: -0.1, twist: 0.06, wallHeave: 1.4, vaultHeave: 1.4, ribPush: 0.35 },
    { swayX: -0.2, swayY: -0.1, twist: -0.06, wallHeave: 1.4, vaultHeave: 1.4, ribPush: 0.35 },
    { swayX: 0, swayY: 0.1, wallHeave: 1.4, vaultHeave: 0, ribPush: 0.35 },
];

const BLENDS = Array.from({ length: 11 }, (_, i) => i / 10);
const PAIRS: [number, number][] = [0, 1, 2].flatMap((a) => [0, 1, 2].map((b): [number, number] => [a, b]));

// Points inside the clearance tube around the camera's line: the camera's world position is the sway, and the tube
// is a plain circle around it at every depth.
function* tubePoints(input: ClearanceInputs) {
    for (let z = -1; z <= 24; z += 0.25) {
        for (const ribTravel of [0, 1, 2.5]) {
            for (const [r, angle] of [
                [0, 0],
                [0.5 * CLEARANCE_RADIUS, 0],
                [0.5 * CLEARANCE_RADIUS, 2],
                [0.99 * CLEARANCE_RADIUS, 1],
                [0.99 * CLEARANCE_RADIUS, 4],
                [0.99 * CLEARANCE_RADIUS, 5.5],
            ]) {
                yield {
                    ribTravel,
                    p: { x: input.swayX + r * Math.cos(angle), y: input.swayY + r * Math.sin(angle), z },
                };
            }
        }
    }
}

describe('sceneDistance clearance', () => {
    it('is positive everywhere within CLEARANCE_RADIUS of the camera path, for every variant pair and blend', () => {
        let checked = 0;
        for (const extreme of EXTREMES) {
            for (const [a, b] of PAIRS) {
                for (const blend of a === b ? [0] : BLENDS) {
                    const base = inputs(extreme);
                    for (const { ribTravel, p } of tubePoints(base)) {
                        const d = sceneDistance(p, a, b, blend, { ...base, ribTravel });
                        expect(d).toBeGreaterThan(0);
                        checked++;
                    }
                }
            }
        }
        expect(checked).toBeGreaterThan(100000);
    });

    it('is needed: without the clearance the spire variant puts surface on the camera path (the test bites)', () => {
        let steadyHits = 0;
        let blendHits = 0;
        for (const extreme of EXTREMES) {
            const base = inputs(extreme);
            for (const { ribTravel, p } of tubePoints(base)) {
                const withRib = { ...base, ribTravel };
                if (sceneDistanceUncleared(p, 1, 1, 0, withRib) <= 0) steadyHits++;
                if (sceneDistanceUncleared(p, 0, 1, 1, withRib) <= 0) blendHits++;
                // Pillars and arches never reach the camera path on their own.
                expect(sceneDistanceUncleared(p, 0, 0, 0, withRib)).toBeGreaterThan(0);
                expect(sceneDistanceUncleared(p, 2, 2, 0, withRib)).toBeGreaterThan(0);
            }
        }
        expect(steadyHits).toBeGreaterThan(0);
        expect(blendHits).toBeGreaterThan(0);
    });

    it('leaves the scene unchanged away from the tube', () => {
        const input = inputs({ swayX: 0.2, swayY: 0.1, twist: 0.06 });
        for (const [a, b, blend] of [
            [0, 1, 0.3],
            [2, 2, 0],
            [1, 2, 1],
        ]) {
            const p = { x: 2.1, y: -1.4, z: 7.3 };
            expect(sceneDistance(p, a, b, blend, input)).toBeCloseTo(sceneDistanceUncleared(p, a, b, blend, input), 12);
        }
    });

    it('follows the sway through the twist at depth: the tube is straight in the world', () => {
        const input = inputs({ swayX: 0.2, swayY: 0.1, twist: 0.06 });
        // World point (0.2, 0.1, z) for any z is on the line, so it must be clear even where a spire stands.
        for (const z of [0, 3, 9, 20]) {
            expect(sceneDistance({ x: 0.2, y: 0.1, z }, 1, 1, 0, input)).toBeGreaterThanOrEqual(CLEARANCE_RADIUS);
        }
        const path = pathXY(10, 0.06, 0.2, 0.1);
        expect(Math.hypot(path.x, path.y)).toBeCloseTo(Math.hypot(0.2, 0.1), 12);
        expect(path.x).not.toBeCloseTo(0.2, 3);
    });

    it('softens by at most a quarter of the softness and never below the plain max', () => {
        for (const [a, b] of [
            [1, 1],
            [1, 1.1],
            [0, 5],
            [-2, 0.05],
            [3, -3],
        ]) {
            const s = smax(a, b, CLEARANCE_SOFTNESS);
            expect(s).toBeGreaterThanOrEqual(Math.max(a, b));
            expect(s - Math.max(a, b)).toBeLessThanOrEqual(CLEARANCE_SOFTNESS / 4 + 1e-12);
        }
    });
});

describe('sceneDistanceUncleared parity points', () => {
    it('matches hand-computed values of the three variants at the nave centre', () => {
        const input = inputs();
        // Round nave: radius 3.2, centre of a rib cell at z = 2 (ribTravel 0, spacing 4) has cz = -2 -> no rib there.
        const wall = (3.2 - 0) * 0.7;
        expect(sceneDistanceUncleared({ x: 0, y: 0, z: 2 }, 0, 0, 0, input)).toBeCloseTo(wall, 12);
        expect(sceneDistanceUncleared({ x: 0, y: 0, z: 2 }, 2, 2, 0, input)).toBeCloseTo(wall, 12);
        // The blend is a plain mix of the two variants.
        const a = sceneDistanceUncleared({ x: 1, y: 0.5, z: 1 }, 0, 0, 0, input);
        const b = sceneDistanceUncleared({ x: 1, y: 0.5, z: 1 }, 2, 2, 0, input);
        expect(sceneDistanceUncleared({ x: 1, y: 0.5, z: 1 }, 0, 2, 0.25, input)).toBeCloseTo(a * 0.75 + b * 0.25, 12);
        // The arch below the axis: len = 0.45 * (1 * 3.2 / 3) + 0.55 * (1 * 0.6), d = (3.2 - len) * 0.7.
        const len = 0.45 * (3.2 / 3) + 0.55 * 0.6;
        expect(sceneDistanceUncleared({ x: 0, y: -1, z: 2 }, 2, 2, 0, input)).toBeCloseTo((3.2 - len) * 0.7, 12);
    });
});
