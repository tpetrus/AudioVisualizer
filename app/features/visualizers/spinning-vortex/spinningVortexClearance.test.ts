import { describe, expect, it } from 'vitest';
import {
    helixDistance,
    oct,
    pathXY,
    sceneDistance,
    sceneDistanceUncleared,
    smax,
    surfaceRib,
    type ClearanceInputs,
    variantParts,
} from './spinningVortexClearance';
import {
    CLEARANCE_RADIUS,
    CLEARANCE_SOFTNESS,
    HELIX_PITCH,
    HELIX_RIB_COUNT,
    HELIX_RIB_INSET,
    HELIX_RIB_RADIUS,
    HELIX_SCALE,
    RIB_SPACING,
    RING_RIB_HALF_WIDTH,
    TEXTURE_PERIOD,
    TWO_PI,
    WINDOW_ARC_OFFSET,
    WINDOW_ARC_RADIUS,
    WINDOW_DEPTH,
    WINDOW_HALF_LENGTH,
    WINDOW_HALF_WIDTH,
} from './spinningVortexConfig';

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

    it('is a safety net: no variant puts stone on the camera path by itself (windows only cut, ribs stand at the wall)', () => {
        for (const extreme of EXTREMES) {
            const base = inputs(extreme);
            for (const { ribTravel, p } of tubePoints(base)) {
                const withRib = { ...base, ribTravel };
                for (const v of [0, 1, 2]) {
                    expect(sceneDistanceUncleared(p, v, v, 0, withRib)).toBeGreaterThan(0);
                }
                expect(sceneDistanceUncleared(p, 0, 1, 0.5, withRib)).toBeGreaterThan(0);
            }
        }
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
        // No variant puts stone near the line at the sways the music reaches, so the tube is only visible in the
        // distance when the line is pushed into the wall: a sway of one nave radius does that, so there the carved tube
        // is all that keeps the line clear. A tube rotated the wrong way misses the line and leaves it in stone.
        const input = inputs({ swayX: 3.2, twist: 0.06 });
        // Midway between two ring ribs (z + ribTravel = 2 mod 4), at the largest twist.
        for (const z of [2, 6, 10, 18]) {
            const p = { x: 3.2, y: 0, z };
            for (const v of [0, 2]) {
                // The test bites only where the nave alone would not be clear.
                expect(sceneDistanceUncleared(p, v, v, 0, input)).toBeLessThan(CLEARANCE_RADIUS);
                expect(sceneDistance(p, v, v, 0, input)).toBeGreaterThanOrEqual(CLEARANCE_RADIUS);
            }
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
        // Octagonal nave: radius 3.2, centre of a rib cell at z = 2 (ribTravel 0, spacing 4) has cz = -2 -> no rib there.
        const wall = (3.2 - 0) * 0.7;
        // Variant 0 has the helical ribs, which are closer than the wall at the axis: the rib's center ring is
        // radius - HELIX_RIB_INSET away from it, less the rib's own radius, scaled.
        const helixAtAxis = (3.2 - HELIX_RIB_INSET - HELIX_RIB_RADIUS) * HELIX_SCALE;
        expect(sceneDistanceUncleared({ x: 0, y: 0, z: 2 }, 0, 0, 0, input)).toBeCloseTo(helixAtAxis, 12);
        // With no ring rib in the cell the nearest stone at the axis would be the wall, but z = 2 is two units from the
        // ribs' center, so a rib's corner is nearer: the box distance in (z, radial), scaled by 0.7.
        const ribBox = Math.hypot(2 - RING_RIB_HALF_WIDTH, 3.2 - 0.275 - 0.275) * 0.7;
        expect(sceneDistanceUncleared({ x: 0, y: 0, z: 2 }, 2, 2, 0, input)).toBeCloseTo(Math.min(wall, ribBox), 12);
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
        for (const z of [1.0, 1.3, 2.9]) {
            for (let k = 0; k < HELIX_RIB_COUNT; k++) {
                const angle = HELIX_PITCH * z + k * sector;
                const q = { x: ringRadius * Math.cos(angle), y: ringRadius * Math.sin(angle), z };
                const len = oct(q.x, (q.y * 3.2) / 3);
                const scale = ringRadius / len;
                const onRib = { x: q.x * scale, y: q.y * scale, z };
                // The wall term is far positive here, so the helix term alone decides the distance.
                expect(sceneDistanceUncleared(onRib, 0, 0, 0, inputs())).toBeCloseTo(center, 9);
            }
            // Half a sector away from every rib the distance is clearly positive.
            const angle = HELIX_PITCH * z + 0.5 * sector;
            const midY = ringRadius * Math.sin(angle);
            const midScale = ringRadius / oct(ringRadius * Math.cos(angle), (midY * 3.2) / 3);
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
    // term of the shared nave already exceeds 1 at one extreme (the wall pushed out with the vault not: the ellipse
    // scaling radius / height of 1.53 times its 0.7), in every variant alike, so the helix term is measured on its own,
    // in the twisted frame the SDF is evaluated in; the full variant 0 is then held to no more than the other variants.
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
                    return helixDistance(tx, ty, z, oct(tx, (ty * radius) / height), radius, ribTravel);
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

describe('octagonal nave: ring ribs, lancet windows and the surface material', () => {
    const octInputs = inputs();
    const part = (x: number, y: number, z: number, id: number, over: Partial<ClearanceInputs> = {}) => {
        const input = inputs(over);
        const c = glslCell(z, input);
        return variantParts(x, y, z, c, id, input);
    };
    function glslCell(z: number, input: ClearanceInputs): number {
        const v = z + input.ribTravel + 0.5 * input.spacing;
        return v - input.spacing * Math.floor(v / input.spacing) - 0.5 * input.spacing;
    }

    it('has a flat octagonal cross section with the corners cut at 45 degrees', () => {
        expect(oct(3, 0)).toBe(3);
        expect(oct(0, -3)).toBe(3);
        expect(oct(3, 3)).toBeCloseTo(3 * 2 * 0.70710678, 12);
        expect(part(3.2, 0, 2, 2, {}).wall).toBeGreaterThan(-1);
        // The wall at the floor, the side and the diagonal: len equals the radius, so the wall is 0 on a flat facet.
        expect(part(3.2, 1, 2, 0).wall).toBeCloseTo(0, 12);
        expect(part(1, 3.2 * (3 / 3.2), 2, 0).wall).toBeCloseTo(0, 12);
    });

    it('has a ring rib with a square profile: on its inner face the rib is 0 and the wall is the rib depth away', () => {
        // Cell center at z = 2 (ribTravel 0 puts the rib cell centers at z = 2 + 4k - 2 = 0 mod 4; use z = 0).
        const depth = 0.55;
        // Variant 1 has no helix, and its round-free section keeps len equal to |x| on the axis.
        const face = part(3.2 - depth, 0, 0, 1);
        const onFace = part(3.2 - depth, 0, 0, 1);
        expect(onFace.rib).toBeCloseTo(0, 12);
        expect(onFace.wall).toBeCloseTo(depth * 0.7, 12);
        // Beside the rib (half width plus 0.1 along z) the same radial point is open by the sideways distance.
        const beside = part(3.2 - depth, 0, RING_RIB_HALF_WIDTH + 0.1, 1);
        expect(beside.rib).toBeCloseTo(0.1 * 0.7, 12);
        expect(face.wall).toBeGreaterThan(0);
        // The rib is open (positive) in the middle of the nave, far from its face.
        expect(part(0, 0, 0, 1).rib).toBeGreaterThan(1.5);
        // The rib depth follows the rib push.
        expect(part(3.2 - depth - 0.35, 0, 0, 1, { ribPush: 0.35 }).rib).toBeCloseTo(0, 12);
    });

    it('has no spire: where one hung from the vault the nave is open for variant 1', () => {
        // The old spire stood on the axis, from y = -0.2 up to the vault, midway between two ribs (z = 2 here).
        for (const y of [0, 0.5, 1.5, 2.5]) {
            const d = sceneDistanceUncleared({ x: 0, y, z: 2 }, 1, 1, 0, octInputs);
            const wall = (3.2 - oct(0, (y * 3.2) / 3)) * 0.7;
            // The old spire made this about -0.36 (y = 1.5); now the nave is open up to the wall or a rib's corner.
            expect(d).toBeGreaterThan(0.3);
            expect(d).toBeLessThanOrEqual(wall + 1e-12);
        }
    });

    // Window midway between two ribs on the flat side facet at angle 0 (x = radius, the facet's center).
    it('cuts the window recess open, then closes behind its depth and beside it', () => {
        const z = 2;
        const radius = 3.2;
        // On the wall surface at the window's center the stone is gone: a positive open distance.
        const inRecess = part(radius + 0.1, 0, z, 1);
        expect(inRecess.wall).toBeGreaterThan(0);
        expect(sceneDistanceUncleared({ x: radius + 0.1, y: 0, z }, 1, 1, 0, octInputs)).toBeGreaterThan(0);
        // The same point in variant 0 is inside stone.
        expect(part(radius + 0.1, 0, z, 0).wall).toBeLessThan(0);
        // Past the recess depth the stone is solid again.
        expect(part(radius + WINDOW_DEPTH + 0.2, 0, z, 1).wall).toBeLessThan(0);
        // Beside the slot (further than its half width along z) the wall is plain stone.
        expect(part(radius + 0.1, 0, z + WINDOW_HALF_WIDTH + 0.2, 1).wall).toBeLessThan(0);
        // Beyond its length around the facet the wall is plain stone too.
        expect(part(radius + 0.1, WINDOW_HALF_LENGTH + 0.2, z, 1).wall).toBeLessThan(0);
    });

    it('sizes the window as a lens of the configured width and length', () => {
        expect(WINDOW_ARC_RADIUS - WINDOW_ARC_OFFSET).toBeCloseTo(WINDOW_HALF_WIDTH, 12);
        expect(Math.sqrt(WINDOW_ARC_RADIUS ** 2 - WINDOW_ARC_OFFSET ** 2)).toBeCloseTo(WINDOW_HALF_LENGTH, 12);
    });

    it('never lets a window reduce the open distance inside the wall radius', () => {
        let checked = 0;
        let moved = 0;
        for (const extreme of EXTREMES) {
            for (let i = 0; i < 3000; i++) {
                const input = inputs({ ...extreme, ribTravel: (i % 7) * 0.6 });
                const radius = 3.2 + input.wallHeave;
                const height = 3 + input.vaultHeave;
                const r = 4.2 * ((i * 0.6180339) % 1);
                const angle = i * 2.399963;
                const x = r * Math.cos(angle);
                const y = r * Math.sin(angle);
                const z = (i * 0.37) % 9;
                const withWindows = variantParts(x, y, z, glslCell(z, input), 1, input).wall;
                const plain = (radius - oct(x, (y * radius) / height)) * 0.7;
                if (plain > 0) {
                    expect(withWindows).toBeGreaterThanOrEqual(plain);
                    checked++;
                    if (withWindows > plain) moved++;
                } else if (withWindows > plain) {
                    moved++;
                }
            }
        }
        expect(checked).toBeGreaterThan(1000);
        // The test bites: windows do change the distance, just not for the worse.
        expect(moved).toBeGreaterThan(0);
    });

    it('reports surfaceRib 1 on a ring rib, 1 on a helix rib and 0 on a wall facet', () => {
        const input = inputs();
        // On a ring rib's inner face (z = 0 is a cell center) in variants 0, 1 and 2.
        for (const id of [0, 1, 2]) {
            expect(surfaceRib({ x: 3.2 - 0.55, y: 0, z: 0 }, id, id, 0, input)).toBeCloseTo(1, 6);
        }
        // On a helix rib center at z = 1 (not near a ring rib), found as in the golden helix test.
        const z = 1;
        const ringRadius = 3.2 - HELIX_RIB_INSET;
        const angle = HELIX_PITCH * z;
        const k = ringRadius / oct(ringRadius * Math.cos(angle), ringRadius * Math.sin(angle) * (3.2 / 3));
        const onHelix = { x: ringRadius * Math.cos(angle) * k, y: ringRadius * Math.sin(angle) * k, z };
        expect(surfaceRib(onHelix, 0, 0, 0, input)).toBeCloseTo(1, 6);
        // On the wall midway between two ribs, off the helix, in every variant.
        for (const id of [1, 2]) {
            expect(surfaceRib({ x: 3.2, y: 0.4, z: 2 }, id, id, 0, input)).toBe(0);
        }
        expect(surfaceRib({ x: 0.3, y: -3, z: 1 }, 1, 1, 0, input)).toBe(0);
        // The blend crossfades the two.
        const mixed = surfaceRib({ x: 3.2 - 0.55, y: 0, z: 0 }, 0, 1, 0.5, input);
        expect(mixed).toBeCloseTo(1, 6);
        const half = surfaceRib({ x: 3.2, y: 0.4, z: 2 }, 0, 1, 0.5, input);
        expect(half).toBeGreaterThanOrEqual(0);
        expect(half).toBeLessThanOrEqual(1);
    });

    // The gradient of the new parts. The wall (ellipse scaling radius / height times 0.7) is the only term that goes
    // above 1, by the same margin in every variant, at the extreme where the wall is pushed out and the vault is not.
    it('keeps the wall and rib terms at or below 1 (plus the ellipse scaling at the one extreme that has it)', () => {
        const h = 1e-4;
        for (const extreme of EXTREMES) {
            for (const id of [0, 1, 2]) {
                for (const key of ['wall', 'rib'] as const) {
                    const input = inputs({ ...extreme, ribTravel: 0.9 });
                    const radius = 3.2 + input.wallHeave;
                    const f = (x: number, y: number, z: number) =>
                        variantParts(x, y, z, glslCell(z, input), id, input)[key];
                    let worst = 0;
                    for (let ri = 0; ri <= 20; ri++) {
                        for (let ai = 0; ai < 60; ai++) {
                            for (let zi = 0; zi < 24; zi++) {
                                const r = ((radius + 0.5) * (ri + 0.013)) / 20;
                                const a = ((ai + 0.37) / 60) * TWO_PI;
                                const z = ((zi + 0.21) / 24) * 2 * RIB_SPACING;
                                const x = r * Math.cos(a);
                                const y = r * Math.sin(a);
                                const gx = (f(x + h, y, z) - f(x - h, y, z)) / (2 * h);
                                const gy = (f(x, y + h, z) - f(x, y - h, z)) / (2 * h);
                                const gz = (f(x, y, z + h) - f(x, y, z - h)) / (2 * h);
                                worst = Math.max(worst, Math.hypot(gx, gy, gz));
                            }
                        }
                    }
                    const ellipse = (0.7 * radius) / (3 + input.vaultHeave);
                    expect(worst).toBeLessThanOrEqual(Math.max(1, ellipse) + 1e-3);
                }
            }
        }
    });

    it('stays continuous across the angle wrap at -x for every variant', () => {
        for (const id of [0, 1, 2]) {
            for (const z of [0.3, 1.7, 2, 3.1]) {
                for (const r of [1.5, 2.8, 3.2]) {
                    const above = variantParts(-r, 1e-7, z, glslCell(z, octInputs), id, octInputs);
                    const below = variantParts(-r, -1e-7, z, glslCell(z, octInputs), id, octInputs);
                    expect(Math.abs(above.wall - below.wall)).toBeLessThan(1e-5);
                    expect(Math.abs(above.rib - below.rib)).toBeLessThan(1e-5);
                }
            }
        }
    });
});
