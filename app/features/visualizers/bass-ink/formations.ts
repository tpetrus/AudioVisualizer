import { bassInkConfig, type FormationsConfig } from './bassInkConfig';
import { FORMATION_COUNT } from './bassInkTypes';

export const FORMATION_NAMES: readonly string[] = ['sphere', 'lissajous knot', 'armillary rings', 'nested shells'];

// Deterministic hash of (point, seed, salt) to [0, 1). A per-point hash instead of a sequential random generator means
// any slice of the cloud can be filled on its own, so filling in chunks over several frames gives the same points as
// filling all at once.
export function hash01(i: number, seed: number, salt: number): number {
    let h = Math.imul(i | 0, 0x9e3779b1) ^ Math.imul(seed | 0, 0x85ebca6b) ^ Math.imul(salt | 0, 0xc2b2ae35);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

const TAU = Math.PI * 2;

// Writes xyz for points [start, end) of a cloud of `pointCount` into `out` (length pointCount * 3). Every formation is
// roughly unit radius so the scene can scale them alike. When `shells` is given, it also gets each point's shell
// factor (0 breathes with the whole cloud, see shellBreath in inkShaders.ts): the nested shells write (k + 1) / 3 for
// shell k, inner to outer, and every other formation writes 0.
export function writeFormation(
    index: number,
    seed: number,
    out: Float32Array,
    pointCount: number,
    start: number,
    end: number,
    config: FormationsConfig = bassInkConfig.formations,
    shells?: Float32Array,
): void {
    const kind = (((Math.trunc(index) % FORMATION_COUNT) + FORMATION_COUNT) % FORMATION_COUNT) as 0 | 1 | 2 | 3;
    for (let i = start; i < end; i++) {
        const o = i * 3;
        const a = hash01(i, seed, 1);
        const b = hash01(i, seed, 2);
        const c = hash01(i, seed, 3);
        if (shells) {
            shells[i] = 0;
        }
        switch (kind) {
            case 0: {
                // Uniform direction on the sphere (uniform height, uniform angle), pushed into a thick shell.
                const z = b * 2 - 1;
                const ring = Math.sqrt(1 - z * z);
                const angle = a * TAU;
                const radius = config.sphereInnerRadius + (1 - config.sphereInnerRadius) * c;
                out[o] = ring * Math.cos(angle) * radius;
                out[o + 1] = z * radius;
                out[o + 2] = ring * Math.sin(angle) * radius;
                break;
            }
            case 1: {
                // A thick, softly filled tube around a closed Lissajous curve whose three axes have different
                // coprime frequencies, so the knot has real depth along x, y and z and reads as a volume from any
                // angle. The tube cross-section is a disc, denser toward the center line (sqrt of a uniform number
                // would be uniform per area; the plain uniform number packs the middle).
                const t = a * TAU;
                const rawX = Math.sin(config.knotFreqX * t + config.knotPhaseX);
                const rawY = Math.sin(config.knotFreqY * t + config.knotPhaseY);
                const rawZ = Math.sin(config.knotFreqZ * t + config.knotPhaseZ);
                // The raw curve swings out to the cube's corners; dividing by its length to a power pulls those out
                // points in, so the knot sits closer to a round volume and fills the view like the other shapes.
                const rawLength = Math.hypot(rawX, rawY, rawZ);
                const round = rawLength > 0 ? Math.pow(rawLength, -config.knotRoundness) : 0;
                const px = rawX * round;
                const py = rawY * round;
                const pz = rawZ * round;
                const dx = config.knotFreqX * Math.cos(config.knotFreqX * t + config.knotPhaseX);
                const dy = config.knotFreqY * Math.cos(config.knotFreqY * t + config.knotPhaseY);
                const dz = config.knotFreqZ * Math.cos(config.knotFreqZ * t + config.knotPhaseZ);
                // Two directions across the tube: the tangent crossed with a fixed axis, then crossed with the
                // tangent again. The fixed axis is swapped when the tangent is nearly parallel to it.
                const tl = Math.hypot(dx, dy, dz) || 1;
                const tx = dx / tl;
                const ty = dy / tl;
                const tz = dz / tl;
                const useY = Math.abs(ty) < 0.9;
                let nx = useY ? tz : 0;
                let ny = useY ? 0 : -tz;
                let nz = useY ? -tx : ty;
                const nl = Math.hypot(nx, ny, nz) || 1;
                nx /= nl;
                ny /= nl;
                nz /= nl;
                const bx = ty * nz - tz * ny;
                const by = tz * nx - tx * nz;
                const bz = tx * ny - ty * nx;
                const tube = b * TAU;
                const tubeRadius = config.knotTubeRadius * c * c * (3 - 2 * c);
                const cu = tubeRadius * Math.cos(tube);
                const cv = tubeRadius * Math.sin(tube);
                out[o] = px * config.knotRadius + nx * cu + bx * cv;
                out[o + 1] = py * config.knotRadius + ny * cu + by * cv;
                out[o + 2] = pz * config.knotRadius + nz * cu + bz * cv;
                break;
            }
            case 2: {
                // Three thin rings of dust in the three orthogonal planes, like an armillary sphere. The shape has the
                // same extent along every axis, so it reads as 3D from any orbit angle. The ring is chosen
                // by the point index, so the rings get equal shares and any slice of points still fills on its own.
                const ringIndex = i % 3;
                const around = a * TAU;
                const tube = b * TAU;
                const tubeRadius = config.armillaryTubeRadius * Math.sqrt(c);
                const inPlane = config.armillaryRadius + tubeRadius * Math.cos(tube);
                const u = inPlane * Math.cos(around);
                const v = inPlane * Math.sin(around);
                const n = tubeRadius * Math.sin(tube);
                // The ring's normal is x, y or z in turn; the other two coordinates run around the ring.
                out[o] = ringIndex === 0 ? n : u;
                out[o + 1] = ringIndex === 1 ? n : ringIndex === 0 ? u : v;
                out[o + 2] = ringIndex === 2 ? n : v;
                break;
            }
            default: {
                // Three concentric spherical shells, each a thin jittered skin. The point index picks the shell, in
                // shares that follow each shell's area so the shells look equally dense, and each shell is squashed
                // and tipped a little differently so the three do not read as one blob. The shell factor is
                // (k + 1) / 3 for shell k, inner to outer.
                const area0 = config.shellRadii[0] * config.shellRadii[0];
                const area1 = config.shellRadii[1] * config.shellRadii[1];
                const area2 = config.shellRadii[2] * config.shellRadii[2];
                const pick = hash01(i, seed, 5) * (area0 + area1 + area2);
                const shell = pick < area0 ? 0 : pick < area0 + area1 ? 1 : 2;
                const z = b * 2 - 1;
                const ring = Math.sqrt(1 - z * z);
                const angle = a * TAU;
                const radius = config.shellRadii[shell] * (1 + (c - 0.5) * config.shellThickness);
                const squash = config.shellSquash[shell];
                const sx = ring * Math.cos(angle) * radius;
                const sy = z * radius * squash;
                const sz = ring * Math.sin(angle) * radius;
                // Tip the shell about the x axis by its own angle.
                const tilt = config.shellTilt[shell];
                const cosT = Math.cos(tilt);
                const sinT = Math.sin(tilt);
                out[o] = sx;
                out[o + 1] = sy * cosT - sz * sinT;
                out[o + 2] = sy * sinT + sz * cosT;
                if (shells) {
                    shells[i] = (shell + 1) / 3;
                }
                break;
            }
        }
    }
}
