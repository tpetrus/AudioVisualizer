import {
    CLEARANCE_RADIUS,
    CLEARANCE_SOFTNESS,
    HELIX_PITCH,
    HELIX_RIB_COUNT,
    HELIX_RIB_INSET,
    HELIX_RIB_RADIUS,
    HELIX_SCALE,
    RIB_SPACING,
    RING_RIB_HALF_WIDTH,
    TWO_PI,
    WINDOW_ARC_OFFSET,
    WINDOW_ARC_RADIUS,
    WINDOW_DEPTH,
    WINDOW_FACETS,
} from './spinningVortexConfig';
import { VORTEX_PALETTE_GLSL } from './spinningVortexPalette';

// The fracture network of the walls (contract C5). Each scale tiles the wall's (angle, z) plane with an integer number
// of Voronoi cells around the full turn and along one rib spacing, and hashes the cell index modulo those counts, so the
// pattern closes around the circumference with no seam and lands on itself when uRibTravel wraps at RIB_SPACING.
// Counts are chosen so a cell is about 2 world units (big) and 1 (fine) on a side at the wall's radius of about 3.2.
export const CRACK_BIG_AROUND = 10;
export const CRACK_BIG_ALONG = 2;
export const CRACK_FINE_AROUND = 20;
export const CRACK_FINE_ALONG = 4;

// One oversized triangle covers the screen, so there is no diagonal seam and no index buffer.
export const FULLSCREEN_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Copies the reduced-scale march to the canvas. The target's linear filter does the upscale.
export const BLIT_FRAGMENT = /* glsl */ `
uniform sampler2D tMarch;
varying vec2 vUv;
void main() {
    gl_FragColor = vec4(texture2D(tMarch, vUv).rgb, 1.0);
}
`;

// The raymarch. STEPS is a define so the budget sets the loop bound.
//
// The nave runs along +z and the camera sits at the origin of a frame that moves by uRibTravel; ribs repeat every
// uSpacing, which is the distance of one beat. Three architecture variants are blended by uMix.
// GLSL needs a decimal point on every float literal, and the config's integers have none.
export function glslFloat(value: number): string {
    return Number.isInteger(value) ? value.toFixed(1) : String(value);
}

// Where the enhanced look's lazy chunk injects its ENHANCED_SURFACE source (contract C3 in
// docs/plans/spinning-vortex/enhanced-contracts.md). They are GLSL comments, so the basic and HDR programs compile as
// if they were not there, and the basic chunk ships no enhanced source. The declarations marker sits before main(); the
// shading marker sits in the hit branch after the base headlamp and kick glow, where p, n, rd, ro, t, dist, lamp, diff,
// tint, ribColor, ribBacklight, cz, ribAmt, ribMask, tp (the twisted point with the wrapped travel in z), crackMask
// (0..1, 1 inside a crack on the walls) and col are in scope (so are pal, the palette's hue at the point, and wallUv), and before the emissive rib glow, strobe, ember cracks
// and frost.
export const ENHANCED_DECLARATIONS_MARKER = '// @enhanced-surface-declarations';
export const ENHANCED_SHADING_MARKER = '// @enhanced-surface-shading';

export const MARCH_FRAGMENT = /* glsl */ `
uniform vec2 uTan;          // tan(fov / 2) scaled by the aspect ratio in x
uniform float uRibTravel;  // travel wrapped to the rib spacing, so ribs repeat exactly
uniform float uBeamPhase;  // the beams' travel phase, wrapped to 2pi
uniform float uTimePhase;  // the beams' sway phase, wrapped to 2pi
uniform float uGlintTick;  // the glint pattern's tick number, an integer wrapped to GLINT_TICKS
uniform float uSpacing;
uniform float uWallHeave;
uniform float uVaultHeave;
uniform float uTwist;
uniform vec2 uSway;
uniform float uRibPush;
uniform float uKickGlow;
uniform float uStrobe;
uniform float uFissure;
uniform float uFrost;
uniform float uLead;
uniform float uLeadHue;
uniform float uFrom;
uniform float uTo;
uniform float uMix;
uniform float uBrightness;  // multiplies the final linear color, 0..1
uniform float uGlow;        // multiplies the kick glow, the rib crystal glow and the rib strobe, 0..1
uniform float uIntensity;   // 0..1 slow, slew-limited music intensity (contract C5); never a flash
uniform float uShaftStrength; // multiplies the light shafts: 1 in the basic look, the tier's value in the enhanced one
varying vec2 vUv;

const float MAX_DIST = 60.0;
const float CLEARANCE_RADIUS = ${glslFloat(CLEARANCE_RADIUS)};
const float CLEARANCE_SOFTNESS = ${glslFloat(CLEARANCE_SOFTNESS)};
const float HELIX_PITCH = ${glslFloat(HELIX_PITCH)};
const float HELIX_RIB_RADIUS = ${glslFloat(HELIX_RIB_RADIUS)};
const float HELIX_RIB_INSET = ${glslFloat(HELIX_RIB_INSET)};
const float HELIX_SECTOR = ${glslFloat(TWO_PI / HELIX_RIB_COUNT)};
const float HELIX_SCALE = ${glslFloat(HELIX_SCALE)};
const float RING_RIB_HALF_WIDTH = ${glslFloat(RING_RIB_HALF_WIDTH)};
const float WINDOW_DEPTH = ${glslFloat(WINDOW_DEPTH)};
const float WINDOW_ARC_RADIUS = ${glslFloat(WINDOW_ARC_RADIUS)};
const float WINDOW_ARC_OFFSET = ${glslFloat(WINDOW_ARC_OFFSET)};
const float WINDOW_SECTOR = ${glslFloat(TWO_PI / WINDOW_FACETS)};
const float RIB_SPACING = ${glslFloat(RIB_SPACING)};
const float CRACK_TAU = ${glslFloat(TWO_PI)};
const float CRACK_BIG_AROUND = ${glslFloat(CRACK_BIG_AROUND)};
const float CRACK_BIG_ALONG = ${glslFloat(CRACK_BIG_ALONG)};
const float CRACK_FINE_AROUND = ${glslFloat(CRACK_FINE_AROUND)};
const float CRACK_FINE_ALONG = ${glslFloat(CRACK_FINE_ALONG)};

float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
}

vec3 hue(float h) {
    vec3 k = clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    return 0.35 + 0.65 * k;
}

// Distance of the rib ring profile at p (p.z is camera relative; the wrapped travel is added for the rib cells).
float ribCell(float z) {
    return mod(z + uRibTravel + 0.5 * uSpacing, uSpacing) - 0.5 * uSpacing;
}

// The octagonal cross section: flat floor, vault and sides, with the corners cut at 45 degrees.
float oct(vec2 v) {
    return max(max(abs(v.x), abs(v.y)), (abs(v.x) + abs(v.y)) * 0.70710678);
}

// The nave's own shape for one variant, as two parts so the material can tell them apart. Both are positive in the open
// space and negative inside stone: wall is the octagonal wall (variant 1 also cuts its lancet windows into it) and
// rib is every rib of the variant, hard-edged stone beams that stand in the nave.
void variantParts(vec3 p, float cz, int id, out float wall, out float rib) {
    float radius = 3.2 + uWallHeave;
    float height = 3.0 + uVaultHeave;
    vec2 q = p.xy;
    float len;
    if (id == 2) {
        // Pointed arches: a blend between the octagon and a diamond cross section.
        len = mix(oct(q * vec2(1.0, radius / height)), (abs(q.x) + max(q.y, 0.0) * radius / height) * 0.82
            + max(-q.y, 0.0) * 0.6, 0.55);
    } else {
        len = oct(q * vec2(1.0, radius / height));
    }
    wall = (radius - len) * 0.7;
    // Ring ribs: a box in (z, radial) space with a square profile, standing 0.55 plus the push inward from the wall.
    // The 0.7 keeps the gradient at or below 1 like the wall's.
    float depth = 0.55 + uRibPush;
    vec2 box = abs(vec2(cz, len - (radius - 0.5 * depth))) - vec2(RING_RIB_HALF_WIDTH, 0.5 * depth);
    rib = (length(max(box, 0.0)) + min(max(box.x, box.y), 0.0)) * 0.7;
    if (id == 0) {
        // Three ice ribs wind along the wall. The angle is folded into one sector around the nearest rib, so the
        // ribs repeat exactly, and the sideways distance is measured along the wall (tilted by the pitch) at the
        // point's own radius, which keeps the distance finite near the axis instead of blowing up there.
        float ringRadius = radius - HELIX_RIB_INSET;
        float phase = HELIX_PITCH * (p.z + uRibTravel);
        float ang = atan(p.y, dot(p.xy, p.xy) > 1e-12 ? p.x : 1e-6) - phase;
        ang = mod(ang + 0.5 * HELIX_SECTOR, HELIX_SECTOR) - 0.5 * HELIX_SECTOR;
        float along = ang * min(len, ringRadius) / sqrt(1.0 + ringRadius * ringRadius * HELIX_PITCH * HELIX_PITCH);
        float helix = (length(vec2(len - ringRadius, along)) - HELIX_RIB_RADIUS) * HELIX_SCALE;
        rib = min(rib, helix);
    } else if (id == 1) {
        // Lancet windows midway between two ring ribs, one per facet: a lens (two discs overlapped) that is narrow
        // along z and long around the facet, with pointed ends, recessed WINDOW_DEPTH into the wall. The slot is
        // open space, so it can only add open distance behind the wall surface: max() with the wall never puts stone in
        // the nave. Away from the surface the slot is smaller than the wall's own distance, so it does not show there.
        float cz2 = ribCell(p.z + 0.5 * uSpacing);
        float ang = atan(p.y, dot(p.xy, p.xy) > 1e-12 ? p.x : 1e-6);
        ang = mod(ang + 0.5 * WINDOW_SECTOR, WINDOW_SECTOR) - 0.5 * WINDOW_SECTOR;
        float along = ang * min(len, radius);
        float slot = min(WINDOW_ARC_RADIUS - length(vec2(cz2 - WINDOW_ARC_OFFSET, along)),
            WINDOW_ARC_RADIUS - length(vec2(cz2 + WINDOW_ARC_OFFSET, along)));
        float recess = min(slot, radius + WINDOW_DEPTH - len) * 0.7;
        wall = max(wall, recess);
    }
}

float variantSdf(vec3 p, float cz, int id) {
    float wall;
    float rib;
    variantParts(p, cz, id, wall, rib);
    return min(wall, rib);
}

// Polynomial smooth max. It is never below max(a, b), so a positive distance stays positive when softened.
float smax(float a, float b, float k) {
    float h = max(k - abs(a - b), 0.0) / k;
    return max(a, b) + h * h * k * 0.25;
}

float map(vec3 p) {
    // The nave twists slowly along the view direction.
    float a = uTwist * p.z;
    float c = cos(a);
    float s = sin(a);
    mat2 twist = mat2(c, -s, s, c);
    p.xy = twist * p.xy;
    float cz = ribCell(p.z);
    float d = variantSdf(p, cz, int(uFrom + 0.5));
    if (uMix > 0.001) {
        d = mix(d, variantSdf(p, cz, int(uTo + 0.5)), uMix);
    }
    // Keep the camera's line clear of stone: the line is straight in the world, so in the twisted frame it is the sway
    // rotated by the same twist as p. The softening adds at most CLEARANCE_SOFTNESS / 4 to d, which the march absorbs
    // (the hit test still fires when a ray lands that far inside a surface).
    d = smax(d, CLEARANCE_RADIUS - length(p.xy - twist * uSway), CLEARANCE_SOFTNESS);
    return d;
}

vec3 normalAt(vec3 p) {
    const vec2 e = vec2(0.02, -0.02);
    return normalize(
        e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx)
    );
}

// The twisted frame map() evaluates the nave in, for a point in the camera's frame.
vec3 twistedFrame(vec3 p) {
    float a = uTwist * p.z;
    float c = cos(a);
    float s = sin(a);
    p.xy = mat2(c, -s, s, c) * p.xy;
    return p;
}

// 1 where a rib is the nearer surface at p and 0 on the wall, with a narrow blend across the boundary, crossfaded
// by uMix like the shape.
float surfaceRib(vec3 p) {
    p = twistedFrame(p);
    float cz = ribCell(p.z);
    float wall;
    float rib;
    variantParts(p, cz, int(uFrom + 0.5), wall, rib);
    float amount = 1.0 - smoothstep(-0.03, 0.03, rib - wall);
    if (uMix > 0.001) {
        variantParts(p, cz, int(uTo + 0.5), wall, rib);
        amount = mix(amount, 1.0 - smoothstep(-0.03, 0.03, rib - wall), uMix);
    }
    return amount;
}

// Bright cold crystal hues of the ribs for the three variants, crossfaded with the same blend as the shape.
vec3 variantTint(float id) {
    if (id < 0.5) return vec3(0.50, 0.72, 1.00);
    if (id < 1.5) return vec3(0.68, 0.55, 1.00);
    return vec3(0.42, 0.92, 0.88);
}

// How near a hit point on a ring rib is to the edges of the rib's square profile: 1 on an edge, falling to 0 a little
// way onto a face. It rebuilds the same box variantParts measures (the variant's cross section, the rib depth and its
// half width), so the outline sits exactly on the stone's corners and needs no screen-space derivative, which would be
// undefined across a silhouette. The band widens with the distance, so far ribs keep a visible, unaliased outline.
float ribProfileEdgeFor(vec3 tp, int id, float width) {
    float radius = 3.2 + uWallHeave;
    float height = 3.0 + uVaultHeave;
    vec2 q = tp.xy;
    float len = oct(q * vec2(1.0, radius / height));
    if (id == 2) {
        len = mix(len, (abs(q.x) + max(q.y, 0.0) * radius / height) * 0.82 + max(-q.y, 0.0) * 0.6, 0.55);
    }
    float depth = 0.55 + uRibPush;
    vec2 box = abs(vec2(ribCell(tp.z), len - (radius - 0.5 * depth))) - vec2(RING_RIB_HALF_WIDTH, 0.5 * depth);
    // On a face one coordinate is about 0 and the other is minus the distance to the nearest edge along that face. The
    // falloff is smoothstep's polynomial written out, because width (always above 0) is not a constant the edge check in
    // the spec can read.
    float e = clamp(1.0 + min(box.x, box.y) / width, 0.0, 1.0);
    // Only a hit on the ring box itself gets its outline. The helix variant's round ribs are not boxes: a hit on one lies
    // well off the ring box's surface, so this fades to 0 there and the tube keeps just its silhouette rim, instead of
    // stray lines where the ring box's edges would be.
    float onBox = clamp(1.0 - abs(length(max(box, 0.0)) + min(max(box.x, box.y), 0.0)) / width, 0.0, 1.0);
    return e * e * (3.0 - 2.0 * e) * onBox;
}

float ribProfileEdge(vec3 p, float t) {
    vec3 tp = twistedFrame(p);
    float width = 0.035 + 0.004 * t;
    float edge = ribProfileEdgeFor(tp, int(uFrom + 0.5), width);
    if (uMix > 0.001) {
        edge = mix(edge, ribProfileEdgeFor(tp, int(uTo + 0.5), width), uMix);
    }
    return edge;
}

// Position on the wall in the unit square of (turns around the nave, fraction of a rib spacing along it); tp.z includes
// the wrapped travel, and mod() keeps the value small before it is hashed.
vec2 crackUv(vec3 tp) {
    float a = atan(tp.y, dot(tp.xy, tp.xy) > 1e-12 ? tp.x : 1e-6) * (1.0 / CRACK_TAU) + 0.5;
    return vec2(a, mod(tp.z, RIB_SPACING) / RIB_SPACING);
}

// A cell's jittered feature point, hashed from its index wrapped to the period.
vec2 crackPoint(vec2 cell, vec2 period) {
    cell = mod(cell, period);
    vec3 h = fract(vec3(cell.xyx) * vec3(0.1031, 0.1030, 0.0973));
    h += dot(h, h.yzx + 33.33);
    return fract((h.xx + h.yz) * h.zy);
}

// Exact distance to the nearest cell edge, in cell units (the two-pass Voronoi edge distance).
float voronoiEdge(vec2 x, vec2 period) {
    vec2 base = floor(x);
    vec2 f = x - base;
    vec2 nearest = vec2(0.0);
    float best = 8.0;
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 r = g + crackPoint(base + g, period) - f;
            float d = dot(r, r);
            if (d < best) { best = d; nearest = r; }
        }
    }
    float edge = 8.0;
    for (int j = -2; j <= 2; j++) {
        for (int i = -2; i <= 2; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 r = g + crackPoint(base + g, period) - f;
            vec2 delta = r - nearest;
            if (dot(delta, delta) > 0.00001) {
                edge = min(edge, dot(0.5 * (nearest + r), normalize(delta)));
            }
        }
    }
    return edge;
}

// Distance in world units to the nearest crack of the wall at tp (the twisted point with the wrapped travel in z), and
// that crack's half width there. Two scales: a few wide fractures and finer ones that pinch out along their length.
// A gentle warp with whole-number frequencies bends the straight cell edges a little, so the cracks stay angular like
// fractured rock (a stronger or faster warp reads as lightning), and stays periodic in both directions.
float crackEdge(vec3 tp, out float width) {
    vec2 uv = crackUv(tp);
    vec2 ph = uv * CRACK_TAU;
    vec2 warp = 0.12 * vec2(sin(3.0 * ph.x + 2.0 * ph.y + 1.3), sin(2.0 * ph.x - 3.0 * ph.y + 4.1))
        + 0.04 * vec2(sin(7.0 * ph.x - 5.0 * ph.y), cos(5.0 * ph.x + 7.0 * ph.y));
    vec2 bigPeriod = vec2(CRACK_BIG_AROUND, CRACK_BIG_ALONG);
    vec2 finePeriod = vec2(CRACK_FINE_AROUND, CRACK_FINE_ALONG);
    float big = voronoiEdge(uv * bigPeriod + warp, bigPeriod) * 2.0;
    float fine = voronoiEdge(uv * finePeriod + warp, finePeriod);
    // The width wanders along each crack; most of the fine network pinches shut, so it reads as scattered hairlines.
    float bigNoise = 0.5 + 0.5 * sin(5.0 * ph.x + 3.0 * ph.y + 0.7) * sin(3.0 * ph.x - 4.0 * ph.y + 2.1);
    float fineNoise = 0.5 + 0.5 * sin(11.0 * ph.x + 6.0 * ph.y + 1.9) * sin(8.0 * ph.x - 9.0 * ph.y + 0.4);
    float bigWidth = 0.06 + 0.08 * bigNoise;
    float fineWidth = (0.01 + 0.02 * fineNoise) * smoothstep(0.5, 0.8, fineNoise);
    if (big - bigWidth < fine - fineWidth) {
        width = bigWidth;
        return big;
    }
    width = fineWidth;
    return fine;
}

// Deep red through orange to a yellow core.
vec3 emberRamp(float h) {
    vec3 c = mix(vec3(0.6, 0.05, 0.01), vec3(1.0, 0.38, 0.06), smoothstep(0.0, 0.5, h));
    return mix(c, vec3(1.0, 0.8, 0.4), smoothstep(0.5, 1.0, h));
}

${VORTEX_PALETTE_GLSL}
${ENHANCED_DECLARATIONS_MARKER}

void main() {
    vec2 uv = (vUv - 0.5) * 2.0;
    vec3 ro = vec3(uSway.x, uSway.y, 0.0);
    vec3 rd = normalize(vec3(uv * uTan, 1.0));

    float t = 0.0;
    float hit = 0.0;
    for (int i = 0; i < STEPS; i++) {
        float d = map(ro + rd * t);
        if (d < 0.004 * (1.0 + t * 0.1)) { hit = 1.0; break; }
        t += d;
        if (t > MAX_DIST) break;
    }

    vec3 tint = mix(variantTint(uFrom), variantTint(uTo), uMix);
    // The haze is a deep, cool violet-blue taken from the palette's far end, so the distance has a hue and not a gray.
    vec3 fogColor = vortexPalette(1.0, uTimePhase / CRACK_TAU, tint, uLeadHue, uIntensity) * 0.16;
    vec3 col = fogColor;
    // The ribs are dark, saturated glass in the variant's own hue (the three variants are three color families); their
    // light comes from the rims below, not from a white body.
    vec3 vividTint = clamp(mix(vec3(dot(tint, vec3(0.299, 0.587, 0.114))), tint, 2.0), 0.0, 1.0);
    vec3 ribColor = vortexUnit(vividTint * vividTint * vividTint);
    // The light at the end of the nave and the beams share the lead's hue, so the lead stays visible in them.
    vec3 endLight = vortexUnit(mix(vec3(1.0, 0.9, 0.75), vortexHue(uLeadHue), 0.8));
    // How far this pixel looks off the nave's axis (the tangent of the angle), for the end light and for the light it
    // sends through the glass ribs.
    vec2 axisUv = uv * uTan;
    float axisOff = length(axisUv);
    // The end light seen through the glass: ribs near the axis glow from behind in its color.
    float ribBacklight = exp(-axisOff * 2.5);

    if (hit > 0.5) {
        vec3 p = ro + rd * t;
        vec3 n = normalAt(p);
        float cz = ribCell(p.z);
        float ribAmt = surfaceRib(p);
        float ribMask = ribAmt;

        // The walls are fractured stone: a crack network laid out in the twisted frame. tp.z includes the wrapped travel,
        // and the network's z period divides the rib spacing, so the cracks travel with the nave and wrap exactly.
        // crackMask is 1 inside a crack and 0 on the ribs and elsewhere on the walls; its edge widens with distance so
        // far cracks stay smooth instead of crawling.
        vec3 tp = twistedFrame(p);
        tp.z += uRibTravel;
        float crackWidth;
        float crackDist = crackEdge(tp, crackWidth);
        float crackAa = 0.01 + 0.012 * t;
        float crackMask = smoothstep(-1.0, 1.0, (crackWidth - crackDist) / crackAa) * (1.0 - ribAmt);

        // The palette's hue here: warm near the camera, cool far away, pulled toward the variant and the lead. Only the
        // wrapped travel, the angle and the slow intensity move it.
        vec2 wallUv = crackUv(tp);
        vec3 pal = vortexPalette(clamp(t / 40.0, 0.0, 1.0), tp.z / RIB_SPACING + wallUv.x, tint, uLeadHue, uIntensity);

        // The walls are a dark, saturated indigo that takes a little of the palette, darker inside the cracks even at
        // rest; the ribs are dark glass bodies in the variant's hue.
        vec3 slate = (vec3(0.04, 0.0, 0.16) + pal * pal * 0.05) * (1.0 - 0.5 * crackMask);
        vec3 albedo = mix(slate, ribColor * 0.07, ribAmt);

        // A headlamp at the camera lights the stone; kicks add a local glow close to it.
        float dist = length(p - ro);
        float lamp = 1.0 / (1.0 + 0.05 * dist * dist);
        float diff = max(dot(n, -rd), 0.0);
        // A contact shadow: a point 0.35 off the surface is nearer to stone in a window recess and where a rib meets the
        // wall than it is above a plain facet, where the distance is 0.35 * 0.7 = 0.245.
        float open = clamp(map(p + n * 0.35) / 0.245, 0.0, 1.0);
        // Glass takes light softly: on the ribs the diffuse wraps past the facing angle.
        float shade = mix(diff, (diff + 0.5) / 1.5, ribAmt);
        col = albedo * (0.12 + 1.1 * shade * lamp) * mix(0.4, 1.0, open);
        // The rims are where the ribs glow: the fresnel edge plus the thin band where a rib's face meets the wall or its
        // own square edge (the rib mask's gradient), in the saturated variant tint, mixed with the depth hue so near ribs
        // run warm and far ones cool. The body above stays dark, so each rib reads as a dark glass bar with a lit outline.
        // A little of the walls' grazing light keeps their edges readable too.
        // No screen-space derivative is used for the edge: this branch only runs where the ray hit, so neighboring pixels
        // diverge exactly at a silhouette, where fwidth is undefined, and at the march's reduced scale it stair-steps.
        float fresnel = pow(1.0 - diff, 3.0);
        float ribEdge = clamp(4.0 * ribAmt * (1.0 - ribAmt) + ribProfileEdge(p, t), 0.0, 1.0);
        float outline = clamp(fresnel * 0.4 + ribEdge, 0.0, 1.0);
        // The nearest ribs sweep across a large part of the screen within a beat, so a full-strength outline there turns
        // into a fast bright-dark swing over that area (measured: one more swing a second in the frame's corners than the
        // old look). Their outline is eased down close to the camera; farther ribs, which move slowly on screen, keep it.
        float nearEase = mix(0.45, 1.0, smoothstep(1.5, 5.0, dist));
        col += mix(ribColor, pal, 0.3) * outline * (0.5 + 0.5 * lamp) * 2.0 * nearEase * ribAmt;
        col += pal * fresnel * fresnel * 0.12 * (1.0 - ribAmt);
        col += endLight * ribBacklight * (0.6 - 0.3 * diff) * (1.0 + 0.5 * uIntensity) * ribAmt * 0.3;
        col += mix(tint * 0.55, ribColor, ribAmt) * uKickGlow * uGlow * 1.2 * exp(-dist * 0.35) * diff * mix(1.0, 0.35 + 0.65 * outline, ribAmt);

        ${ENHANCED_SHADING_MARKER}

        // Rib glass glows faintly; the scene-wide strobe is driven by flash only. Only the ribs take either. The ribs
        // are whole surfaces, covering about half the frame, so the strobe is a fraction of what the old ring bumps
        // took (the flash-safety point of the cap), and the 8% lift of the frame stays at its old gain.
        col += ribColor * 0.012 * ribMask * uGlow;
        col *= 1.0 + 0.08 * uStrobe;

        // Fresnel-weighted inner glow of the ribs that rises with the music's intensity (at most 0.2 linear).
        float rim = pow(1.0 - diff, 4.0);
        col += ribColor * (0.03 + 0.97 * rim) * 0.2 * uIntensity * uGlow * ribMask;

        // Molten ember in the cracks. The heat is the nearness to a crack's center times a slow flow along it (whole
        // number frequencies and the wrapped time phase, so it never jumps). The snare drives the glow, intensity boosts
        // it, and a small smolder shows only when the music is intense; at rest and quiet the cracks stay dark.
        vec2 crackPos = wallUv * CRACK_TAU;
        float flow = 0.5 + 0.25 * sin(7.0 * crackPos.x + 9.0 * crackPos.y - uTimePhase)
            + 0.25 * sin(11.0 * crackPos.x - 6.0 * crackPos.y + 2.0 * uTimePhase + 1.1);
        float heat = clamp((1.0 - clamp(crackDist / (crackWidth + crackAa), 0.0, 1.0)) * (0.5 + 0.7 * flow), 0.0, 1.0);
        float ember = uFissure * (1.0 + 1.5 * uIntensity) + 0.15 * uIntensity;
        // The light sits in the crack's core (heat squared) and fades to dark at its lips, so a wide crack reads as a
        // crevice with a molten line in it, never as a lit tube. The soft saturation tops the weight out at 1, which
        // is the ember's bound of 2.0 linear. The ramp is read at 0.65 of the heat, so even the hottest centers stop at
        // gold short of the yellow-white core: on loud passages a whole crack network burns at once, and a paler core
        // there read as cream instead of fire. Most of a crack stays orange and red against the cool walls.
        float emberWeight = crackMask * (1.0 - exp(-heat * heat * ember * 2.5));

        // Cyan frost: round sparkles. Each 0.5 cell holds one point, jittered within 0.3..0.7 of the cell, a margin of
        // 0.15 that the radius (at most 0.14) never reaches, so the light never meets a cell boundary and no lattice
        // shows. A subset is lit, re-rolled per glint tick, mostly on the ribs. The radius grows with the distance so a
        // sparkle stays clearly visible, and a bright core over a soft halo makes it bloom (contract C6).
        vec3 frostCell = floor(p * 2.0);
        vec3 frostPoint = (frostCell + 0.3 + 0.4 * vec3(hash31(frostCell + 3.7), hash31(frostCell + 8.1),
            hash31(frostCell + 12.9))) * 0.5;
        float lit = step(0.72 - 0.12 * uFrost, hash31(frostCell + uGlintTick));
        float sparkleRadius = clamp(0.03 + 0.008 * t, 0.04, 0.14);
        float sparkle = clamp(1.0 - length(p - frostPoint) / sparkleRadius, 0.0, 1.0);
        float sparkleLight = sparkle * sparkle * sparkle * 4.0 + sparkle * 0.5;
        float frostWeight = sparkleLight / 4.5 * lit * mix(0.25, 1.0, ribAmt) * uFrost * max(diff, 0.3);

        // The emissive veins glow along the same cracks at rest and swell with the slow intensity; the ember, frost and
        // strobe keep their own drivers (snare, hats, flash), and every term stays under its bound. The vein weight
        // reads only crackMask, the intensity and the depth, never a fast input.
        float veinWeight = crackMask * (0.2 + 0.5 * uIntensity) * (0.4 + 0.6 * heat) * (1.0 - 0.5 * clamp(t / 40.0, 0.0, 1.0));
        col += vortexEmission(
            pal * pal, veinWeight,
            emberRamp(heat * 0.65), emberWeight,
            vec3(0.55, 0.95, 1.0), frostWeight,
            ribColor, ribMask * uStrobe * uGlow,
            vec3(0.0), 0.0
        );

        float fog = 1.0 - exp(-t * 0.035);
        col = mix(col, fogColor, fog);
    }

    // The light at the end of the nave (contract C6): a steady source on the axis far ahead, which the camera always
    // travels toward. Its core shows only where the ray runs out into the distance, and its halo is light the haze
    // scatters along the ray, so near stone hides it and the far ribs stand in silhouette against it. The slow intensity
    // brightens it; nothing fast drives it, so it never flashes.
    float farness = hit > 0.5 ? smoothstep(20.0, MAX_DIST, t) : 1.0;
    float haze = 1.0 - exp(-min(t, MAX_DIST) * 0.035);
    float endCore = exp(-axisOff * axisOff * 60.0) * farness * (0.667 + 0.333 * uIntensity);
    float endHalo = exp(-axisOff * 3.0) * 0.3 * haze * (1.0 + 0.5 * uIntensity);
    col += endLight * endHalo;
    col += vortexEmission(vec3(0.0), 0.0, vec3(0.0), 0.0, vec3(0.0), 0.0, vec3(0.0), 0.0, endLight * endLight, endCore);

    // Light shafts: one set of rays that radiate from the end light down the nave, lit in the haze (more of it the
    // farther the ray travels, and thinning toward the screen's edge), tinted by the lead's hue. The rays turn with the
    // travel and sway phases, whole-number multiples of them, so they never jump when the phases wrap. Only the lead's
    // level and the slow intensity scale them, and the lead's weight is at most its old beams' 0.5.
    float rayAngle = atan(axisUv.y, dot(axisUv, axisUv) > 1e-12 ? axisUv.x : 1e-6);
    float rays = pow(0.5 + 0.5 * sin(rayAngle * 6.0 + sin(rayAngle * 3.0 + uBeamPhase) * 1.2 + uTimePhase), 4.0);
    float reach = exp(-axisOff * 1.4) * (0.35 + 0.65 * haze);
    float shaft = rays * reach * (1.0 + 0.6 * uIntensity);
    col += mix(endLight, hue(uLeadHue), 0.6) * shaft * (0.2 + 0.5 * uLead) * uShaftStrength;

    col *= uBrightness;

#ifdef HDR_OUTPUT
    // The enhanced look: linear and unclamped, so the bloom pass can see how far above white a flash goes.
    gl_FragColor = vec4(col, 1.0);
#else
    gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.4545)), 1.0);
#endif
}
`;
