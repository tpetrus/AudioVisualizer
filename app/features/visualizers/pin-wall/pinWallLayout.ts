import { BACKING_OFFSET, PIN_RADIUS_RATIO, REACH } from './pinWallConfig';
import {
    WEDGE_BOTTOM,
    WEDGE_LEFT,
    WEDGE_RIGHT,
    WEDGE_TOP,
    type BuildQuadrantsOptions,
    type PinLayout,
    type WallExtent,
    type WallView,
} from './pinWallTypes';

// The wall's geometry (docs/plans/pin-wall/contracts.md, C1 and C2): an inverted pyramid whose rim is the rectangle
// +-halfWidth by +-halfHeight in z = 0 and whose apex is `depth` behind it. Pure functions, no three.js.

// C1: the wall must cover the whole view of the fixed camera. The plates' rim (z = -backingOffset) is the last place a
// frustum ray may still pass outside, because the funnel narrows below it, so the fit uses the view's size there plus
// one pitch of margin. It does not depend on Depth.
export function fitWall(view: WallView, aspect: number): WallExtent {
    const half = (view.distance + view.backingOffset) * Math.tan((view.fovDeg * Math.PI) / 360);
    return { halfWidth: half * aspect + view.pitch, halfHeight: half + view.pitch };
}

// The wedge that owns the flat point (x, y). Ties on a diagonal go to the top or bottom wedge, as in the contract;
// such pins are skipped anyway.
export function wedgeFor(x: number, y: number, halfWidth: number, halfHeight: number): number {
    if (Math.abs(y) / halfHeight >= Math.abs(x) / halfWidth) {
        return y > 0 ? WEDGE_TOP : WEDGE_BOTTOM;
    }
    return x > 0 ? WEDGE_RIGHT : WEDGE_LEFT;
}

// The kept pins of one lattice, returned as a count. With a layout it also writes their flat positions, wedges and
// cells; without one it only counts, so the cap loop can try a pitch without touching any array.
function pickPins(extent: WallExtent, pitch: number, layout: PinLayout | null): number {
    const { halfWidth, halfHeight } = extent;
    const pinRadius = PIN_RADIUS_RATIO * pitch;
    const cols = 2 * Math.ceil(halfWidth / pitch) + 1;
    const rows = 2 * Math.ceil(halfHeight / pitch) + 1;
    const length = Math.hypot(halfWidth, halfHeight);
    let count = 0;
    for (let row = 0; row < rows; row++) {
        const y = ((rows - 1) / 2 - row) * pitch;
        for (let col = 0; col < cols; col++) {
            const x = (col - (cols - 1) / 2) * pitch;
            // The flat perpendicular distance to the two diagonals, the lines through the apex and the rim corners.
            const toRising = Math.abs(x * halfHeight - y * halfWidth) / length;
            const toFalling = Math.abs(x * halfHeight + y * halfWidth) / length;
            if (toRising < pinRadius || toFalling < pinRadius) continue;
            if (layout) {
                layout.flatX[count] = x;
                layout.flatY[count] = y;
                layout.wedge[count] = wedgeFor(x, y, halfWidth, halfHeight);
                layout.cell[count] = row * cols + col;
            }
            count++;
        }
    }
    return count;
}

// C2: picks the pins of one aspect ratio. The lattice is centered with odd sizes, pins on a diagonal are skipped (a
// pin there would straddle two wedges), and a pitch that would keep more than `cap` pins is widened by
// sqrt(count / cap) until it fits. The arrays have `capacity` entries and are reused from `previous` when it has the
// same capacity, so a relayout allocates nothing; that also means `previous`'s per-pin data is overwritten, so
// snapshot it with copyLayout first if remapSprings needs it. Depth is not involved: call setDepth afterwards.
export function buildQuadrants(options: BuildQuadrantsOptions, previous?: PinLayout): PinLayout {
    const { extent, cap, capacity } = options;
    let pitch = options.pitch;
    let count = pickPins(extent, pitch, null);
    while (count > cap) {
        pitch *= Math.sqrt(count / cap);
        count = pickPins(extent, pitch, null);
    }
    const reuse = previous && previous.capacity === capacity ? previous : null;
    const layout: PinLayout = {
        capacity,
        count,
        extent: { halfWidth: extent.halfWidth, halfHeight: extent.halfHeight },
        pitch,
        pinRadius: PIN_RADIUS_RATIO * pitch,
        cols: 2 * Math.ceil(extent.halfWidth / pitch) + 1,
        rows: 2 * Math.ceil(extent.halfHeight / pitch) + 1,
        flatX: reuse?.flatX ?? new Float32Array(capacity),
        flatY: reuse?.flatY ?? new Float32Array(capacity),
        wedge: reuse?.wedge ?? new Uint8Array(capacity),
        cell: reuse?.cell ?? new Int32Array(capacity),
        base: reuse?.base ?? new Float32Array(capacity * 3),
        normal: reuse?.normal ?? new Float32Array(capacity * 3),
        seam: reuse?.seam ?? new Float32Array(capacity),
        depth: 0,
    };
    pickPins(extent, pitch, layout);
    return layout;
}

// An independent copy of the live part of a layout, for remapSprings to read after buildQuadrants reused the arrays.
export function copyLayout(layout: Readonly<PinLayout>): PinLayout {
    const n = layout.count;
    return {
        ...layout,
        extent: { ...layout.extent },
        capacity: n,
        flatX: layout.flatX.slice(0, n),
        flatY: layout.flatY.slice(0, n),
        wedge: layout.wedge.slice(0, n),
        cell: layout.cell.slice(0, n),
        base: layout.base.slice(0, n * 3),
        normal: layout.normal.slice(0, n * 3),
        seam: layout.seam.slice(0, n),
    };
}

// C2: lifts every pin onto its wedge's plane for `depth`, and writes its normal, its seam share and its instance
// matrix (translation `base`, rotation taking +z to the normal, scale (pinRadius, pinRadius, 1)). The pin set and its
// flat positions are untouched. Allocation-free: it runs when the Depth control moves.
export function setDepth(layout: PinLayout, depth: number, matrices: Float32Array): void {
    const { halfWidth, halfHeight } = layout.extent;
    const { pinRadius, flatX, flatY, wedge, base, normal, seam } = layout;
    const length = Math.hypot(halfWidth, halfHeight);
    // The flat unit normals of the two diagonals, (hh, -hw) / L and (hh, hw) / L.
    const nRisingX = halfHeight / length;
    const nRisingY = -halfWidth / length;
    const nFallingX = halfHeight / length;
    const nFallingY = halfWidth / length;
    const tiltTop = depth / halfHeight;
    const tiltSide = depth / halfWidth;
    for (let i = 0; i < layout.count; i++) {
        const x = flatX[i];
        const y = flatY[i];
        let z: number;
        // The plane's gradient (gx, gy) in z, so the normal is (-gx, -gy, 1) normalized.
        let gx = 0;
        let gy = 0;
        switch (wedge[i]) {
            case WEDGE_TOP:
                gy = tiltTop;
                z = depth * (y / halfHeight - 1);
                break;
            case WEDGE_BOTTOM:
                gy = -tiltTop;
                z = depth * (-y / halfHeight - 1);
                break;
            case WEDGE_RIGHT:
                gx = tiltSide;
                z = depth * (x / halfWidth - 1);
                break;
            default:
                gx = -tiltSide;
                z = depth * (-x / halfWidth - 1);
                break;
        }
        const invLength = 1 / Math.hypot(gx, gy, 1);
        const nx = -gx * invLength;
        const ny = -gy * invLength;
        const nz = invLength;
        const o3 = i * 3;
        base[o3] = x;
        base[o3 + 1] = y;
        base[o3 + 2] = z;
        normal[o3] = nx;
        normal[o3 + 1] = ny;
        normal[o3 + 2] = nz;

        // Seam attenuation (K1). `u` points from the pin toward the diagonal, so the signed distance's sign flips it.
        let share = 1;
        const sRising = x * nRisingX + y * nRisingY;
        const sFalling = x * nFallingX + y * nFallingY;
        for (let d = 0; d < 2; d++) {
            const s = d === 0 ? sRising : sFalling;
            const ux = (d === 0 ? nRisingX : nFallingX) * (s > 0 ? -1 : 1);
            const uy = (d === 0 ? nRisingY : nFallingY) * (s > 0 ? -1 : 1);
            const k = Math.max(0, nx * ux + ny * uy);
            if (k > 0) {
                const allowed = (Math.abs(s) - pinRadius) / (REACH * k);
                if (allowed < share) share = allowed;
            }
        }
        seam[i] = share < 0 ? 0 : share;

        // Rotation taking +z to the normal (Rodrigues, with the axis z x n = (-ny, nx, 0) and cosine nz).
        const ax = -ny;
        const ay = nx;
        const f = 1 / (1 + nz);
        const m = i * 16;
        matrices[m] = pinRadius * (1 - ay * ay * f);
        matrices[m + 1] = pinRadius * (ax * ay * f);
        matrices[m + 2] = pinRadius * -ay;
        matrices[m + 3] = 0;
        matrices[m + 4] = pinRadius * (ax * ay * f);
        matrices[m + 5] = pinRadius * (1 - ax * ax * f);
        matrices[m + 6] = pinRadius * ax;
        matrices[m + 7] = 0;
        matrices[m + 8] = ay;
        matrices[m + 9] = -ax;
        matrices[m + 10] = nz;
        matrices[m + 11] = 0;
        matrices[m + 12] = x;
        matrices[m + 13] = y;
        matrices[m + 14] = z;
        matrices[m + 15] = 1;
    }
    layout.depth = depth;
}

// The four backing plates' triangles, 12 vertices (36 floats) written into `out`: the same pyramid as the pins, shifted
// back by BACKING_OFFSET in z, wound to face the camera. The scene builds the plates from this and the tests ray-cast
// against it.
export function backingVertices(extent: WallExtent, depth: number, out: Float32Array): Float32Array {
    const { halfWidth: w, halfHeight: h } = extent;
    const rim = -BACKING_OFFSET;
    const apexZ = -depth - BACKING_OFFSET;
    // Apex, then the two rim corners of each wedge, counter-clockwise seen from +z: top, right, bottom, left.
    out.set([
        ...[0, 0, apexZ, w, h, rim, -w, h, rim],
        ...[0, 0, apexZ, w, -h, rim, w, h, rim],
        ...[0, 0, apexZ, -w, -h, rim, w, -h, rim],
        ...[0, 0, apexZ, -w, h, rim, -w, -h, rim],
    ]);
    return out;
}
