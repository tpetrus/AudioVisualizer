import { describe, expect, it } from 'vitest';
import {
    helixDistance,
    pathXY,
    sceneDistance,
    sceneDistanceUncleared,
    smax,
    type ClearanceInputs,
} from './spinningVortexClearance';
import {
    CLEARANCE_RADIUS,
    CLEARANCE_SOFTNESS,
    HELIX_PITCH,
    HELIX_RIB_COUNT,
    HELIX_RIB_INSET,
    HELIX_RIB_RADIUS,
    RIB_SPACING,
    TEXTURE_PERIOD,
    TWO_PI,
} from './spinningVortexConfig';
import { HELIX_SCALE } from './spinningVortexShaders';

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
                // The helical ribs and the arches never reach the camera path on their own.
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
        // Variant 0 has the helical ribs, which are closer than the wall at the axis: the rib's center ring is
        // radius - HELIX_RIB_INSET away from it, less the rib's own radius, scaled.
        const helixAtAxis = (3.2 - HELIX_RIB_INSET - HELIX_RIB_RADIUS) * HELIX_SCALE;
        expect(sceneDistanceUncleared({ x: 0, y: 0, z: 2 }, 0, 0, 0, input)).toBeCloseTo(helixAtAxis, 12);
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

describe('variant 0 helical ribs', () => {
    it('has no pillar term: where the old pillar stood the distance is clearly positive', () => {
        const input = inputs();
        // The old pillar stood at |x| = radius - 0.9 on the rib cell's center (z = 0 here). Put the helix rib half
        // of a sector away from that spot so only a pillar could be there.
        const sector = TWO_PI / HELIX_RIB_COUNT;
        const ribTravel = (0.5 * sector) / HELIX_PITCH;
        const d = sceneDistanceUncleared({ x: 3.2 - 0.9, y: 0, z: 0 }, 0, 0, 0, { ...input, ribTravel });
        // The wall term is (3.2 - 2.3) * 0.7 and the old pillar would have made this -0.38.
        expect(d).toBeGreaterThan(0.3);
    });

    it('is on a rib center at the golden points and open between the ribs', () => {
        const ringRadius = 3.2 - HELIX_RIB_INSET;
        const center = -HELIX_RIB_RADIUS * HELIX_SCALE;
        const sector = TWO_PI / HELIX_RIB_COUNT;
        // ribTravel 0: the rib sits at angle HELIX_PITCH * z (+ k sectors), in a frame without twist.
        for (const z of [0.5, 1.3, 2.9]) {
            for (let k = 0; k < HELIX_RIB_COUNT; k++) {
                const angle = HELIX_PITCH * z + k * sector;
                const q = { x: ringRadius * Math.cos(angle), y: ringRadius * Math.sin(angle), z };
                const len = Math.hypot(q.x, (q.y * 3.2) / 3);
                const scale = ringRadius / len;
                const onRib = { x: q.x * scale, y: q.y * scale, z };
                // The wall term is far positive here, so the helix term alone decides the distance.
                expect(sceneDistanceUncleared(onRib, 0, 0, 0, inputs())).toBeCloseTo(center, 9);
            }
            // Half a sector away from every rib the distance is clearly positive.
            const angle = HELIX_PITCH * z + 0.5 * sector;
            const midY = ringRadius * Math.sin(angle);
            const midScale = ringRadius / Math.hypot(ringRadius * Math.cos(angle), (midY * 3.2) / 3);
            const mid = { x: ringRadius * Math.cos(angle) * midScale, y: midY * midScale, z };
            // The wall term there is (3.2 - ringRadius) * 0.7, the nearest stone between two ribs.
            expect(sceneDistanceUncleared(mid, 0, 0, 0, inputs())).toBeCloseTo(HELIX_RIB_INSET * 0.7, 9);
        }
    });

    it('has a ribTravel wrap that never shows, for variant 0 and for blends with 1 and 2', () => {
        const wrapped = RIB_SPACING - 1e-9;
        for (const extreme of EXTREMES) {
            for (const other of [0, 1, 2]) {
                for (const blend of [0, 0.4, 1]) {
                    for (let i = 0; i < 400; i++) {
                        const p = {
                            x: 5 * Math.sin(i * 1.7),
                            y: 4 * Math.cos(i * 2.3),
                            z: -3 + ((i * 0.37) % 12),
                        };
                        const a = sceneDistance(p, 0, other, blend, inputs({ ...extreme, ribTravel: 0 }));
                        const b = sceneDistance(p, 0, other, blend, inputs({ ...extreme, ribTravel: wrapped }));
                        expect(Math.abs(a - b)).toBeLessThan(1e-6);
                    }
                }
            }
        }
    });

    it('keeps the pitch and texture period aligned with the rib spacing', () => {
        expect(Math.abs(HELIX_PITCH * RIB_SPACING - TWO_PI / HELIX_RIB_COUNT)).toBeLessThan(1e-12);
        expect(Number.isInteger(RIB_SPACING / TEXTURE_PERIOD)).toBe(true);
    });

    // The numeric gradient over the whole nave (radial 0 to the wall plus 0.5, all angles, two rib spacings). The wall
    // term of the shared nave already exceeds 1 at some extremes (the rib bump's slope), in every variant alike, so the
    // helix term is measured on its own, in the twisted frame the SDF is evaluated in; the full variant 0 is then held
    // to no more than the pre-existing variants.
    function maxGradient(f: (x: number, y: number, z: number) => number, wall: number): number {
        const h = 1e-4;
        let worst = 0;
        for (let ri = 0; ri <= 24; ri++) {
            for (let ai = 0; ai < 72; ai++) {
                for (let zi = 0; zi < 24; zi++) {
                    // Offsets avoid landing on a fold or a cell edge exactly.
                    const r = ((wall + 0.5) * (ri + 0.013)) / 24;
                    const angle = ((ai + 0.37) / 72) * TWO_PI;
                    const z = ((zi + 0.21) / 24) * 2 * RIB_SPACING;
                    const x = r * Math.cos(angle);
                    const y = r * Math.sin(angle);
                    const gx = (f(x + h, y, z) - f(x - h, y, z)) / (2 * h);
                    const gy = (f(x, y + h, z) - f(x, y - h, z)) / (2 * h);
                    const gz = (f(x, y, z + h) - f(x, y, z - h)) / (2 * h);
                    worst = Math.max(worst, Math.hypot(gx, gy, gz));
                }
            }
        }
        return worst;
    }

    it('keeps the helix term gradient at or below 1 at every extreme', () => {
        for (const extreme of EXTREMES) {
            for (const ribTravel of [0, 0.9, 2.2, 3.7]) {
                const input = inputs({ ...extreme, ribTravel });
                const radius = 3.2 + input.wallHeave;
                const height = 3 + input.vaultHeave;
                const g = maxGradient((x, y, z) => {
                    const c = Math.cos(input.twist * z);
                    const s = Math.sin(input.twist * z);
                    const tx = c * x + s * y;
                    const ty = -s * x + c * y;
                    return helixDistance(tx, ty, z, Math.hypot(tx, (ty * radius) / height), radius, ribTravel);
                }, radius);
                expect(g).toBeLessThanOrEqual(1 + 1e-3);
            }
        }
    });

    it('adds no steeper slope to variant 0 than the shared nave has in variants 1 and 2', () => {
        for (const extreme of EXTREMES) {
            const input = inputs({ ...extreme, ribTravel: 0.9 });
            const grad = (variant: number) =>
                maxGradient(
                    (x, y, z) => sceneDistanceUncleared({ x, y, z }, variant, variant, 0, input),
                    3.2 + input.wallHeave,
                );
            expect(grad(0)).toBeLessThanOrEqual(Math.max(grad(1), grad(2)) + 1e-3);
        }
    });

    it('bites: the ribs cross the radius the gradient test samples', () => {
        const ringRadius = 3.2 - HELIX_RIB_INSET;
        const input = inputs();
        let inside = 0;
        for (let i = 0; i < 360; i++) {
            const angle = (i / 360) * TWO_PI;
            const p = { x: ringRadius * Math.cos(angle), y: ringRadius * Math.sin(angle) * (3 / 3.2), z: 1 };
            if (sceneDistanceUncleared(p, 0, 0, 0, input) < 0) inside++;
        }
        expect(inside).toBeGreaterThan(0);
        expect(HELIX_RIB_INSET).toBeLessThan(3.2);
    });
});
