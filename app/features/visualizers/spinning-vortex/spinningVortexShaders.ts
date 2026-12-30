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
    RIB_SPACING,
    RING_RIB_DEPTH,
    RING_RIB_HALF_WIDTH,
    TWO_PI,
    WINDOW_ARC_OFFSET,
    WINDOW_ARC_RADIUS,
    WINDOW_DEPTH,
    WINDOW_FACETS,
} from './spinningVortexConfig';
import { VORTEX_PALETTE_GLSL } from './spinningVortexPalette';

// How fast the snare's wave of light runs down the walls and the ribs, in world units per second of snareAge. It crosses the near
// nave (about 30 units before the fog takes it) in about three quarters of a second, so each hit reads as one sweep.
export const RIB_PULSE_SPEED = 40;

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
// tint, ribColor, ribBacklight, cz, ribAmt, ribMask, tp (the twisted point with the wrapped travel in z), panelMask
// (0..1, the soft glow of the wall panel at the point, 0 on the ribs) and col are in scope (so are pal, the palette's hue at
// the point, and wallUv), and before the emissive rib glow, strobe, snare light and frost.
export const ENHANCED_DECLARATIONS_MARKER = '// @enhanced-surface-declarations';
export const ENHANCED_SHADING_MARKER = '// @enhanced-surface-shading';

export const MARCH_FRAGMENT = /* glsl */ `
uniform vec2 uTan;          // tan(fov / 2) scaled by the aspect ratio in x
uniform float uRibTravel;  // travel wrapped to the rib spacing, so ribs repeat exactly
uniform float uBeamPhase;  // the beams' travel phase, wrapped to 2pi
uniform float uRayPhase;   // the end light's main ray set, turning, wrapped to 2pi
uniform float uRayCounter; // its counter-turning ray set, wrapped to 2pi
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
// Seconds since the newest snare onset (the hub's snareAge), for the band of light it sends down the ribs.
uniform float uSnareAge;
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
const float WALL_TAU = ${glslFloat(TWO_PI)};
const float RIB_PULSE_SPEED = ${glslFloat(RIB_PULSE_SPEED)};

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
    return max(max(abs(v.x), abs(v.y)), (abs(v.x) + abs(v.y)) * ${glslFloat(OCT_DIAGONAL)});
}

// The nave's own shape for one variant, as two parts so the material can tell them apart. Both are positive in the open
// space and negative inside stone: wall is the octagonal wall (variant 1 also cuts its lancet windows into it) and
// rib is every rib of the variant, hard-edged stone beams that stand in the nave.
void variantParts(vec3 p, float cz, int id, out float wall, out float rib) {
    float radius = ${glslFloat(NAVE_RADIUS)} + uWallHeave;
    float height = ${glslFloat(NAVE_HEIGHT)} + uVaultHeave;
    vec2 q = p.xy;
    float len;
    if (id == 2) {
        // Pointed arches: a blend between the octagon and a diamond cross section.
        len = mix(oct(q * vec2(1.0, radius / height)), (abs(q.x) + max(q.y, 0.0) * radius / height) * ${glslFloat(ARCH_DIAMOND_WIDTH)}
            + max(-q.y, 0.0) * ${glslFloat(ARCH_DIAMOND_FLOOR)}, ${glslFloat(ARCH_DIAMOND_BLEND)});
    } else {
        len = oct(q * vec2(1.0, radius / height));
    }
    wall = (radius - len) * ${glslFloat(NAVE_SDF_SCALE)};
    // Ring ribs: a box in (z, radial) space with a square profile, standing 0.55 plus the push inward from the wall.
    // The 0.7 keeps the gradient at or below 1 like the wall's.
    float depth = ${glslFloat(RING_RIB_DEPTH)} + uRibPush;
    vec2 box = abs(vec2(cz, len - (radius - 0.5 * depth))) - vec2(RING_RIB_HALF_WIDTH, 0.5 * depth);
    rib = (length(max(box, 0.0)) + min(max(box.x, box.y), 0.0)) * ${glslFloat(NAVE_SDF_SCALE)};
    if (id == 0) {
        // Three ice ribs wind along the wall. The angle is folded into one sector around the nearest rib, so the
        // ribs repeat exactly, and the sideways distance is measured along the wall (tilted by the pitch) at the
        // point's own radius, which keeps the distance finite near the axis instead of blowing up there.
        float ringRadius = radius - HELIX_RIB_INSET;
        float phase = HELIX_PITCH * (p.z + uRibTravel);
        float ang = atan(p.y, dot(p.xy, p.xy) > ${AXIS_EPSILON.toExponential()} ? p.x : ${AXIS_OFFSET.toExponential()}) - phase;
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
        float ang = atan(p.y, dot(p.xy, p.xy) > ${AXIS_EPSILON.toExponential()} ? p.x : ${AXIS_OFFSET.toExponential()});
        ang = mod(ang + 0.5 * WINDOW_SECTOR, WINDOW_SECTOR) - 0.5 * WINDOW_SECTOR;
        float along = ang * min(len, radius);
        float slot = min(WINDOW_ARC_RADIUS - length(vec2(cz2 - WINDOW_ARC_OFFSET, along)),
            WINDOW_ARC_RADIUS - length(vec2(cz2 + WINDOW_ARC_OFFSET, along)));
        float recess = min(slot, radius + WINDOW_DEPTH - len) * ${glslFloat(NAVE_SDF_SCALE)};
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
    if (uMix > ${glslFloat(BLEND_EPSILON)}) {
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
    float radius = ${glslFloat(NAVE_RADIUS)} + uWallHeave;
    float height = ${glslFloat(NAVE_HEIGHT)} + uVaultHeave;
    vec2 q = tp.xy;
    float len = oct(q * vec2(1.0, radius / height));
    if (id == 2) {
        len = mix(len, (abs(q.x) + max(q.y, 0.0) * radius / height) * ${glslFloat(ARCH_DIAMOND_WIDTH)} + max(-q.y, 0.0) * ${glslFloat(ARCH_DIAMOND_FLOOR)}, ${glslFloat(ARCH_DIAMOND_BLEND)});
    }
    float depth = ${glslFloat(RING_RIB_DEPTH)} + uRibPush;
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
// the wrapped travel, and mod() keeps the value small.
vec2 wallCoord(vec3 tp) {
    float a = atan(tp.y, dot(tp.xy, tp.xy) > 1e-12 ? tp.x : 1e-6) * (1.0 / WALL_TAU) + 0.5;
    return vec2(a, mod(tp.z, RIB_SPACING) / RIB_SPACING);
}

// The walls are eight flat facets, each lit from behind like a stained-glass panel between two ribs. Returns the panel's
// glow at a wall coordinate (1 in its middle, falling smoothly to 0 at the facet's edges and at the ribs) and, through
// facet, which of the eight it is. The falloff is wide on purpose: the march renders at half the screen's resolution,
// so a thin line or a sharp edge would show its pixels, and a broad soft shape never does. The octagon's faces are
// centered on the axes and the diagonals, so a facet's middle sits at a whole multiple of 45 degrees.
float wallPanel(vec2 wallUv, out float facet) {
    float u = (wallUv.x - 0.5) * 8.0;
    facet = mod(floor(u + 0.5), 8.0);
    float across = 1.0 - smoothstep(0.05, 0.38, abs(u - floor(u + 0.5)));
    float along = smoothstep(0.05, 0.35, wallUv.y) * (1.0 - smoothstep(0.65, 0.95, wallUv.y));
    return across * along;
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
    vec3 fogColor = vortexPalette(1.0, uTimePhase / WALL_TAU, tint, uLeadHue, uIntensity) * 0.16;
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

        // The wall panels, laid out in the twisted frame. tp.z includes the wrapped travel and every bay between two ribs
        // is the same, so the panels travel with the nave and land on themselves when the travel wraps. panelMask is the
        // panel's soft glow, 0 on the ribs.
        vec3 tp = twistedFrame(p);
        tp.z += uRibTravel;
        vec2 wallUv = wallCoord(tp);
        float facet;
        float panelMask = wallPanel(wallUv, facet) * (1.0 - ribAmt);
        // Each facet takes its own hue from the palette (warm near, cool far, pulled toward the variant), so the ring of
        // panels reads as stained glass. The hue changes only where the glow has already fallen to 0.
        // Half the ribs' saturated variant hue and half the palette, cubed and brought back to a unit peak: the palette
        // alone is pastel, and pastel panels over that much of the frame made the walls read as a gray haze. The panels
        // stay in the variant's color family, as deep stained glass, and each facet still shifts its hue a little.
        vec3 panelColor = vortexPalette(clamp(t / 40.0, 0.0, 1.0), facet / 8.0, tint, uLeadHue, uIntensity);
        panelColor = mix(ribColor, panelColor, 0.5);
        panelColor = vortexUnit(panelColor * panelColor * panelColor);

        // The palette's hue here: warm near the camera, cool far away, pulled toward the variant and the lead. Only the
        // wrapped travel, the angle and the slow intensity move it.
        vec3 pal = vortexPalette(clamp(t / 40.0, 0.0, 1.0), tp.z / RIB_SPACING + wallUv.x, tint, uLeadHue, uIntensity);

        // The walls are a dark, saturated indigo that takes a little of the palette; the ribs are dark glass bodies in the
        // variant's hue.
        vec3 slate = vec3(0.04, 0.0, 0.16) + pal * pal * 0.05;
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

        // The snare's light: one wave of light per hit that runs away from the camera down the whole nave. Its front is
        // RIB_PULSE_SPEED times the seconds since the hit (the hub's snareAge), on the walls as a broad soft ring that
        // lights the panels most, and on the ribs as a band along the lit outlines. The snare drives it and the intensity
        // boosts it, as the old wall reaction did, and it fades as the snare layer decays with the hit's age. Each part
        // saturates at 1, the walls take at most 0.35 of the snare's bound (the ring covers far more of the frame than a
        // thin line), and the walls and the ribs never overlap, so together they stay under the 2.0 linear bound.
        float snare = uFissure * (1.0 + 1.5 * uIntensity);
        float pulseFront = 1.0 + RIB_PULSE_SPEED * uSnareAge;
        float pulseOffset = dist - pulseFront;
        float ribWidth = 0.8 + 0.04 * pulseFront;
        float wallWidth = 1.6 + 0.08 * pulseFront;
        float ribSnare = clamp(1.5 * uFissure, 0.0, 1.0) * exp(-pulseOffset * pulseOffset / (ribWidth * ribWidth))
            * clamp(0.15 + outline, 0.0, 1.0);
        float wallSnare = (1.0 - exp(-snare * 2.5)) * exp(-pulseOffset * pulseOffset / (wallWidth * wallWidth))
            * (0.35 + 0.65 * panelMask);
        float snareWeight = mix(0.35 * wallSnare * (1.0 - ribAmt), ribSnare, ribAmt);
        vec3 snareColor = mix(panelColor, vortexUnit(mix(ribColor, endLight, 0.35) + 0.1), ribAmt);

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

        // The panels glow softly at rest and swell with the slow intensity; the snare light, frost and strobe keep their
        // own drivers (snare, hats, flash), and every term stays under its bound. The vein weight reads only panelMask,
        // the intensity and the depth, never a fast input.
        float veinWeight = panelMask * (0.06 + 0.16 * uIntensity) * (1.0 - 0.5 * clamp(t / 40.0, 0.0, 1.0));
        col += vortexEmission(
            panelColor, veinWeight,
            snareColor, snareWeight,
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
    // The flare: two ray sets turning in opposite directions (see RAY_TURN_RATE), whole multiples of the angle plus the
    // wrapped phases, so they never jump. Where they cross the light twinkles. Their weights sum to at most 1, so the
    // shafts below are never brighter than the single set was, and the halo takes the same spokes, dimmed by at most a
    // fifth between them, so the corona turns with the rays instead of sitting still.
    float rayAngle = atan(axisUv.y, dot(axisUv, axisUv) > 1e-12 ? axisUv.x : 1e-6);
    float rayMain = pow(0.5 + 0.5 * sin(rayAngle * 6.0 + sin(rayAngle * 3.0 + uBeamPhase) * 1.2 + uTimePhase + uRayPhase), 4.0);
    float rayCounter = pow(0.5 + 0.5 * sin(rayAngle * 4.0 - uRayCounter + 1.3), 6.0);
    float rays = 0.65 * rayMain + 0.35 * rayCounter;
    // The flare pulses with the rest of the end light: the enhanced bloom lifts the end light on the hub's flash, so the
    // halo and the rays lift with the same flash, by at most a fifth (half the flash measured more flashes than the old look). The flash is the one scene-wide pulse (capped at
    // MAX_FLASHES_PER_SECOND), and the core stays inside its own bound.
    float flarePulse = 1.0 + 0.2 * uStrobe;
    float endHalo = exp(-axisOff * 3.0) * 0.3 * haze * (1.0 + 0.5 * uIntensity) * (0.8 + 0.2 * rays) * flarePulse;
    col += endLight * endHalo;
    col += vortexEmission(vec3(0.0), 0.0, vec3(0.0), 0.0, vec3(0.0), 0.0, vec3(0.0), 0.0, endLight * endLight, endCore);

    // Light shafts: one set of rays that radiate from the end light down the nave, lit in the haze (more of it the
    // farther the ray travels, and thinning toward the screen's edge), tinted by the lead's hue. The rays turn with the
    // travel and sway phases, whole-number multiples of them, so they never jump when the phases wrap. Only the lead's
    // level and the slow intensity scale them, and the lead's weight is at most its old beams' 0.5.
    float reach = exp(-axisOff * 1.4) * (0.35 + 0.65 * haze);
    float shaft = rays * reach * (1.0 + 0.6 * uIntensity) * flarePulse;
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
