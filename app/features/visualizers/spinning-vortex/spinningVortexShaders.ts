import {
    CLEARANCE_RADIUS,
    CLEARANCE_SOFTNESS,
    HELIX_PITCH,
    HELIX_RIB_COUNT,
    HELIX_RIB_INSET,
    HELIX_RIB_RADIUS,
    TWO_PI,
} from './spinningVortexConfig';

// Scales the helical ribs' distance so its gradient stays at or below 1 where the march reaches (the wall uses 0.7 for
// the same reason). The ribs' sideways distance grows with the angle, and the ellipse scaling and the twist stretch it.
export const HELIX_SCALE = 0.6;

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
// tint, cz, ribMask and col are in scope, and before the emissive rib glow, strobe, fissures and frost.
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
varying vec2 vUv;

const float MAX_DIST = 60.0;
const float CLEARANCE_RADIUS = ${glslFloat(CLEARANCE_RADIUS)};
const float CLEARANCE_SOFTNESS = ${glslFloat(CLEARANCE_SOFTNESS)};
const float HELIX_PITCH = ${glslFloat(HELIX_PITCH)};
const float HELIX_RIB_RADIUS = ${glslFloat(HELIX_RIB_RADIUS)};
const float HELIX_RIB_INSET = ${glslFloat(HELIX_RIB_INSET)};
const float HELIX_SECTOR = ${glslFloat(TWO_PI / HELIX_RIB_COUNT)};
const float HELIX_SCALE = ${glslFloat(HELIX_SCALE)};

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

// The nave's own shape for one variant. Positive in the open space, negative inside stone.
float variantSdf(vec3 p, float cz, int id) {
    float radius = 3.2 + uWallHeave;
    float height = 3.0 + uVaultHeave;
    float ribW = 0.28;
    float rib = (0.55 + uRibPush) * (1.0 - smoothstep(0.0, ribW, abs(cz)));
    vec2 q = p.xy;
    float len;
    if (id == 2) {
        // Pointed arches: a blend between the round and a diamond cross section.
        len = mix(length(q * vec2(1.0, radius / height)), (abs(q.x) + max(q.y, 0.0) * radius / height) * 0.82
            + max(-q.y, 0.0) * 0.6, 0.55);
    } else {
        len = length(q * vec2(1.0, radius / height));
    }
    float d = (radius - rib - len) * 0.7;
    if (id == 0) {
        // Three ice ribs wind along the wall. The angle is folded into one sector around the nearest rib, so the
        // ribs repeat exactly, and the sideways distance is measured along the wall (tilted by the pitch) at the
        // point's own radius, which keeps the distance finite near the axis instead of blowing up there.
        float ringRadius = radius - HELIX_RIB_INSET;
        float phase = HELIX_PITCH * (p.z + uRibTravel);
        float ang = atan(p.y, p.x) - phase;
        ang = mod(ang + 0.5 * HELIX_SECTOR, HELIX_SECTOR) - 0.5 * HELIX_SECTOR;
        float along = ang * min(len, ringRadius) / sqrt(1.0 + ringRadius * ringRadius * HELIX_PITCH * HELIX_PITCH);
        float helix = (length(vec2(len - ringRadius, along)) - HELIX_RIB_RADIUS) * HELIX_SCALE;
        d = min(d, helix);
    } else if (id == 1) {
        // Spires hanging from the vault between the ribs.
        float cz2 = ribCell(p.z + 0.5 * uSpacing);
        float r = mix(0.04, 0.45, clamp((p.y + height) / (height * 1.2), 0.0, 1.0)) ;
        float spire = max(length(vec2(p.x, cz2)) - r, -p.y - 0.2);
        d = min(d, spire * 0.8);
    }
    return d;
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

// Cold crystal palette for the three variants, crossfaded with the same blend as the shape.
vec3 variantTint(float id) {
    if (id < 0.5) return vec3(0.30, 0.38, 0.50);
    if (id < 1.5) return vec3(0.36, 0.30, 0.50);
    return vec3(0.28, 0.46, 0.46);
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
        float ribMask = 1.0 - smoothstep(0.1, 0.34, abs(cz));

        // A headlamp at the camera lights the stone; kicks add a local glow close to it.
        float dist = length(p - ro);
        float lamp = 1.0 / (1.0 + 0.05 * dist * dist);
        float diff = max(dot(n, -rd), 0.0);
        col = tint * (0.12 + 1.1 * diff * lamp);
        col += tint * uKickGlow * uGlow * 1.2 * exp(-dist * 0.35) * diff;

        ${ENHANCED_SHADING_MARKER}

        // Rib crystal glows faintly; the scene-wide strobe is driven by flash only.
        col += tint * 0.6 * ribMask * 0.4 * uGlow;
        col += vec3(0.7, 0.85, 1.0) * ribMask * uStrobe * uGlow * 1.4;
        col *= 1.0 + 0.35 * uStrobe;

        // Orange fissures: thin bright cracks, strength from the snare.
        float crack = abs(sin(p.z * 1.7 + sin(p.x * 3.1 + p.y * 2.3) * 1.4 + sin(p.y * 5.0) * 0.5));
        float fissure = (1.0 - smoothstep(0.0, 0.06, crack)) * uFissure;
        col += vec3(1.0, 0.42, 0.08) * fissure * 2.2;

        // Cyan frost: small high-frequency glints that blink.
        vec3 cell = floor(p * 14.0);
        float glint = step(0.93 - 0.06 * uFrost, hash31(cell + uGlintTick));
        col += vec3(0.5, 1.0, 1.0) * glint * uFrost * 1.5 * diff;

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
