import {
    ROOM_BEAT_LIFT,
    ROOM_BREATHE_SECONDS,
    ROOM_CEILING_FILL,
    ROOM_CEILING_LINES_ENHANCED,
    ROOM_CEILING_LINES_STANDARD,
    ROOM_CEILING_SEGMENTS_ENHANCED,
    ROOM_CEILING_SEGMENTS_STANDARD,
    ROOM_CHASE_GAIN,
    ROOM_CHASE_WIDTH,
    ROOM_FLASH_GAIN,
    ROOM_HALF_EXTENT,
    ROOM_HEIGHT,
    ROOM_HANGING_LENGTH_MIN,
    ROOM_HANGING_LENGTH_RANGE,
    ROOM_HUE_DRIFT,
    ROOM_HUE_SPREAD,
    ROOM_IDLE_MAX,
    ROOM_IDLE_MIN,
    ROOM_REDUCED_FADE_DEPTH,
    ROOM_REDUCED_FADE_SPEED,
    ROOM_SLANT_LENGTH,
    ROOM_SLANT_MIN,
    ROOM_SLANT_RANGE,
    ROOM_STANDING_LENGTH,
    ROOM_SWEEP_GAIN,
    ROOM_SWEEP_WIDTH,
    ROOM_SWELL_GAIN,
    ROOM_TUBE_CEILING_INSET,
    ROOM_TUBE_JITTER,
    ROOM_TUBE_WALL_INSET,
    ROOM_TUBES_ENHANCED,
    ROOM_TUBES_STANDARD,
    ROOM_UNBEATEN_SPEED,
    ROOM_WALL_TUBE_BOTTOM,
    ROOM_WALL_TUBE_TOP_GAP,
    ROOM_WALL_TUBES_ENHANCED,
    ROOM_WALL_TUBES_STANDARD,
} from './dancingCharacterConfig';

export type RoomDetail = 'standard' | 'enhanced';
export const TUBE_GROUP_WALL = 0;
export const TUBE_GROUP_CEILING = 1;
export type TubeGroup = typeof TUBE_GROUP_WALL | typeof TUBE_GROUP_CEILING;

// Preallocated for `capacity` tubes; layoutTubes only writes into it.
export interface TubeLayout {
    readonly capacity: number;
    // 3 per tube: the tube's center, feet at y = 0, floor center at x = z = 0.
    readonly position: Float32Array;
    // 3 per tube: Euler XYZ of a tube whose rest axis is +y.
    readonly rotation: Float32Array;
    // 1 per tube, meters.
    readonly length: Float32Array;
    // TUBE_GROUP_*.
    readonly group: Uint8Array;
    // 0..1: place around the walls (walls) or across the ceiling (ceiling), for the patterns.
    readonly u: Float32Array;
    // 0..1: height up the wall (walls) or depth across the ceiling (ceiling).
    readonly v: Float32Array;
}

const TWO_PI = Math.PI * 2;
const HALF_PI = Math.PI / 2;

// Allocates the layout arrays once for `capacity` tubes, so laying out the room never allocates per frame.
export function createTubeLayout(capacity: number): TubeLayout {
    return {
        capacity,
        position: new Float32Array(capacity * 3),
        rotation: new Float32Array(capacity * 3),
        length: new Float32Array(capacity),
        group: new Uint8Array(capacity),
        u: new Float32Array(capacity),
        v: new Float32Array(capacity),
    };
}

function writeTube(
    out: TubeLayout,
    i: number,
    px: number,
    py: number,
    pz: number,
    rx: number,
    rz: number,
    length: number,
    group: TubeGroup,
    u: number,
    v: number,
): void {
    out.position[i * 3] = px;
    out.position[i * 3 + 1] = py;
    out.position[i * 3 + 2] = pz;
    out.rotation[i * 3] = rx;
    out.rotation[i * 3 + 1] = 0;
    out.rotation[i * 3 + 2] = rz;
    out.length[i] = length;
    out.group[i] = group;
    out.u[i] = u;
    out.v[i] = v;
}

// Fills `out` with the tubes of the room for this detail level (walls first, then the ceiling) and returns how many
// it wrote. It is pure, so the same detail always gives the same room.
export function layoutTubes(detail: RoomDetail, out: TubeLayout): number {
    const enhanced = detail === 'enhanced';
    const limit = Math.min(enhanced ? ROOM_TUBES_ENHANCED : ROOM_TUBES_STANDARD, out.capacity);
    const perWall = enhanced ? ROOM_WALL_TUBES_ENHANCED : ROOM_WALL_TUBES_STANDARD;
    const lines = enhanced ? ROOM_CEILING_LINES_ENHANCED : ROOM_CEILING_LINES_STANDARD;
    const segments = enhanced ? ROOM_CEILING_SEGMENTS_ENHANCED : ROOM_CEILING_SEGMENTS_STANDARD;
    let n = 0;

    // Walls: four of them, a row of sparse sticks along each. Walls 0 and 2 are at +x and -x (their plane is y-z, so a
    // rotation about x leans a tube along z); walls 1 and 3 are at +z and -z (plane x-y, a rotation about z).
    const inner = ROOM_HALF_EXTENT - ROOM_TUBE_WALL_INSET;
    const yMin = ROOM_WALL_TUBE_BOTTOM;
    const yMax = ROOM_HEIGHT - ROOM_WALL_TUBE_TOP_GAP;
    const span = yMax - yMin;
    for (let wall = 0; wall < 4 && n < limit; wall++) {
        const sign = wall < 2 ? 1 : -1;
        const alongX = wall % 2 === 1;
        for (let i = 0; i < perWall && n < limit; i++) {
            // A golden-ratio step moves each stick off its even slot, so the row is not a comb.
            const t = (i + 0.5 + (fract(i * 0.618 + wall * 0.37) - 0.5) * ROOM_TUBE_JITTER) / perWall;
            const variety = fract(i * 0.37 + wall * 0.21);
            let length = span;
            let tilt = 0;
            let cy = (yMin + yMax) / 2;
            // Of every five slots: two full height, one hanging from the top, one standing short, one leaning.
            switch ((i * 3 + wall) % 5) {
                case 0:
                    length = ROOM_HANGING_LENGTH_MIN + variety * ROOM_HANGING_LENGTH_RANGE;
                    cy = yMax - length / 2;
                    break;
                case 1:
                    length = ROOM_STANDING_LENGTH;
                    cy = yMin + length / 2;
                    break;
                case 2:
                    length = ROOM_SLANT_LENGTH;
                    tilt = (i % 2 === 0 ? 1 : -1) * (ROOM_SLANT_MIN + variety * ROOM_SLANT_RANGE);
                    cy = yMin + length / 2 + variety * (span - length);
                    break;
                default:
                    break;
            }
            // Keep both ends inside the room: pull the center in by the tube's reach along the wall.
            const limitS = inner - 0.5 * length * Math.abs(Math.sin(tilt));
            const s = Math.max(-limitS, Math.min(limitS, (t - 0.5) * 2 * inner));
            const u = (wall + t) / 4;
            const v = (cy - yMin) / span;
            if (alongX) {
                writeTube(out, n, s, cy, sign * inner, 0, -tilt, length, TUBE_GROUP_WALL, u, v);
            } else {
                writeTube(out, n, sign * inner, cy, s, tilt, 0, length, TUBE_GROUP_WALL, u, v);
            }
            n++;
        }
    }

    // Ceiling: lines along x in the bays between the roof trusses, each cut into segments with a gap between them. A
    // quarter turn about z lays the +y tube along x.
    const segment = (2 * inner) / segments;
    const y = ROOM_HEIGHT - ROOM_TUBE_CEILING_INSET;
    for (let row = 0; row < lines && n < limit; row++) {
        for (let col = 0; col < segments && n < limit; col++) {
            writeTube(
                out,
                n,
                -inner + (col + 0.5) * segment,
                y,
                ((row + 0.5) / lines - 0.5) * 2 * inner,
                0,
                -HALF_PI,
                segment * ROOM_CEILING_FILL,
                TUBE_GROUP_CEILING,
                (col + 0.5) / segments,
                (row + 0.5) / lines,
            );
            n++;
        }
    }
    return n;
}

function fract(x: number): number {
    return x - Math.floor(x);
}

// A triangular band of half-width `width` centered on `center` on a circle of circumference 1, minus its own average
// (which is `width`), so summed over the circle it adds nothing and the room's mean does not pulse with the beat.
function bandAbovePlace(place: number, center: number, width: number): number {
    const d = Math.abs(fract(place - center + 0.5) - 0.5);
    return Math.max(0, 1 - d / width) - width;
}

// The steady brightness (0..1) of one tube: a slow idle breath, plus the beat-driven sweep on the walls or chase on
// the ceiling, plus a lift that follows the bass. Reduced motion swaps the moving band for a gentle fade.
export function tubeBase(
    u: number,
    v: number,
    group: TubeGroup,
    beatPhase: number | undefined,
    bass: number,
    time: number,
    reducedMotion: boolean,
): number {
    const swell = Math.min(1, Math.max(0, bass));
    const breathe = 0.5 + 0.5 * Math.sin(TWO_PI * (time / ROOM_BREATHE_SECONDS + 0.7 * u + 0.3 * v));
    let level = ROOM_IDLE_MIN + (ROOM_IDLE_MAX - ROOM_IDLE_MIN) * breathe;
    // With no beat the patterns still run on time, but only as strongly as the bass, so silence stays idle.
    const activity = beatPhase === undefined ? swell : 1;
    if (activity > 0) {
        if (reducedMotion) {
            const fade =
                1 + ROOM_REDUCED_FADE_DEPTH * Math.sin(TWO_PI * (time * ROOM_REDUCED_FADE_SPEED + 0.3 * u + 0.2 * v));
            level += activity * ROOM_BEAT_LIFT * fade;
        } else {
            const phase = beatPhase ?? fract(time * ROOM_UNBEATEN_SPEED);
            const band =
                group === TUBE_GROUP_WALL
                    ? ROOM_SWEEP_GAIN * bandAbovePlace(u, phase, ROOM_SWEEP_WIDTH)
                    : ROOM_CHASE_GAIN * bandAbovePlace(v, phase, ROOM_CHASE_WIDTH);
            level += activity * (ROOM_BEAT_LIFT + band);
        }
    }
    level += ROOM_SWELL_GAIN * swell * (reducedMotion ? 0.5 : 1);
    return Math.min(1, Math.max(ROOM_IDLE_MIN, level));
}

// The hue (0..1) of one tube: it varies with its place in the room and drifts slowly with time.
export function tubeHue(u: number, v: number, group: TubeGroup, time: number): number {
    const place = group === TUBE_GROUP_WALL ? u * ROOM_HUE_SPREAD + 0.1 * v : 0.5 + (u + v) * 0.5 * ROOM_HUE_SPREAD;
    return fract(place + time * ROOM_HUE_DRIFT);
}

// Moves `previous` toward `target` by at most `maxStep`; BoilerRoom uses it so the room's mean level cannot jump in a frame.
export function limitStep(previous: number, target: number, maxStep: number): number {
    return previous + Math.max(-maxStep, Math.min(maxStep, target - previous));
}

// The final brightness of a tube: its steady level plus the flash, capped at 1.
export function tubeLevel(base: number, flash: number): number {
    return Math.min(1, base + flash * ROOM_FLASH_GAIN);
}
