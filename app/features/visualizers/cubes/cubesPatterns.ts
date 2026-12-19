import { FORMATION_COUNT } from '~/features/visualizers/shared/reactions/reactionTypes';
import { COLUMNS_PATTERN } from './patternBlend';

// The grid's patterns, one per formation of the shared set director, so the cubes change shape at the same moments as
// bass-ink. Columns is the grid's own level meter (cubeGrid.ts). Every other pattern gives each cube a distance from the
// center, 0..1 with 1 at the farthest visible cube, and raises it by the level at that distance: a kick's ring therefore
// always travels from the middle to the edge, whatever the pattern.

// x and y are cubes from the center, halfWidth and halfHeight the farthest visible ones.
type DistanceOf = (x: number, y: number, halfWidth: number, halfHeight: number) => number;

const rings: DistanceOf = (x, y, halfWidth, halfHeight) => Math.hypot(x, y) / Math.hypot(halfWidth, halfHeight);
const diamond: DistanceOf = (x, y, halfWidth, halfHeight) => (Math.abs(x) + Math.abs(y)) / (halfWidth + halfHeight);
const rows: DistanceOf = (_x, y, _halfWidth, halfHeight) => Math.abs(y) / halfHeight;

export interface CubesPattern {
    readonly name: string;
    // Undefined for columns, which the grid fills as a meter.
    readonly distance: DistanceOf | undefined;
}

// In the director's formation order.
export const CUBES_PATTERNS: readonly CubesPattern[] = [
    { name: 'columns', distance: undefined },
    { name: 'rings', distance: rings },
    { name: 'diamond', distance: diamond },
    { name: 'rows', distance: rows },
];

// Each pattern's distance per cube, in the grid's instance order (column by column), computed once per grid size.
// Columns has none. `margin` is how many cubes the grid has beyond the view on each side; those count as distance 1.
export function createPatternFields(columns: number, gridRows: number, margin: number): (Float32Array | undefined)[] {
    const centerColumn = (columns - 1) / 2;
    const centerRow = (gridRows - 1) / 2;
    const halfWidth = Math.max(0.5, centerColumn - margin);
    const halfHeight = Math.max(0.5, centerRow - margin);
    return CUBES_PATTERNS.map(({ distance }) => {
        if (!distance) return undefined;
        const field = new Float32Array(columns * gridRows);
        for (let x = 0; x < columns; x++) {
            for (let y = 0; y < gridRows; y++) {
                field[x * gridRows + y] = Math.min(1, distance(x - centerColumn, y - centerRow, halfWidth, halfHeight));
            }
        }
        return field;
    });
}

// The level at `distance` (0..1) over the bands, which run from the center outward, linear between two.
export function levelAt(levels: Float32Array, distance: number): number {
    const last = levels.length - 1;
    const at = distance * last;
    const lower = Math.min(last, Math.floor(at));
    const upper = Math.min(last, lower + 1);
    return levels[lower] + (levels[upper] - levels[lower]) * (at - lower);
}

// True when the weights show something other than the plain columns.
export function showsPattern(weights: Float32Array | undefined): weights is Float32Array {
    return weights !== undefined && weights.length === FORMATION_COUNT && weights[COLUMNS_PATTERN] < 1;
}
