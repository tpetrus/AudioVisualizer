import * as THREE from 'three';
import type { AlleyChoirPoint } from './alleyChoirPaint';

// Outlines of the cat parts.

export function alleyChoirEllipse(cx: number, cy: number, rx: number, ry: number, count: number): AlleyChoirPoint[] {
    const out: AlleyChoirPoint[] = [];
    for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        out.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
    }
    return out;
}

// A shape that is the same left and right: `half` lists cubic curves (six numbers each) from `start` on the middle line
// up the right side to the middle line again.
function mirrored(start: number, half: readonly (readonly number[])[], segments: number): AlleyChoirPoint[] {
    const shape = new THREE.Shape();
    shape.moveTo(0, start);
    for (const c of half) shape.bezierCurveTo(c[0], c[1], c[2], c[3], c[4], c[5]);
    const right = shape.getPoints(segments);
    const left = right
        .slice(1, -1)
        .reverse()
        .map((p) => ({ x: -p.x, y: p.y }));
    return [...right, ...left];
}

// The sitting body, its base on y = 0: wide hips, narrowing to the shoulders.
export function alleyChoirBody(width: number, height: number, shoulder: number, segments: number): AlleyChoirPoint[] {
    const w = width / 2;
    return mirrored(
        0,
        [
            [w * 0.7, 0, w * 1.04, height * 0.04, w, height * 0.3],
            [w * 0.97, height * 0.6, shoulder * 1.15, height * 0.72, shoulder, height * 0.92],
            [shoulder * 0.85, height * 1.04, shoulder * 0.4, height * 1.05, 0, height * 1.05],
        ],
        segments,
    );
}

// A head wider than tall with a tuft at each cheek, centered on the origin.
export function alleyChoirHead(rx: number, ry: number, cheek: number, segments: number): AlleyChoirPoint[] {
    return mirrored(
        -ry,
        [
            [rx * 0.45, -ry, rx * 0.72, -ry * 0.88, rx * 0.84, -ry * 0.62],
            [rx * 0.95, -ry * 0.56, rx * cheek, -ry * 0.55, rx * (cheek + 0.04), -ry * 0.5],
            [rx * 1.04, -ry * 0.34, rx * 1.02, -ry * 0.12, rx, ry * 0.1],
            [rx * 0.96, ry * 0.68, rx * 0.55, ry, 0, ry],
        ],
        segments,
    );
}

// One pointed ear with its base centered on the origin, leaning toward +x by `lean`. A torn one has a bite out of its
// outer side.
export function alleyChoirEar(
    width: number,
    height: number,
    lean: number,
    torn: boolean,
    segments: number,
): AlleyChoirPoint[] {
    const w = width / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-w, -height * 0.2);
    shape.bezierCurveTo(-w * 0.9, height * 0.35, lean - w * 0.35, height * 0.82, lean - w * 0.06, height);
    shape.quadraticCurveTo(lean, height * 1.04, lean + w * 0.07, height * 0.99);
    if (torn) {
        shape.lineTo(lean + w * 0.5, height * 0.74);
        shape.lineTo(lean - w * 0.02, height * 0.56);
        shape.lineTo(lean + w * 0.72, height * 0.48);
        shape.quadraticCurveTo(w * 1.1, height * 0.2, w, -height * 0.2);
    } else {
        shape.bezierCurveTo(lean + w * 0.55, height * 0.75, w * 1.05, height * 0.35, w, -height * 0.2);
    }
    return shape.getPoints(segments);
}

// Breaks an outline, symmetric about x = 0 or not, into tufts of fur where `where` allows.
export function alleyChoirScruff(
    points: readonly AlleyChoirPoint[],
    size: number,
    where: (p: AlleyChoirPoint) => boolean,
): AlleyChoirPoint[] {
    const out: AlleyChoirPoint[] = [];
    let travelled = 0;
    for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const next = points[(i + 1) % points.length];
        out.push(p);
        const dx = next.x - p.x;
        const dy = next.y - p.y;
        const length = Math.hypot(dx, dy);
        travelled += length;
        if (travelled < size * 3 || length < 1e-6 || !where(p)) continue;
        travelled = 0;
        // The body and head outlines run counterclockwise, so the right-hand normal points out of the fur.
        out.push({ x: (p.x + next.x) / 2 + (dy * size) / length, y: (p.y + next.y) / 2 - (dx * size) / length });
    }
    return out;
}

// Points on a quadratic curve, for lines such as whiskers and closed eyes.
export function alleyChoirCurve(
    ax: number,
    ay: number,
    cx: number,
    cy: number,
    bx: number,
    by: number,
    count = 12,
): AlleyChoirPoint[] {
    const out: AlleyChoirPoint[] = [];
    for (let i = 0; i <= count; i++) {
        const t = i / count;
        const u = 1 - t;
        out.push({ x: u * u * ax + 2 * u * t * cx + t * t * bx, y: u * u * ay + 2 * u * t * cy + t * t * by });
    }
    return out;
}
