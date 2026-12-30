import * as THREE from 'three';

// Flat shapes with soft edges. The canvas has no antialiasing, so every outline carries a thin strip whose alpha falls
// to 0, and everything is collected into one vertex-colored geometry per movable part.

export interface AlleyChoirPoint {
    readonly x: number;
    readonly y: number;
}

// About one and a half screen pixels at the usual window size.
export const ALLEY_CHOIR_FEATHER = 0.018;
// A miter longer than this many offsets would shoot far out of a sharp ear tip.
const MITER_LIMIT = 2.2;

// Drops repeated points (curve joints and the closing point) and orders the outline counterclockwise.
export function alleyChoirOutline(points: readonly AlleyChoirPoint[]): AlleyChoirPoint[] {
    const out: AlleyChoirPoint[] = [];
    for (const p of points) {
        const last = out.at(-1);
        if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 1e-4) out.push(p);
    }
    const first = out[0];
    const last = out[out.length - 1];
    if (out.length > 1 && Math.hypot(first.x - last.x, first.y - last.y) <= 1e-4) out.pop();
    let area = 0;
    for (let i = 0; i < out.length; i++) {
        const a = out[i];
        const b = out[(i + 1) % out.length];
        area += a.x * b.y - b.x * a.y;
    }
    return area < 0 ? out.reverse() : out;
}

// The outward direction at every vertex of a counterclockwise outline, scaled so an offset along it keeps the width of
// the adjoining edges.
export function alleyChoirNormals(outline: readonly AlleyChoirPoint[]): AlleyChoirPoint[] {
    const count = outline.length;
    return outline.map((p, i) => {
        const before = outline[(i + count - 1) % count];
        const after = outline[(i + 1) % count];
        const inLength = Math.hypot(p.x - before.x, p.y - before.y);
        const outLength = Math.hypot(after.x - p.x, after.y - p.y);
        const ax = (p.y - before.y) / inLength;
        const ay = -(p.x - before.x) / inLength;
        const bx = (after.y - p.y) / outLength;
        const by = -(after.x - p.x) / outLength;
        const length = Math.hypot(ax + bx, ay + by);
        // Two edges that fold back on each other have no bisector.
        if (length < 1e-6) return { x: ax, y: ay };
        const mx = (ax + bx) / length;
        const my = (ay + by) / length;
        const miter = Math.min(MITER_LIMIT, 1 / Math.max(1e-6, mx * ax + my * ay));
        return { x: mx * miter, y: my * miter };
    });
}

function offsetPoint(p: AlleyChoirPoint, normal: AlleyChoirPoint, distance: number): AlleyChoirPoint {
    return { x: p.x + normal.x * distance, y: p.y + normal.y * distance };
}

export class AlleyChoirPaint {
    private readonly positions: number[] = [];
    private readonly colors: number[] = [];
    private readonly color = new THREE.Color();

    // A filled outline with a feathered edge.
    fill(points: readonly AlleyChoirPoint[], color: number, alpha = 1, feather = ALLEY_CHOIR_FEATHER): this {
        const outline = alleyChoirOutline(points);
        const normals = alleyChoirNormals(outline);
        const contour = outline.map((p) => new THREE.Vector2(p.x, p.y));
        for (const face of THREE.ShapeUtils.triangulateShape(contour, [])) {
            for (const index of face) this.vertex(outline[index], color, alpha);
        }
        for (let i = 0; i < outline.length; i++) {
            const j = (i + 1) % outline.length;
            const outerA = offsetPoint(outline[i], normals[i], feather);
            const outerB = offsetPoint(outline[j], normals[j], feather);
            this.quad(color, outline[i], alpha, outerA, 0, outerB, 0, outline[j], alpha);
        }
        return this;
    }

    // A band of light outside an outline, stronger where an edge faces `light`. Drawn behind all the fills of one cat,
    // it only shows around the union of its parts.
    rim(
        points: readonly AlleyChoirPoint[],
        color: number,
        width: number,
        light: AlleyChoirPoint,
        strength: number,
    ): this {
        const outline = alleyChoirOutline(points);
        const normals = alleyChoirNormals(outline);
        const facing = outline.map((p, i) => {
            const dx = light.x - p.x;
            const dy = light.y - p.y;
            const n = normals[i];
            const dot = (n.x * dx + n.y * dy) / (Math.hypot(n.x, n.y) * Math.hypot(dx, dy) || 1);
            return strength * (0.3 + 0.7 * Math.max(0, dot));
        });
        for (let i = 0; i < outline.length; i++) {
            const j = (i + 1) % outline.length;
            const midA = offsetPoint(outline[i], normals[i], width);
            const midB = offsetPoint(outline[j], normals[j], width);
            const outerA = offsetPoint(outline[i], normals[i], width + ALLEY_CHOIR_FEATHER);
            const outerB = offsetPoint(outline[j], normals[j], width + ALLEY_CHOIR_FEATHER);
            this.quad(color, outline[i], facing[i], midA, facing[i], midB, facing[j], outline[j], facing[j]);
            this.quad(color, midA, facing[i], outerA, 0, outerB, 0, midB, facing[j]);
        }
        return this;
    }

    // A thin line with soft sides that narrows to `endWidth`.
    stroke(points: readonly AlleyChoirPoint[], color: number, width: number, endWidth = width, alpha = 1): this {
        const last = points.length - 1;
        const normals = points.map((_, i) => {
            const a = points[Math.max(0, i - 1)];
            const b = points[Math.min(last, i + 1)];
            const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            return { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
        });
        const soft = ALLEY_CHOIR_FEATHER;
        for (let i = 0; i < last; i++) {
            const h = (width + (endWidth - width) * (i / last)) / 2;
            const g = (width + (endWidth - width) * ((i + 1) / last)) / 2;
            const at = (k: number, d: number) => offsetPoint(points[k], normals[k], d);
            this.quad(color, at(i, -h), alpha, at(i, h), alpha, at(i + 1, g), alpha, at(i + 1, -g), alpha);
            this.quad(color, at(i, h), alpha, at(i, h + soft), 0, at(i + 1, g + soft), 0, at(i + 1, g), alpha);
            this.quad(color, at(i, -h - soft), 0, at(i, -h), alpha, at(i + 1, -g), alpha, at(i + 1, -g - soft), 0);
        }
        return this;
    }

    build(): THREE.BufferGeometry {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 4));
        return geometry;
    }

    private vertex(p: AlleyChoirPoint, color: number, alpha: number): void {
        this.color.setHex(color);
        this.positions.push(p.x, p.y, 0);
        this.colors.push(this.color.r, this.color.g, this.color.b, alpha);
    }

    // Two triangles over four corners, each with its own alpha.
    private quad(
        color: number,
        a: AlleyChoirPoint,
        alphaA: number,
        b: AlleyChoirPoint,
        alphaB: number,
        c: AlleyChoirPoint,
        alphaC: number,
        d: AlleyChoirPoint,
        alphaD: number,
    ): void {
        this.vertex(a, color, alphaA);
        this.vertex(b, color, alphaB);
        this.vertex(c, color, alphaC);
        this.vertex(a, color, alphaA);
        this.vertex(c, color, alphaC);
        this.vertex(d, color, alphaD);
    }
}
