export interface PathPoint {
    x: number;
    y: number;
}

// The lead's dye filament follows this Lissajous curve through the pool (simulation units, the unit square). The
// frequencies 3 and 2 make a slow looping figure that fills the pool without ever leaving it: the amplitude 0.36 keeps
// the filament 0.14 away from every wall.
const CENTER = 0.5;
const AMPLITUDE = 0.36;
const FREQ_X = 3;
const FREQ_Y = 2;
const PHASE_X = 0.5;

// Writes the point of the curve at parameter t into `out` and returns it.
export function lissajous(t: number, out: PathPoint): PathPoint {
    out.x = CENTER + AMPLITUDE * Math.sin(FREQ_X * t + PHASE_X);
    out.y = CENTER + AMPLITUDE * Math.sin(FREQ_Y * t);
    return out;
}
