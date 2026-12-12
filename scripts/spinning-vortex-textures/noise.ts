// Seeded, periodic noise for the spinning vortex stone and ice textures. Every function wraps its lattice, so a texture
// sampled over [0, 1) tiles exactly: the left and right edges, and the top and bottom edges, continue into each other.

// mulberry32: a small seeded generator, so every run of the texture script produces the same numbers.
export function createRandom(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function positiveModulo(value: number, period: number): number {
    return ((value % period) + period) % period;
}

function smoothstep(t: number): number {
    return t * t * (3 - 2 * t);
}

// A square lattice of random values in [0, 1) that wraps at `period` cells.
export class PeriodicValueNoise {
    private readonly values: Float32Array;

    constructor(
        private readonly period: number,
        random: () => number,
    ) {
        this.values = new Float32Array(period * period);
        for (let i = 0; i < this.values.length; i++) this.values[i] = random();
    }

    private at(x: number, y: number): number {
        return this.values[positiveModulo(y, this.period) * this.period + positiveModulo(x, this.period)];
    }

    // `u` and `v` are in texture units: 0 to 1 spans exactly one period.
    sample(u: number, v: number): number {
        const x = u * this.period;
        const y = v * this.period;
        const x0 = Math.floor(x);
        const y0 = Math.floor(y);
        const fx = smoothstep(x - x0);
        const fy = smoothstep(y - y0);
        const top = this.at(x0, y0) * (1 - fx) + this.at(x0 + 1, y0) * fx;
        const bottom = this.at(x0, y0 + 1) * (1 - fx) + this.at(x0 + 1, y0 + 1) * fx;
        return top * (1 - fy) + bottom * fy;
    }
}

// Fractal Brownian motion over periodic value noise: each octave doubles the period, which keeps every octave tiling.
export class PeriodicFbm {
    private readonly octaves: PeriodicValueNoise[] = [];
    private readonly norm: number;

    constructor(
        basePeriod: number,
        octaveCount: number,
        random: () => number,
        private readonly gain = 0.5,
    ) {
        let amplitude = 1;
        let sum = 0;
        for (let i = 0; i < octaveCount; i++) {
            this.octaves.push(new PeriodicValueNoise(basePeriod * 2 ** i, random));
            sum += amplitude;
            amplitude *= gain;
        }
        this.norm = sum;
    }

    // Result is in [0, 1].
    sample(u: number, v: number): number {
        let amplitude = 1;
        let total = 0;
        for (const octave of this.octaves) {
            total += octave.sample(u, v) * amplitude;
            amplitude *= this.gain;
        }
        return total / this.norm;
    }
}

export interface VoronoiSample {
    // Distance to the nearest and second nearest feature point, in texture units.
    f1: number;
    f2: number;
}

// Worley noise with a wrapping grid of jittered feature points. F2 - F1 is near zero along cell borders, which makes
// believable cracks.
export class PeriodicVoronoi {
    private readonly pointsX: Float32Array;
    private readonly pointsY: Float32Array;

    constructor(
        private readonly cells: number,
        random: () => number,
    ) {
        this.pointsX = new Float32Array(cells * cells);
        this.pointsY = new Float32Array(cells * cells);
        for (let i = 0; i < cells * cells; i++) {
            this.pointsX[i] = 0.15 + random() * 0.7;
            this.pointsY[i] = 0.15 + random() * 0.7;
        }
    }

    sample(u: number, v: number, out: VoronoiSample): VoronoiSample {
        const x = u * this.cells;
        const y = v * this.cells;
        const cx = Math.floor(x);
        const cy = Math.floor(y);
        let f1 = Infinity;
        let f2 = Infinity;
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const gx = cx + dx;
                const gy = cy + dy;
                const index = positiveModulo(gy, this.cells) * this.cells + positiveModulo(gx, this.cells);
                const px = gx + this.pointsX[index];
                const py = gy + this.pointsY[index];
                const d = Math.hypot(px - x, py - y);
                if (d < f1) {
                    f2 = f1;
                    f1 = d;
                } else if (d < f2) {
                    f2 = d;
                }
            }
        }
        out.f1 = f1 / this.cells;
        out.f2 = f2 / this.cells;
        return out;
    }
}
