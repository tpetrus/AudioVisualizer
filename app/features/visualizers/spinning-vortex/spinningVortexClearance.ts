import {
    CLEARANCE_RADIUS,
    CLEARANCE_SOFTNESS,
    HELIX_PITCH,
    HELIX_RIB_COUNT,
    HELIX_RIB_INSET,
    HELIX_RIB_RADIUS,
    HELIX_SCALE,
    TWO_PI,
} from './spinningVortexConfig';

export interface Vec3Like {
    x: number;
    y: number;
    z: number;
}

// The uniforms map() reads, under the names the view gives them.
export interface ClearanceInputs {
    ribTravel: number;
    spacing: number;
    wallHeave: number;
    vaultHeave: number;
    twist: number;
    swayX: number;
    swayY: number;
    ribPush: number;
}

// GLSL mod: the result takes the sign of the divisor.
function glslMod(x: number, y: number): number {
    return x - y * Math.floor(x / y);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
    const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
    return t * t * (3 - 2 * t);
}

// Polynomial smooth max. It is never below max(a, b), so a positive distance stays positive when softened.
export function smax(a: number, b: number, k: number): number {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.max(a, b) + h * h * k * 0.25;
}

// The camera's line in the twisted frame the SDF is evaluated in: the sway rotated like map() rotates p.xy at depth z.
export function pathXY(z: number, twist: number, swayX: number, swayY: number): { x: number; y: number } {
    const a = twist * z;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return { x: c * swayX + s * swayY, y: -s * swayX + c * swayY };
}

function ribCell(z: number, inputs: ClearanceInputs): number {
    return glslMod(z + inputs.ribTravel + 0.5 * inputs.spacing, inputs.spacing) - 0.5 * inputs.spacing;
}

// The shader's guard for atan, which is undefined at exactly (0, 0), the camera axis: within a millionth of a unit of
// the axis the angle is taken from a fixed +x direction, and everywhere else it is the plain atan2.
function guardedAngle(x: number, y: number): number {
    return Math.atan2(y, x * x + y * y > 1e-12 ? x : 1e-6);
}

// The helical ribs' distance in the twisted frame (variant 0's id == 0 branch of the shader, line for line). `len` is
// the wall's ellipse-scaled radial coordinate at (x, y).
export function helixDistance(x: number, y: number, z: number, len: number, radius: number, ribTravel: number): number {
    const ringRadius = radius - HELIX_RIB_INSET;
    const sector = TWO_PI / HELIX_RIB_COUNT;
    const phase = HELIX_PITCH * (z + ribTravel);
    let ang = guardedAngle(x, y) - phase;
    ang = glslMod(ang + 0.5 * sector, sector) - 0.5 * sector;
    const along =
        (ang * Math.min(len, ringRadius)) / Math.sqrt(1 + ringRadius * ringRadius * HELIX_PITCH * HELIX_PITCH);
    return (Math.hypot(len - ringRadius, along) - HELIX_RIB_RADIUS) * HELIX_SCALE;
}

// variantSdf of the shader, line for line.
function variantSdf(x: number, y: number, z: number, cz: number, id: number, inputs: ClearanceInputs): number {
    const radius = 3.2 + inputs.wallHeave;
    const height = 3 + inputs.vaultHeave;
    const ribW = 0.28;
    const rib = (0.55 + inputs.ribPush) * (1 - smoothstep(0, ribW, Math.abs(cz)));
    let len: number;
    if (id === 2) {
        const round = Math.hypot(x, (y * radius) / height);
        const diamond = (Math.abs(x) + (Math.max(y, 0) * radius) / height) * 0.82 + Math.max(-y, 0) * 0.6;
        len = round * (1 - 0.55) + diamond * 0.55;
    } else {
        len = Math.hypot(x, (y * radius) / height);
    }
    let d = (radius - rib - len) * 0.7;
    if (id === 0) {
        d = Math.min(d, helixDistance(x, y, z, len, radius, inputs.ribTravel));
    } else if (id === 1) {
        const cz2 = ribCell(z + 0.5 * inputs.spacing, inputs);
        const t = Math.min(Math.max((y + height) / (height * 1.2), 0), 1);
        const r = 0.04 * (1 - t) + 0.45 * t;
        const spire = Math.max(Math.hypot(x, cz2) - r, -y - 0.2);
        d = Math.min(d, spire * 0.8);
    }
    return d;
}

// map() of the shader without the clearance: the twist, then the two variants blended by `blend`.
export function sceneDistanceUncleared(
    p: Vec3Like,
    variantA: number,
    variantB: number,
    blend: number,
    inputs: ClearanceInputs,
): number {
    const a = inputs.twist * p.z;
    const c = Math.cos(a);
    const s = Math.sin(a);
    // GLSL's mat2(c, -s, s, c) * p.xy.
    const x = c * p.x + s * p.y;
    const y = -s * p.x + c * p.y;
    const cz = ribCell(p.z, inputs);
    let d = variantSdf(x, y, p.z, cz, Math.trunc(variantA + 0.5), inputs);
    if (blend > 0.001) {
        const other = variantSdf(x, y, p.z, cz, Math.trunc(variantB + 0.5), inputs);
        d = d * (1 - blend) + other * blend;
    }
    return d;
}

// A float64 port of the shader's map(), clearance included. Positive in the open space, negative inside stone.
export function sceneDistance(
    p: Vec3Like,
    variantA: number,
    variantB: number,
    blend: number,
    inputs: ClearanceInputs,
): number {
    const d = sceneDistanceUncleared(p, variantA, variantB, blend, inputs);
    const path = pathXY(p.z, inputs.twist, inputs.swayX, inputs.swayY);
    // map() rotates p.xy before measuring, and so does the port above, so p.xy here is rotated the same way.
    const a = inputs.twist * p.z;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const x = c * p.x + s * p.y;
    const y = -s * p.x + c * p.y;
    return smax(d, CLEARANCE_RADIUS - Math.hypot(x - path.x, y - path.y), CLEARANCE_SOFTNESS);
}
