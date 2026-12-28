import {
    ARCH_DIAMOND_BLEND,
    ARCH_DIAMOND_FLOOR,
    ARCH_DIAMOND_WIDTH,
    AXIS_EPSILON,
    AXIS_OFFSET,
    BLEND_EPSILON,
    CLEARANCE_RADIUS,
    CLEARANCE_SOFTNESS,
    HELIX_PITCH,
    HELIX_RIB_COUNT,
    HELIX_RIB_INSET,
    HELIX_RIB_RADIUS,
    HELIX_SCALE,
    NAVE_HEIGHT,
    NAVE_RADIUS,
    NAVE_SDF_SCALE,
    OCT_DIAGONAL,
    RING_RIB_DEPTH,
    RING_RIB_HALF_WIDTH,
    TWO_PI,
    WINDOW_ARC_OFFSET,
    WINDOW_ARC_RADIUS,
    WINDOW_DEPTH,
    WINDOW_FACETS,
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
    return Math.atan2(y, x * x + y * y > AXIS_EPSILON ? x : AXIS_OFFSET);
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

// The octagonal cross section's distance, as in the shader.
export function oct(x: number, y: number): number {
    return Math.max(Math.max(Math.abs(x), Math.abs(y)), (Math.abs(x) + Math.abs(y)) * OCT_DIAGONAL);
}

export interface VariantParts {
    wall: number;
    rib: number;
}

// variantParts of the shader, line for line: the wall (with variant 1's windows cut in) and the union of the ribs.
export function variantParts(
    x: number,
    y: number,
    z: number,
    cz: number,
    id: number,
    inputs: ClearanceInputs,
): VariantParts {
    const radius = NAVE_RADIUS + inputs.wallHeave;
    const height = NAVE_HEIGHT + inputs.vaultHeave;
    let len: number;
    if (id === 2) {
        const octagon = oct(x, (y * radius) / height);
        const diamond =
            (Math.abs(x) + (Math.max(y, 0) * radius) / height) * ARCH_DIAMOND_WIDTH +
            Math.max(-y, 0) * ARCH_DIAMOND_FLOOR;
        len = octagon * (1 - ARCH_DIAMOND_BLEND) + diamond * ARCH_DIAMOND_BLEND;
    } else {
        len = oct(x, (y * radius) / height);
    }
    let wall = (radius - len) * NAVE_SDF_SCALE;
    const depth = RING_RIB_DEPTH + inputs.ribPush;
    const boxX = Math.abs(cz) - RING_RIB_HALF_WIDTH;
    const boxY = Math.abs(len - (radius - 0.5 * depth)) - 0.5 * depth;
    let rib = (Math.hypot(Math.max(boxX, 0), Math.max(boxY, 0)) + Math.min(Math.max(boxX, boxY), 0)) * NAVE_SDF_SCALE;
    if (id === 0) {
        rib = Math.min(rib, helixDistance(x, y, z, len, radius, inputs.ribTravel));
    } else if (id === 1) {
        const cz2 = ribCell(z + 0.5 * inputs.spacing, inputs);
        const sector = TWO_PI / WINDOW_FACETS;
        const ang = glslMod(guardedAngle(x, y) + 0.5 * sector, sector) - 0.5 * sector;
        const along = ang * Math.min(len, radius);
        const slot = Math.min(
            WINDOW_ARC_RADIUS - Math.hypot(cz2 - WINDOW_ARC_OFFSET, along),
            WINDOW_ARC_RADIUS - Math.hypot(cz2 + WINDOW_ARC_OFFSET, along),
        );
        const recess = Math.min(slot, radius + WINDOW_DEPTH - len) * NAVE_SDF_SCALE;
        wall = Math.max(wall, recess);
    }
    return { wall, rib };
}

function variantSdf(x: number, y: number, z: number, cz: number, id: number, inputs: ClearanceInputs): number {
    const parts = variantParts(x, y, z, cz, id, inputs);
    return Math.min(parts.wall, parts.rib);
}

// surfaceRib of the shader: 1 where a rib is the nearer surface and 0 on the wall, crossfaded like the shape.
export function surfaceRib(
    p: Vec3Like,
    variantA: number,
    variantB: number,
    blend: number,
    inputs: ClearanceInputs,
): number {
    const a = inputs.twist * p.z;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const x = c * p.x + s * p.y;
    const y = -s * p.x + c * p.y;
    const cz = ribCell(p.z, inputs);
    const amount = (id: number) => {
        const parts = variantParts(x, y, p.z, cz, id, inputs);
        return 1 - smoothstep(-0.03, 0.03, parts.rib - parts.wall);
    };
    let result = amount(Math.trunc(variantA + 0.5));
    if (blend > BLEND_EPSILON) {
        const other = amount(Math.trunc(variantB + 0.5));
        result = result * (1 - blend) + other * blend;
    }
    return result;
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
    if (blend > BLEND_EPSILON) {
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
