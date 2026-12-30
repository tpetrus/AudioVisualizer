import { describe, expect, it } from 'vitest';
import { AlleyChoirPaint, alleyChoirNormals, alleyChoirOutline } from './alleyChoirPaint';
import { alleyChoirScruff } from './alleyChoirShapes';

const SQUARE = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
];

function area(points: readonly { x: number; y: number }[]) {
    let sum = 0;
    for (let i = 0; i < points.length; i++) {
        const b = points[(i + 1) % points.length];
        sum += points[i].x * b.y - b.x * points[i].y;
    }
    return sum / 2;
}

describe('alleyChoirOutline', () => {
    it('drops repeated and closing points and turns the outline counterclockwise', () => {
        const messy = [...SQUARE].reverse();
        const outline = alleyChoirOutline([messy[0], ...messy, messy[0]]);
        expect(outline).toHaveLength(4);
        expect(area(outline)).toBeCloseTo(1);
    });
});

describe('alleyChoirNormals', () => {
    it('points outward with a miter that keeps the offset width', () => {
        const [corner] = alleyChoirNormals(SQUARE);
        expect(corner.x).toBeCloseTo(-1);
        expect(corner.y).toBeCloseTo(-1);
    });

    it('stays finite and limited where an outline folds back on itself', () => {
        const spike = alleyChoirNormals([
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 0.5, y: 0 },
        ]);
        for (const normal of spike) expect(Math.hypot(normal.x, normal.y)).toBeLessThanOrEqual(2.21);
    });
});

describe('AlleyChoirPaint', () => {
    it('surrounds a fill with a strip that fades to nothing', () => {
        const geometry = new AlleyChoirPaint().fill(SQUARE, 0xffffff, 1, 0.1).build();
        const colors = geometry.getAttribute('color');
        expect(colors.itemSize).toBe(4);
        const alphas = Array.from({ length: colors.count }, (_, i) => colors.getW(i));
        expect(Math.min(...alphas)).toBe(0);
        expect(Math.max(...alphas)).toBe(1);
        geometry.computeBoundingBox();
        expect(geometry.boundingBox!.min.x).toBeCloseTo(-0.1);
        expect(geometry.boundingBox!.max.x).toBeCloseTo(1.1);
    });

    it('lights the rim more on the side that faces the light', () => {
        const geometry = new AlleyChoirPaint().rim(SQUARE, 0xffffff, 0.1, { x: 0.5, y: 10 }, 1).build();
        const positions = geometry.getAttribute('position');
        const colors = geometry.getAttribute('color');
        let top = 0;
        let bottom = 0;
        for (let i = 0; i < positions.count; i++) {
            if (positions.getY(i) >= 1) top = Math.max(top, colors.getW(i));
            if (positions.getY(i) <= 0) bottom = Math.max(bottom, colors.getW(i));
        }
        expect(top).toBeGreaterThan(bottom);
    });

    it('keeps a stroke of one repeated point finite', () => {
        const geometry = new AlleyChoirPaint().stroke([SQUARE[0], SQUARE[0]], 0xffffff, 0.1).build();
        expect(Array.from(geometry.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    });
});

describe('alleyChoirScruff', () => {
    it('adds tufts outside the outline only where allowed, skipping repeated points', () => {
        const doubled = SQUARE.flatMap((p) => [p, p]);
        const tufted = alleyChoirScruff(doubled, 0.1, () => true);
        expect(tufted.length).toBeGreaterThan(doubled.length);
        expect(area(tufted)).toBeGreaterThan(1);
        expect(alleyChoirScruff(doubled, 0.1, () => false)).toHaveLength(doubled.length);
    });
});
