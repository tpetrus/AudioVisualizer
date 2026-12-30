import type { PinLayout } from './pinWallTypes';
import type { PinWallFrame } from './pinWallSignals';
import { sampleProfile } from './pinWallZones';

// The wall's pins on a grid in wall units (x across, y up, both centered; y spans -1..1), with each pin's distance and
// angle from the center cached so the per-frame field does no setup. `count` is the live number of pins; the arrays
// may be longer (a layout's capacity), and everything below loops to `count` only.
export interface PinGrid {
    cols: number;
    rows: number;
    count: number;
    // Width over height of the wall in wall units.
    aspect: number;
    x: Float32Array;
    y: Float32Array;
    r: Float32Array;
    theta: Float32Array;
    // The square radius max(|x| / aspect, |y|): 0 at the apex, 1 on the rim, equal along each square ring of the funnel.
    u: Float32Array;
    // Where the pin sits across its square ring, -1..1 along the ring's side (0 at the side's middle and at the apex).
    along: Float32Array;
}

// Writes the square radius and the across-ring position of pin i from its wall-unit x and y.
function writeRing(grid: PinGrid, i: number, x: number, y: number): void {
    const ax = Math.abs(x) / grid.aspect;
    const ay = Math.abs(y);
    const u = ax > ay ? ax : ay;
    grid.u[i] = u;
    // On the top and bottom sides the ring runs along x, on the left and right sides along y.
    grid.along[i] = u > 0 ? (ay >= ax ? x / grid.aspect : y) / u : 0;
}

export function createPinGrid(cols: number, rows: number): PinGrid {
    const count = cols * rows;
    const aspect = cols / rows;
    const grid: PinGrid = {
        cols,
        rows,
        count,
        aspect,
        x: new Float32Array(count),
        y: new Float32Array(count),
        r: new Float32Array(count),
        theta: new Float32Array(count),
        u: new Float32Array(count),
        along: new Float32Array(count),
    };
    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
            const i = row * cols + col;
            // Row 0 is the top of the wall.
            const x = (col / (cols - 1)) * 2 - 1;
            const y = 1 - (row / (rows - 1)) * 2;
            grid.x[i] = x * aspect;
            grid.y[i] = y;
            grid.r[i] = Math.hypot(x * aspect, y);
            grid.theta[i] = Math.atan2(y, x * aspect);
            writeRing(grid, i, x * aspect, y);
        }
    }
    return grid;
}

// Fills a grid from a layout, in the wall units the patterns were written for: y = flatY / halfHeight spans about
// -1..1 as in the lab, x uses the same divisor, and `aspect` is halfWidth / halfHeight. Pass `out` to reuse it (and
// return it) when its arrays hold at least the layout's capacity, so a relayout into the same capacity allocates
// nothing; a smaller `out` is left alone and a new grid is returned.
export function pinGridFromLayout(layout: Readonly<PinLayout>, out?: PinGrid): PinGrid {
    const { halfWidth, halfHeight } = layout.extent;
    const grid =
        out && out.x.length >= layout.capacity
            ? out
            : {
                  cols: 0,
                  rows: 0,
                  count: 0,
                  aspect: 1,
                  x: new Float32Array(layout.capacity),
                  y: new Float32Array(layout.capacity),
                  r: new Float32Array(layout.capacity),
                  theta: new Float32Array(layout.capacity),
                  u: new Float32Array(layout.capacity),
                  along: new Float32Array(layout.capacity),
              };
    grid.cols = layout.cols;
    grid.rows = layout.rows;
    grid.count = layout.count;
    grid.aspect = halfWidth / halfHeight;
    for (let i = 0; i < layout.count; i++) {
        const x = layout.flatX[i] / halfHeight;
        const y = layout.flatY[i] / halfHeight;
        grid.x[i] = x;
        grid.y[i] = y;
        grid.r[i] = Math.hypot(x, y);
        grid.theta[i] = Math.atan2(y, x);
        writeRing(grid, i, x, y);
    }
    return grid;
}

// Carries the springs of the old pin set over to a new one after a relayout, writing the new heights and velocities
// (which must not alias the old arrays). Both layouts' per-pin arrays must still hold the data they were built with:
// buildQuadrants reuses a previous layout's arrays, so snapshot the old layout with copyLayout first. A new pin takes
// the height and velocity of the old pin in the same lattice cell when the pitch and lattice size are unchanged (the
// lattice is always centered, so then the cells coincide). Otherwise it takes the nearest old pin by normalized xy,
// found through the old cell index among the 3 x 3 cells around the position. It starts at rest at 0 when there is none.
export function remapSprings(
    oldLayout: Readonly<PinLayout>,
    oldHeights: Readonly<Float32Array>,
    oldVelocities: Readonly<Float32Array>,
    newLayout: Readonly<PinLayout>,
    newHeights: Float32Array,
    newVelocities: Float32Array,
): void {
    const oldCells = new Int32Array(oldLayout.cols * oldLayout.rows).fill(-1);
    for (let i = 0; i < oldLayout.count; i++) oldCells[oldLayout.cell[i]] = i;
    const sameLattice =
        oldLayout.pitch === newLayout.pitch && oldLayout.cols === newLayout.cols && oldLayout.rows === newLayout.rows;
    const oldHalfHeight = oldLayout.extent.halfHeight;
    const newHalfHeight = newLayout.extent.halfHeight;
    for (let i = 0; i < newLayout.count; i++) {
        let from = -1;
        if (sameLattice) {
            from = oldCells[newLayout.cell[i]];
        } else {
            const x = newLayout.flatX[i] / newHalfHeight;
            const y = newLayout.flatY[i] / newHalfHeight;
            const col = Math.round(newLayout.flatX[i] / oldLayout.pitch + (oldLayout.cols - 1) / 2);
            const row = Math.round((oldLayout.rows - 1) / 2 - newLayout.flatY[i] / oldLayout.pitch);
            let best = Infinity;
            for (let dr = -1; dr <= 1; dr++) {
                for (let dc = -1; dc <= 1; dc++) {
                    const c = col + dc;
                    const r = row + dr;
                    if (c < 0 || c >= oldLayout.cols || r < 0 || r >= oldLayout.rows) continue;
                    const j = oldCells[r * oldLayout.cols + c];
                    if (j < 0) continue;
                    const d = Math.hypot(
                        oldLayout.flatX[j] / oldHalfHeight - x,
                        oldLayout.flatY[j] / oldHalfHeight - y,
                    );
                    if (d < best) {
                        best = d;
                        from = j;
                    }
                }
            }
        }
        newHeights[i] = from < 0 ? 0 : oldHeights[from];
        newVelocities[i] = from < 0 ? 0 : oldVelocities[from];
    }
}

// The base relief of one pattern at a pin, 0..1.
export function patternRelief(pattern: number, grid: PinGrid, i: number): number {
    const x = grid.x[i];
    const y = grid.y[i];
    switch (pattern) {
        case 0:
            // Diagonal ridges.
            return 0.5 + 0.5 * Math.sin(4 * (x * 0.8 + y * 0.6));
        case 1:
            // A two-armed spiral.
            return 0.5 + 0.5 * Math.sin(2 * grid.theta[i] - 5 * grid.r[i]);
        default:
            // Concentric rings.
            return 0.5 + 0.5 * Math.cos(7 * grid.r[i]);
    }
}

// Wave directions in radians, three per pattern, so each pattern's relief travels its own way.
const WAVE_ANGLES = new Float64Array([0.3, 1.9, 3.6, 0.9, 2.6, 4.2, 1.4, 3.0, 5.1]);
const TWO_PI = Math.PI * 2;

// How much the patterns and the travelling waves add under the zones: a little texture, so the wall is never a set of
// flat rings, while the zones carry the motion.
const PATTERN_FLOOR = 0.06;
const PATTERN_GAIN = 0.14;
const WAVE_GAIN = 0.2;
// How much a square ring's height varies across its side, and how many waves fit along a side: the variation drifts
// with the beat, so the rings ripple sideways too.
const ALONG_DEPTH = 0.3;
const ALONG_WAVES = 1.5;

// Writes each pin's target height (0..1) into `heights`: the zone profile at its square radius (bass at the center,
// mids in the middle of each wedge, highs at the rim, with their ripples), varied along its ring, over a faint relief
// pattern with travelling waves. The section's `amount` flattens the pattern during a retract; the zones ride on top.
export function fillHeightField(
    heights: Float32Array,
    grid: PinGrid,
    frame: Readonly<PinWallFrame>,
    profile: Readonly<Float32Array>,
): void {
    const angleBase = frame.pattern * 3;
    const a0x = Math.cos(WAVE_ANGLES[angleBase]);
    const a0y = Math.sin(WAVE_ANGLES[angleBase]);
    const a1x = Math.cos(WAVE_ANGLES[angleBase + 1]);
    const a1y = Math.sin(WAVE_ANGLES[angleBase + 1]);
    const a2x = Math.cos(WAVE_ANGLES[angleBase + 2]);
    const a2y = Math.sin(WAVE_ANGLES[angleBase + 2]);
    const f = frame.waveFreq;
    const p0 = frame.wavePhase[0];
    const p1 = frame.wavePhase[1];
    const p2 = frame.wavePhase[2];
    const alongPhase = frame.alongPhase;
    for (let i = 0; i < grid.count; i++) {
        const x = grid.x[i];
        const y = grid.y[i];
        const waves =
            Math.sin(TWO_PI * (f * 0.5 * (x * a0x + y * a0y) - p0)) +
            0.7 * Math.sin(TWO_PI * (f * 0.8 * (x * a1x + y * a1y) - p1)) +
            0.5 * Math.sin(TWO_PI * (f * 1.2 * (x * a2x + y * a2y) - p2));
        const across = 1 - ALONG_DEPTH * 0.5 * (1 + Math.sin(TWO_PI * (ALONG_WAVES * grid.along[i] - alongPhase)));
        let h = frame.amount * (PATTERN_FLOOR + PATTERN_GAIN * patternRelief(frame.pattern, grid, i));
        h += frame.waveAmp * WAVE_GAIN * waves;
        h += sampleProfile(profile, grid.u[i]) * across;
        heights[i] = h < 0 ? 0 : h > 1 ? 1 : h;
    }
}

// Where the soft knee starts. Below it a height passes through unchanged; above it the rest of the range is squeezed in,
// so a loud chorus still shows its hits instead of flattening against a hard stop. The result stays below 1.
export const KNEE_START = 0.75;

export function softKnee(height: number): number {
    if (!(height > 0)) return 0;
    if (height <= KNEE_START) return height;
    const room = 1 - KNEE_START;
    return 1 - room * Math.exp(-(height - KNEE_START) / room);
}

// Moves the first `count` pins toward their targets as damped springs, in place. Semi-implicit Euler is stable while
// step * sqrt(stiffness) < 2; the step splits dt into pieces of at most 1/60, so any stiffness under 7200 holds even
// for the largest frame delta the host passes on (1/30).
export function stepSprings(
    heights: Float32Array,
    velocities: Float32Array,
    targets: Float32Array,
    count: number,
    dt: number,
    stiffness: number,
    damping: number,
): void {
    if (!(dt > 0)) return;
    const steps = Math.max(1, Math.ceil(dt * 60 - 1e-9));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
        for (let i = 0; i < count; i++) {
            const v = velocities[i] + (stiffness * (targets[i] - heights[i]) - damping * velocities[i]) * h;
            velocities[i] = v;
            heights[i] += v * h;
        }
    }
}
