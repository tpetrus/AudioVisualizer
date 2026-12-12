import {
    BLOCK_HEIGHT,
    BLOCK_LENGTH,
    BLOCK_ROWS,
    CLEARANCE_RADIUS,
    CLEARANCE_SOFTNESS,
    HELIX_PITCH,
    HELIX_RIB_COUNT,
    HELIX_RIB_INSET,
    HELIX_RIB_RADIUS,
    HELIX_SCALE,
    JOINT_WIDTH,
    RIB_SPACING,
    RING_RIB_HALF_WIDTH,
    TWO_PI,
    WINDOW_ARC_OFFSET,
    WINDOW_ARC_RADIUS,
    WINDOW_DEPTH,
    WINDOW_FACETS,
} from './spinningVortexConfig';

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
// tint, cz, ribAmt, ribMask and col are in scope, and before the emissive rib glow, strobe, fissures and frost.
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
const float BLOCK_ROWS = ${glslFloat(BLOCK_ROWS)};
const float BLOCK_ROW_ANGLE = ${glslFloat(TWO_PI / BLOCK_ROWS)};
const float BLOCK_HEIGHT = ${glslFloat(BLOCK_HEIGHT)};
const float BLOCK_LENGTH = ${glslFloat(BLOCK_LENGTH)};
const float BLOCKS_PER_SPACING = ${glslFloat(RIB_SPACING / BLOCK_LENGTH)};
const float JOINT_WIDTH = ${glslFloat(JOINT_WIDTH)};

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

    vec3 fogColor = vec3(0.02, 0.03, 0.05);
    vec3 col = fogColor;
    vec3 tint = mix(variantTint(uFrom), variantTint(uTo), uMix);

    if (hit > 0.5) {
        vec3 p = ro + rd * t;
        vec3 n = normalAt(p);
        float cz = ribCell(p.z);
        float ribAmt = surfaceRib(p);
        float ribMask = ribAmt;

        // The walls are cut stone: an ashlar grid in the twisted frame. Rows are equal angles around the nave (32 of
        // them close the circle exactly, so there is no seam where atan wraps) and every other row is offset half a
        // block along z (running bond). The z coordinate includes the wrapped travel, and BLOCK_LENGTH divides the rib
        // spacing, so the joints travel with the nave and land on themselves at the wrap.
        vec3 tp = twistedFrame(p);
        float rowPos = atan(tp.y, dot(tp.xy, tp.xy) > 1e-12 ? tp.x : 1e-6) / BLOCK_ROW_ANGLE;
        float row = floor(rowPos);
        float alongPos = (tp.z + uRibTravel) / BLOCK_LENGTH + 0.5 * mod(row, 2.0);
        float rowEdge = min(fract(rowPos), 1.0 - fract(rowPos)) * BLOCK_HEIGHT;
        float blockEdge = min(fract(alongPos), 1.0 - fract(alongPos)) * BLOCK_LENGTH;
        float joint = (1.0 - smoothstep(0.0, JOINT_WIDTH, min(rowEdge, blockEdge))) * (1.0 - ribAmt);
        float block = hash31(vec3(mod(row, BLOCK_ROWS), mod(floor(alongPos), BLOCKS_PER_SPACING), 7.0));

        // Dark neutral slate walls, a little different from block to block with the joints darkened, against bright
        // cold crystal ribs in the variant's hue.
        vec3 slate = vec3(0.15, 0.16, 0.18) * (0.85 + 0.3 * block) * (1.0 - 0.35 * joint);
        // The crystal is squared so its hue is deeper than the glow's, which keeps the lit ribs from washing to white.
        vec3 albedo = mix(slate, tint * tint * 0.8, ribAmt);

        // A headlamp at the camera lights the stone; kicks add a local glow close to it.
        float dist = length(p - ro);
        float lamp = 1.0 / (1.0 + 0.05 * dist * dist);
        float diff = max(dot(n, -rd), 0.0);
        // A contact shadow: a point 0.35 off the surface is nearer to stone in a window recess and where a rib meets the
        // wall than it is above a plain facet, where the distance is 0.35 * 0.7 = 0.245.
        float open = clamp(map(p + n * 0.35) / 0.245, 0.0, 1.0);
        col = albedo * (0.12 + 1.1 * diff * lamp) * mix(0.4, 1.0, open);
        col += mix(tint * 0.55, tint, ribAmt) * uKickGlow * uGlow * 1.2 * exp(-dist * 0.35) * diff;

        ${ENHANCED_SHADING_MARKER}

        // Rib crystal glows faintly; the scene-wide strobe is driven by flash only. Only the ribs take either. The ribs
        // are whole surfaces now, covering about half the frame where the old ring bumps covered a sixth, so the strobe
        // is a third of what it was: a flash adds about the same light to the screen as before, and a large area never
        // flashes to white (the flash-safety point of the cap).
        col += tint * 0.6 * ribMask * 0.4 * uGlow;
        col += vec3(0.7, 0.85, 1.0) * ribMask * uStrobe * uGlow * 0.45;
        col *= 1.0 + 0.15 * uStrobe;

        // Glowing mortar joints between the blocks of the walls, strength from the snare.
        float fissure = joint * uFissure;
        col += vec3(1.0, 0.42, 0.08) * fissure * 2.2;

        // Cyan frost: small high-frequency glints that blink, mostly on the ribs.
        vec3 cell = floor(p * 14.0);
        float glint = step(0.93 - 0.06 * uFrost, hash31(cell + uGlintTick));
        col += vec3(0.5, 1.0, 1.0) * glint * mix(0.25, 1.0, ribAmt) * uFrost * 1.5 * diff;

        float fog = 1.0 - exp(-t * 0.035);
        col = mix(col, fogColor, fog);
    }

    // Stained-glass light shafts in the haze: angular beams tinted by the lead's hue.
    float depth = hit > 0.5 ? clamp(t / 40.0, 0.0, 1.0) : 1.0;
    float beams = pow(0.5 + 0.5 * sin(uv.x * 9.0 + sin(uv.y * 5.0 + uTimePhase) * 1.5 + uBeamPhase), 6.0);
    beams *= smoothstep(-0.6, 0.8, uv.y);
    col += hue(uLeadHue) * beams * uLead * 0.5 * depth;

    col *= uBrightness;

#ifdef HDR_OUTPUT
    // The enhanced look: linear and unclamped, so the bloom pass can see how far above white a flash goes.
    gl_FragColor = vec4(col, 1.0);
#else
    gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.4545)), 1.0);
#endif
}
`;
