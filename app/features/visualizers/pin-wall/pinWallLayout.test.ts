import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PIN_WALL_FULL_CAP, PIN_WALL_LOW_CAP } from './pinWallBudget';
import {
    BACKING_OFFSET,
    CAMERA_DISTANCE,
    CAMERA_FAR,
    CAMERA_FOV,
    CAMERA_NEAR,
    DEPTH_DEFAULT,
    DEPTH_MAX,
    DEPTH_MIN,
    LOW_TIER_PITCH_SCALE,
    PIN_LENGTH,
    PIN_PITCH,
    REACH,
} from './pinWallConfig';
import { pinGridFromLayout, remapSprings } from './pinWallField';
import { backingVertices, buildQuadrants, copyLayout, fitWall, setDepth, wedgeFor } from './pinWallLayout';
import {
    WEDGE_BOTTOM,
    WEDGE_LEFT,
    WEDGE_RIGHT,
    WEDGE_TOP,
    type PinLayout,
    type WallExtent,
    type WallView,
} from './pinWallTypes';

const ASPECTS: [string, number][] = [
    ['16:9', 16 / 9],
    ['21:9', 21 / 9],
    ['4:3', 4 / 3],
    ['9:16', 9 / 16],
];
const DEPTHS = [DEPTH_MIN, DEPTH_DEFAULT, DEPTH_MAX];

function viewFor(pitch: number): WallView {
    return { fovDeg: CAMERA_FOV, distance: CAMERA_DISTANCE, backingOffset: BACKING_OFFSET, pitch };
}

function build(aspect: number, pitch = PIN_PITCH, cap = PIN_WALL_FULL_CAP, previous?: PinLayout): PinLayout {
    const extent = fitWall(viewFor(pitch), aspect);
    return buildQuadrants({ extent, pitch, cap, capacity: PIN_WALL_FULL_CAP }, previous);
}

function placed(aspect: number, depth: number, pitch = PIN_PITCH, cap = PIN_WALL_FULL_CAP) {
    const layout = build(aspect, pitch, cap);
    const matrices = new Float32Array(layout.capacity * 16);
    setDepth(layout, depth, matrices);
    return { layout, matrices };
}

function tip(layout: PinLayout, i: number, height: number, relief: number, out: number[]): number[] {
    const e = height * REACH * relief * layout.seam[i];
    for (let a = 0; a < 3; a++) out[a] = layout.base[i * 3 + a] + layout.normal[i * 3 + a] * e;
    return out;
}

describe('fitWall', () => {
    it('follows the contract formula and ignores Depth', () => {
        const t = Math.tan((CAMERA_FOV * Math.PI) / 360);
        const extent = fitWall(viewFor(0.55), 2);
        expect(extent.halfHeight).toBeCloseTo((CAMERA_DISTANCE + BACKING_OFFSET) * t + 0.55);
        expect(extent.halfWidth).toBeCloseTo((CAMERA_DISTANCE + BACKING_OFFSET) * t * 2 + 0.55);
    });

    describe.each(ASPECTS)('the backing plates cover the view at %s', (_name, aspect) => {
        it.each(DEPTHS)('at depth %s', (depth) => {
            const extent = fitWall(viewFor(PIN_PITCH), aspect);
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute(
                'position',
                new THREE.BufferAttribute(backingVertices(extent, depth, new Float32Array(36)), 3),
            );
            const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
            const camera = new THREE.PerspectiveCamera(CAMERA_FOV, aspect, CAMERA_NEAR, CAMERA_FAR);
            camera.position.set(0, 0, CAMERA_DISTANCE);
            camera.lookAt(0, 0, 0);
            camera.updateMatrixWorld(true);
            mesh.updateMatrixWorld(true);
            const raycaster = new THREE.Raycaster();
            const ndc = [
                [-1, -1],
                [1, -1],
                [-1, 1],
                [1, 1],
                [0, 1],
                [0, -1],
                [1, 0],
                [-1, 0],
                [0, 0],
            ];
            for (const [x, y] of ndc) {
                raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
                expect(raycaster.intersectObject(mesh).length, `ndc ${x},${y}`).toBeGreaterThan(0);
            }
            geometry.dispose();
        });
    });
});

describe('wedgeFor', () => {
    it('picks the wedge a point lies in and gives ties to top or bottom', () => {
        expect(wedgeFor(0, 5, 10, 5)).toBe(WEDGE_TOP);
        expect(wedgeFor(0, -5, 10, 5)).toBe(WEDGE_BOTTOM);
        expect(wedgeFor(8, 1, 10, 5)).toBe(WEDGE_RIGHT);
        expect(wedgeFor(-8, 1, 10, 5)).toBe(WEDGE_LEFT);
        expect(wedgeFor(5, 2.5, 10, 5)).toBe(WEDGE_TOP);
        expect(wedgeFor(5, -2.5, 10, 5)).toBe(WEDGE_BOTTOM);
    });
});

describe('buildQuadrants', () => {
    it('centers an odd lattice, skips the diagonals and owns every pin once', () => {
        const layout = build(16 / 9);
        const { halfWidth, halfHeight } = layout.extent;
        expect(layout.cols % 2).toBe(1);
        expect(layout.rows % 2).toBe(1);
        expect(layout.cols).toBe(2 * Math.ceil(halfWidth / layout.pitch) + 1);
        const length = Math.hypot(halfWidth, halfHeight);
        const seen = new Set<number>();
        for (let i = 0; i < layout.count; i++) {
            const x = layout.flatX[i];
            const y = layout.flatY[i];
            expect(Math.abs(x * halfHeight - y * halfWidth) / length).toBeGreaterThanOrEqual(layout.pinRadius);
            expect(Math.abs(x * halfHeight + y * halfWidth) / length).toBeGreaterThanOrEqual(layout.pinRadius);
            // Exactly one wedge's region contains the pin, and it is the one recorded.
            const a = Math.abs(x) / halfWidth;
            const b = Math.abs(y) / halfHeight;
            expect(a).not.toBeCloseTo(b, 6);
            const expected = b > a ? (y > 0 ? WEDGE_TOP : WEDGE_BOTTOM) : x > 0 ? WEDGE_RIGHT : WEDGE_LEFT;
            expect(layout.wedge[i]).toBe(expected);
            expect(seen.has(layout.cell[i])).toBe(false);
            seen.add(layout.cell[i]);
            const col = layout.cell[i] % layout.cols;
            const row = Math.floor(layout.cell[i] / layout.cols);
            expect(x).toBeCloseTo((col - (layout.cols - 1) / 2) * layout.pitch, 4);
            expect(y).toBeCloseTo(((layout.rows - 1) / 2 - row) * layout.pitch, 4);
        }
        expect(layout.pinRadius).toBeCloseTo(0.34 * layout.pitch);
        expect(seen.size).toBe(layout.count);
    });

    it('lands the full-tier 16:9 count between 6500 and 6900', () => {
        const count = build(16 / 9).count;
        expect(count).toBeGreaterThanOrEqual(6500);
        expect(count).toBeLessThanOrEqual(6900);
    });

    it('widens the pitch by sqrt(count / cap) until the count fits the cap', () => {
        const uncapped = build(16 / 9, PIN_PITCH, Infinity);
        const capped = build(16 / 9, PIN_PITCH, 1000);
        expect(capped.count).toBeLessThanOrEqual(1000);
        expect(capped.pitch).toBeGreaterThan(uncapped.pitch);
        expect(capped.pinRadius).toBeCloseTo(0.34 * capped.pitch);
        // Not thinned far below the cap: the widening is only as much as the count asks for.
        expect(capped.count).toBeGreaterThan(600);
    });

    it('applies the low tier pitch scale, which keeps fewer pins', () => {
        const full = build(16 / 9);
        const low = build(16 / 9, PIN_PITCH * LOW_TIER_PITCH_SCALE, PIN_WALL_LOW_CAP);
        expect(low.pitch).toBeCloseTo(PIN_PITCH * LOW_TIER_PITCH_SCALE);
        expect(low.count).toBeLessThan(full.count * 0.6);
        expect(low.count).toBeLessThanOrEqual(PIN_WALL_LOW_CAP);
    });

    it('reuses the arrays of a previous layout with the same capacity', () => {
        const first = build(16 / 9);
        const second = build(4 / 3, PIN_PITCH, PIN_WALL_FULL_CAP, first);
        expect(second.flatX).toBe(first.flatX);
        expect(second.base).toBe(first.base);
        const other = buildQuadrants({ extent: second.extent, pitch: PIN_PITCH, cap: 100, capacity: 200 }, first);
        expect(other.flatX).not.toBe(first.flatX);
        expect(other.flatX.length).toBe(200);
    });
});

describe('setDepth', () => {
    it('keeps the apexes together and the wedges meeting on the diagonals', () => {
        for (const depth of DEPTHS) {
            const { halfWidth, halfHeight } = fitWall(viewFor(PIN_PITCH), 16 / 9);
            // Each wedge's plane z at a point; the four agree at the apex and along the diagonal toward each corner.
            const top = (_x: number, y: number) => depth * (y / halfHeight - 1);
            const bottom = (_x: number, y: number) => depth * (-y / halfHeight - 1);
            const right = (x: number, _y: number) => depth * (x / halfWidth - 1);
            const left = (x: number, _y: number) => depth * (-x / halfWidth - 1);
            for (const f of [top, bottom, right, left]) expect(f(0, 0)).toBeCloseTo(-depth);
            for (const t of [0.25, 0.6, 1]) {
                const x = halfWidth * t;
                const y = halfHeight * t;
                expect(top(x, y)).toBeCloseTo(right(x, y));
                expect(top(-x, y)).toBeCloseTo(left(-x, y));
                expect(bottom(x, -y)).toBeCloseTo(right(x, -y));
                expect(bottom(-x, -y)).toBeCloseTo(left(-x, -y));
            }
        }
    });

    it.each(ASPECTS)(
        'puts every wedge plane setDepth wrote through one apex at (0, 0, -depth) at %s',
        (_name, aspect) => {
            for (const depth of DEPTHS) {
                const { layout } = placed(aspect, depth);
                const seen = new Set<number>();
                for (let i = 0; i < layout.count; i++) {
                    const o = i * 3;
                    const [bx, by, bz] = [layout.base[o], layout.base[o + 1], layout.base[o + 2]];
                    const [nx, ny, nz] = [layout.normal[o], layout.normal[o + 1], layout.normal[o + 2]];
                    // Where the pin's own plane (through its base, along its normal) crosses the camera's axis.
                    const apexZ = bz + (nx * bx + ny * by) / nz;
                    expect(apexZ).toBeCloseTo(-depth, 4);
                    seen.add(layout.wedge[i]);
                }
                expect([...seen].sort()).toEqual([WEDGE_TOP, WEDGE_RIGHT, WEDGE_BOTTOM, WEDGE_LEFT]);
            }
        },
    );

    it('lifts each pin onto its wedge, with a unit normal toward the camera and a matching matrix', () => {
        const { layout, matrices } = placed(16 / 9, DEPTH_DEFAULT);
        const { halfWidth, halfHeight } = layout.extent;
        const v = new THREE.Vector3();
        const matrix = new THREE.Matrix4();
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        for (let i = 0; i < layout.count; i += 37) {
            const x = layout.flatX[i];
            const y = layout.flatY[i];
            const w = layout.wedge[i];
            const expectedZ =
                w === WEDGE_TOP
                    ? DEPTH_DEFAULT * (y / halfHeight - 1)
                    : w === WEDGE_BOTTOM
                      ? DEPTH_DEFAULT * (-y / halfHeight - 1)
                      : w === WEDGE_RIGHT
                        ? DEPTH_DEFAULT * (x / halfWidth - 1)
                        : DEPTH_DEFAULT * (-x / halfWidth - 1);
            expect(layout.base[i * 3 + 2]).toBeCloseTo(expectedZ, 4);
            v.fromArray(layout.normal, i * 3);
            expect(v.length()).toBeCloseTo(1, 5);
            expect(v.z).toBeGreaterThan(0);
            // The normal is perpendicular to the plane: moving along the plane's gradient changes z by its slope.
            matrix.fromArray(matrices, i * 16).decompose(pos, quat, scale);
            expect(pos.toArray()).toEqual([...layout.base.slice(i * 3, i * 3 + 3)]);
            expect(scale.x).toBeCloseTo(layout.pinRadius, 5);
            expect(scale.y).toBeCloseTo(layout.pinRadius, 5);
            expect(scale.z).toBeCloseTo(1, 5);
            const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
            expect(axis.distanceTo(v)).toBeLessThan(1e-5);
        }
        // The top wedge's normal is (0, -depth / halfHeight, 1) normalized.
        const top = layout.wedge.indexOf(WEDGE_TOP);
        const n = new THREE.Vector3(0, -DEPTH_DEFAULT / halfHeight, 1).normalize();
        expect(layout.normal[top * 3 + 1]).toBeCloseTo(n.y, 5);
        expect(layout.depth).toBe(DEPTH_DEFAULT);
    });

    it('leaves the flat pin set untouched across a depth change', () => {
        const layout = build(16 / 9);
        const matrices = new Float32Array(layout.capacity * 16);
        setDepth(layout, DEPTH_MIN, matrices);
        const count = layout.count;
        const x = layout.flatX.slice();
        const y = layout.flatY.slice();
        const wedge = layout.wedge.slice();
        const cell = layout.cell.slice();
        setDepth(layout, DEPTH_MAX, matrices);
        expect(layout.count).toBe(count);
        expect(layout.flatX).toEqual(x);
        expect(layout.flatY).toEqual(y);
        expect(layout.wedge).toEqual(wedge);
        expect(layout.cell).toEqual(cell);
        expect(layout.depth).toBe(DEPTH_MAX);
    });

    it('gives a flat wall (depth 0) full reach everywhere along a straight-on normal', () => {
        const { layout } = placed(16 / 9, 0);
        for (let i = 0; i < layout.count; i += 50) {
            expect(layout.normal[i * 3 + 2]).toBeCloseTo(1, 6);
            expect(layout.seam[i]).toBe(1);
        }
    });

    it('clamps the share of a pin that cannot move without crossing a diagonal to 0', () => {
        // One pin placed by hand inside the skip band's edge case: its distance equals the radius exactly.
        const layout = build(16 / 9);
        const matrices = new Float32Array(layout.capacity * 16);
        layout.flatX[0] = layout.extent.halfWidth * 0.5 + 0.0;
        layout.flatY[0] = layout.extent.halfHeight * 0.5 - layout.pinRadius * 0.1;
        layout.wedge[0] = wedgeFor(layout.flatX[0], layout.flatY[0], layout.extent.halfWidth, layout.extent.halfHeight);
        setDepth(layout, DEPTH_MAX, matrices);
        expect(layout.seam[0]).toBe(0);
    });

    it('lets a fully extended corner pin move at least 6 px on screen at the default depth, 1920x1080', () => {
        const { layout } = placed(16 / 9, DEPTH_DEFAULT);
        const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 16 / 9, CAMERA_NEAR, CAMERA_FAR);
        camera.position.set(0, 0, CAMERA_DISTANCE);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld(true);
        camera.updateProjectionMatrix();
        // The pin nearest each rim corner: the least favorable pins, since seams and the tilt bite hardest there.
        const { halfWidth, halfHeight } = layout.extent;
        const p = new THREE.Vector3();
        const q = new THREE.Vector3();
        const t: number[] = [0, 0, 0];
        let worst = Infinity;
        for (const [sx, sy] of [
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
        ]) {
            let best = -1;
            let bestD = Infinity;
            for (let i = 0; i < layout.count; i++) {
                const d = Math.hypot(layout.flatX[i] - sx * halfWidth, layout.flatY[i] - sy * halfHeight);
                if (d < bestD) {
                    bestD = d;
                    best = i;
                }
            }
            p.fromArray(layout.base, best * 3).project(camera);
            tip(layout, best, 1, 1, t);
            q.set(t[0], t[1], t[2]).project(camera);
            const px = Math.hypot(((q.x - p.x) * 1920) / 2, ((q.y - p.y) * 1080) / 2);
            worst = Math.min(worst, px);
        }
        expect(worst).toBeGreaterThanOrEqual(6);
    });
});

// Full extension of every pin must never bring tips of different wedges closer than one pin diameter.
describe('tip separation across the seams', () => {
    describe.each([
        ['16:9', 16 / 9],
        ['9:16', 9 / 16],
    ])('at %s, full tier', (_name, aspect) => {
        it.each(DEPTHS)('at depth %s', (depth) => {
            const { layout } = placed(aspect, depth);
            const near = layout.pitch * 6 + REACH * 2;
            const { halfWidth, halfHeight } = layout.extent;
            const length = Math.hypot(halfWidth, halfHeight);
            // Pins close to a diagonal or the apex are the only ones that can meet a pin of another wedge.
            const candidates: number[] = [];
            for (let i = 0; i < layout.count; i++) {
                const x = layout.flatX[i];
                const y = layout.flatY[i];
                const d = Math.min(
                    Math.abs(x * halfHeight - y * halfWidth) / length,
                    Math.abs(x * halfHeight + y * halfWidth) / length,
                );
                if (d < near) candidates.push(i);
            }
            const tips = new Float64Array(candidates.length * 3);
            const scratch: number[] = [0, 0, 0];
            candidates.forEach((i, k) => {
                tip(layout, i, 1, 1, scratch);
                tips.set(scratch, k * 3);
            });
            let closest = Infinity;
            for (let a = 0; a < candidates.length; a++) {
                for (let b = a + 1; b < candidates.length; b++) {
                    if (layout.wedge[candidates[a]] === layout.wedge[candidates[b]]) continue;
                    const d = Math.hypot(
                        tips[a * 3] - tips[b * 3],
                        tips[a * 3 + 1] - tips[b * 3 + 1],
                        tips[a * 3 + 2] - tips[b * 3 + 2],
                    );
                    if (d < closest) closest = d;
                }
            }
            expect(candidates.length).toBeGreaterThan(100);
            // A hair of float32 slack.
            expect(closest).toBeGreaterThanOrEqual(2 * layout.pinRadius - 1e-4);
        });
    });
});

describe('pinGridFromLayout and remapSprings', () => {
    it('fills a grid in wall units with the live count', () => {
        const layout = build(16 / 9);
        const grid = pinGridFromLayout(layout);
        expect(grid.count).toBe(layout.count);
        expect(grid.x.length).toBe(layout.capacity);
        expect(grid.aspect).toBeCloseTo(layout.extent.halfWidth / layout.extent.halfHeight);
        expect(grid.y[0]).toBeCloseTo(layout.flatY[0] / layout.extent.halfHeight);
        expect(grid.x[5]).toBeCloseTo(layout.flatX[5] / layout.extent.halfHeight);
        expect(grid.r[5]).toBeCloseTo(Math.hypot(grid.x[5], grid.y[5]));
        const again = pinGridFromLayout(build(4 / 3), grid);
        expect(again).toBe(grid);
        expect(again.cols).toBeGreaterThan(0);
        // A smaller layout still fits the grid's arrays, so it is reused and only its live count shrinks.
        const small: PinLayout = buildQuadrants({ extent: layout.extent, pitch: 4, cap: 50, capacity: 50 });
        const shrunk = pinGridFromLayout(small, grid);
        expect(shrunk).toBe(grid);
        expect(shrunk.count).toBe(small.count);
        // A layout with a larger capacity than the grid's arrays gets a new grid.
        const large: PinLayout = buildQuadrants({
            extent: layout.extent,
            pitch: 4,
            cap: 50,
            capacity: grid.x.length + 1,
        });
        const grown = pinGridFromLayout(large, grid);
        expect(grown).not.toBe(grid);
        expect(grown.x.length).toBe(large.capacity);
    });

    function heightsOf(layout: PinLayout, fn: (x: number, y: number) => number) {
        const h = new Float32Array(layout.capacity);
        const v = new Float32Array(layout.capacity);
        for (let i = 0; i < layout.count; i++) {
            h[i] = fn(layout.flatX[i], layout.flatY[i]);
            v[i] = -h[i];
        }
        return { h, v };
    }

    it('takes the same cell when the lattice is unchanged, and 0 for a new pin', () => {
        const old = build(16 / 9);
        const { h, v } = heightsOf(old, (x, y) => (Math.sin(x * 3 + y) + 1) / 2);
        const snapshot = copyLayout(old);
        const next = build(16 / 9, PIN_PITCH, PIN_WALL_FULL_CAP, old);
        const nh = new Float32Array(next.capacity).fill(9);
        const nv = new Float32Array(next.capacity).fill(9);
        remapSprings(snapshot, h, v, next, nh, nv);
        for (let i = 0; i < next.count; i++) {
            expect(nh[i]).toBeCloseTo(h[i]);
            expect(nv[i]).toBeCloseTo(v[i]);
        }
        // Dropping one old pin leaves its cell empty, so the pin that now lands there starts at rest.
        const fewer = copyLayout(snapshot);
        fewer.count = snapshot.count - 1;
        remapSprings(fewer, h, v, next, nh, nv);
        expect(nh[next.count - 1]).toBe(0);
        expect(nv[next.count - 1]).toBe(0);
    });

    it('takes the nearest old pin by normalized xy after an aspect change', () => {
        const old = build(16 / 9);
        // A smooth ramp across the wall in normalized units, so the nearest old pin has nearly the same height.
        const ramp = (x: number) => 0.5 + 0.4 * (x / old.extent.halfHeight / 2.5);
        const { h, v } = heightsOf(old, ramp);
        const snapshot = copyLayout(old);
        const next = build(21 / 9, PIN_PITCH, PIN_WALL_FULL_CAP, old);
        const nh = new Float32Array(next.capacity);
        const nv = new Float32Array(next.capacity);
        remapSprings(snapshot, h, v, next, nh, nv);
        let matched = 0;
        for (let i = 0; i < next.count; i++) {
            const x = next.flatX[i];
            if (Math.abs(x) < snapshot.extent.halfWidth - 2) {
                expect(Math.abs(nh[i] - ramp(x))).toBeLessThan(0.1);
                matched++;
            }
        }
        expect(matched).toBeGreaterThan(1000);
        // Pins far outside the old wall find no old pin within a cell and start at 0.
        let fresh = 0;
        for (let i = 0; i < next.count; i++) if (nh[i] === 0 && nv[i] === 0) fresh++;
        expect(fresh).toBeGreaterThan(0);
    });

    it('also maps a pitch change through the old cells', () => {
        const old = build(16 / 9);
        const { h, v } = heightsOf(old, () => 0.7);
        const snapshot = copyLayout(old);
        const next = build(16 / 9, PIN_PITCH * LOW_TIER_PITCH_SCALE, PIN_WALL_LOW_CAP, old);
        const nh = new Float32Array(next.capacity);
        const nv = new Float32Array(next.capacity);
        remapSprings(snapshot, h, v, next, nh, nv);
        expect(nh[0]).toBeCloseTo(0.7);
        expect(nv[0]).toBeCloseTo(-0.7);
    });
});

describe('pin length', () => {
    it.each(ASPECTS)('runs a fully extended pin back through its plate at every depth at %s', (_name, aspect) => {
        for (const depth of DEPTHS) {
            const { layout } = placed(aspect, depth);
            const out = [0, 0, 0];
            for (let i = 0; i < layout.count; i++) {
                const o = i * 3;
                const [nx, ny, nz] = [layout.normal[o], layout.normal[o + 1], layout.normal[o + 2]];
                // The pin's back end at full height and Relief 1, and how far it sits in front of the plate's plane (the
                // wedge plane through the resting tip, moved back by BACKING_OFFSET in z), along the normal.
                tip(layout, i, 1, 1, out);
                const back = [out[0] - nx * PIN_LENGTH, out[1] - ny * PIN_LENGTH, out[2] - nz * PIN_LENGTH];
                const plate = [layout.base[o], layout.base[o + 1], layout.base[o + 2] - BACKING_OFFSET];
                const inFront = (back[0] - plate[0]) * nx + (back[1] - plate[1]) * ny + (back[2] - plate[2]) * nz;
                expect(inFront).toBeLessThan(0);
            }
        }
    });
});

describe('backingVertices', () => {
    it('writes four triangles that share the apex and the rim corners', () => {
        const extent: WallExtent = { halfWidth: 10, halfHeight: 5 };
        const out = backingVertices(extent, 4, new Float32Array(36));
        for (let tri = 0; tri < 4; tri++) {
            expect([...out.slice(tri * 9, tri * 9 + 3)]).toEqual([0, 0, -4 - BACKING_OFFSET]);
            for (let c = 1; c < 3; c++) {
                expect(out[tri * 9 + c * 3 + 2]).toBe(-BACKING_OFFSET);
            }
        }
    });

    it('winds every plate to face the camera at every depth', () => {
        const extent: WallExtent = { halfWidth: 10, halfHeight: 5 };
        const out = new Float32Array(36);
        const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
        for (const depth of DEPTHS) {
            backingVertices(extent, depth, out);
            for (let tri = 0; tri < 4; tri++) {
                a.fromArray(out, tri * 9);
                b.fromArray(out, tri * 9 + 3);
                c.fromArray(out, tri * 9 + 6);
                // The counter-clockwise face normal, which three.js treats as the front.
                const normal = b.sub(a).cross(c.sub(a));
                expect(normal.z).toBeGreaterThan(0);
            }
        }
    });
});
