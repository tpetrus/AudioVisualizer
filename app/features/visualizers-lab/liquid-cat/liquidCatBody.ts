import type { LiquidCatValues } from './liquidCatSignals';

// Moves the parts that keep their own shape (head and tail) the way the shader deforms the body, so they stay attached
// to it without being flattened themselves.

// Height over which the spread fades out, in world units. The shader uses the same number.
export const SPREAD_HEIGHT = 1.7;
const TAIL_ROOT_RADIUS = 0.11;
const TAIL_TIP_RADIUS = 0.075;

type Deform = Pick<LiquidCatValues, 'squash' | 'spread'>;

export function deformX(x: number, y: number, lean: number, { squash, spread }: Deform): number {
    const above = 1 - Math.min(1, Math.max(0, y / SPREAD_HEIGHT));
    return x * (1 + spread * above * above) + lean * y * squash;
}

// Writes the head's place: x, y, its width and height scale. It flattens far less than the body, and floats in the puddle
// while the rest melts.
export function placeHead(head: Readonly<Float32Array>, values: Readonly<LiquidCatValues>, out: Float32Array): void {
    const height = 1 - 0.45 * (1 - values.squash);
    out[0] = deformX(head[0], head[1], values.headLean, values);
    out[1] = Math.max(head[1] * values.squash, head[2] * 0.72 * height);
    out[2] = 1 + 0.3 * (1 - values.squash);
    out[3] = height;
}

// Writes `count` points along the tail's cubic curve as x, y, radius.
export function placeTail(
    tail: Readonly<Float32Array>,
    values: Readonly<LiquidCatValues>,
    count: number,
    out: Float32Array,
): void {
    for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const s = 1 - t;
        const a = s * s * s;
        const b = 3 * s * s * t;
        const c = 3 * s * t * t;
        const d = t * t * t;
        const y = a * tail[1] + b * tail[3] + c * tail[5] + d * tail[7];
        // A standing tail swings sideways; one lying on the ground has no room to.
        const x =
            a * tail[0] + b * tail[2] + c * tail[4] + d * tail[6] + values.tailSwing * t * t * Math.min(1, y * 1.5);
        const radius = TAIL_ROOT_RADIUS + (TAIL_TIP_RADIUS - TAIL_ROOT_RADIUS) * t;
        out[i * 3] = deformX(x, y, values.headLean, values);
        out[i * 3 + 1] = Math.max(y * values.squash, radius * 0.9);
        out[i * 3 + 2] = radius;
    }
}
