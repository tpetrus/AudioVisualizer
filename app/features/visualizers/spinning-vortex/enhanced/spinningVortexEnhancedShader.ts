// The enhanced look's GLSL and the two helpers that must agree with it. Import this module only from the lazy enhanced
// chunk: the basic look never ships this source (contracts in docs/plans/spinning-vortex/enhance-contracts.md).
import { ENHANCED_DECLARATIONS_MARKER, ENHANCED_SHADING_MARKER, glslFloat } from '../spinningVortexShaders';
import { spinningVortexEnhancedConfig } from './spinningVortexEnhancedConfig';

const { surfaceKnee, surfaceCap, detailAmount, detailDistance, bodyDark, rimGlow, edgeGlow, veinGlow, specular } =
    spinningVortexEnhancedConfig;

// Declarations: the fade uniform and the helpers. All of it sits behind ENHANCED_SURFACE, so a program built without the
// define is the basic one. There is no sampler: the surface is analytic, so nothing is loaded and nothing is lit by a
// room.
export const ENHANCED_DECLARATIONS = /* glsl */ `
#ifdef ENHANCED_SURFACE
uniform float uEnhance;

const float ENH_KNEE = ${glslFloat(surfaceKnee)};
const float ENH_CAP = ${glslFloat(surfaceCap)};
const float ENH_DETAIL_AMOUNT = ${glslFloat(detailAmount)};
const float ENH_DETAIL_DISTANCE = ${glslFloat(detailDistance)};
const float ENH_BODY_DARK = ${glslFloat(bodyDark)};
const float ENH_RIM_GLOW = ${glslFloat(rimGlow)};
const float ENH_EDGE_GLOW = ${glslFloat(edgeGlow)};
const float ENH_VEIN_GLOW = ${glslFloat(veinGlow)};
const float ENH_SPECULAR = ${glslFloat(specular)};

// Smooth value noise that repeats every "period" cells in both directions (a whole number each), so it follows the
// wall's own wrapped coordinates and never pops when the travel wraps. hash31 is the basic shader's.
float enhNoise(vec2 uv, vec2 period) {
    vec2 q = uv * period;
    vec2 i = floor(q);
    vec2 f = q - i;
    f = f * f * (3.0 - 2.0 * f);
    float a = hash31(vec3(mod(i, period), 1.7));
    float b = hash31(vec3(mod(i + vec2(1.0, 0.0), period), 1.7));
    float c = hash31(vec3(mod(i + vec2(0.0, 1.0), period), 1.7));
    float d = hash31(vec3(mod(i + vec2(1.0, 1.0), period), 1.7));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// Compresses the brightest channel smoothly toward ENH_CAP, keeping the hue, so the dark body never reaches the glow.
vec3 enhSoftCap(vec3 c) {
    float peak = max(c.r, max(c.g, c.b));
    if (peak <= ENH_KNEE) return c;
    float room = ENH_CAP - ENH_KNEE;
    float newPeak = ENH_KNEE + room * (1.0 - exp(-(peak - ENH_KNEE) / room));
    return c * (newPeak / peak);
}
#endif
`;

// Shading: replaces the basic headlamp color. It runs in the hit branch with p, n, rd, ro, t, dist, lamp, diff, open,
// tint, pal, ribColor, ribBacklight, endLight, wallUv, crackMask, ribAmt, ribMask and col in scope, and ends with the
// fade mix, so at uEnhance = 0 the color is the basic one. The surface is dark, saturated glass and wall whose edges,
// rims and cracks glow in the palette (contract C1); every glow reads only the geometry, the depth and the slow
// intensity, so nothing here flashes (contract C2).
export const ENHANCED_SHADING = /* glsl */ `
#ifdef ENHANCED_SURFACE
{
    // A subtle surface detail from two octaves of periodic noise on the wall's wrapped coordinates, fading out with the
    // distance so the far nave stays calm instead of shimmering.
    float enhDetailFade = 1.0 - smoothstep(0.5 * ENH_DETAIL_DISTANCE, ENH_DETAIL_DISTANCE, t);
    float enhGrain = 0.6 * enhNoise(wallUv, vec2(6.0, 4.0)) + 0.4 * enhNoise(wallUv + 0.37, vec2(19.0, 12.0));
    float enhShadeVar = 1.0 + (enhGrain - 0.5) * 2.0 * ENH_DETAIL_AMOUNT * enhDetailFade;

    // Dark saturated bodies: the walls take a little of the palette and the cracks are darker still; the ribs are
    // glass with almost no light of their own in the variant's hue (their light is the rim below).
    vec3 enhWall = (vec3(0.03, 0.0, 0.14) + pal * pal * 0.07) * enhShadeVar * (1.0 - 0.6 * crackMask);
    vec3 enhBody = ribColor * ENH_BODY_DARK * enhShadeVar;
    vec3 enhAlbedo = mix(enhWall, enhBody, ribAmt);

    float enhShade = mix(diff, (diff + 0.5) / 1.5, ribAmt);
    vec3 enhanced = enhAlbedo * (0.15 + 1.2 * enhShade * lamp) * mix(0.4, 1.0, open);
    // A small headlamp highlight: light and view are both -rd, so the half vector is -rd and N.H is diff.
    enhanced += mix(vec3(0.5), ribColor, 0.5) * pow(diff, 24.0) * ENH_SPECULAR * lamp * mix(0.4, 1.0, ribAmt);
    enhanced = enhSoftCap(enhanced);

    // The glow lives on the ribs' edges, not on their faces. The nave is seen nearly down its axis, so most rib faces are
    // grazing and a plain fresnel would light them whole. A rib's edge is a rounded corner, where the normal leans both
    // along the nave (z) and across it (radial): both components are large only there, flat faces have one of them near
    // zero. The crevice where a rib meets the wall (the contact shadow's complement) glows too, and a tight fresnel
    // keeps the silhouettes lit. The floor under the lamp falloff keeps far ribs glowing, so depth reads as edges
    // receding in the fog and not only as a bright foreground.
    float enhRadial = abs(dot(n.xy, p.xy)) / max(length(p.xy), 0.001);
    float enhEdge = smoothstep(0.22, 0.6, min(enhRadial, abs(n.z)));
    float enhFresnel = pow(1.0 - diff, 6.0);
    // Squared and brought back to a unit peak, the rim keeps its hue when the tone map compresses it: a paler rim read
    // as near white on loud passages, which looked bright but lost the color the look is built on.
    vec3 enhRim = mix(ribColor, pal, 0.3);
    enhRim = vortexUnit(enhRim * enhRim / max(max(enhRim.r, max(enhRim.g, enhRim.b)), 0.001));
    float enhReach = 0.35 + 0.65 * lamp;
    enhanced += enhRim * (enhEdge * ENH_EDGE_GLOW + enhFresnel * ENH_RIM_GLOW + (1.0 - open) * 0.12 * ENH_EDGE_GLOW)
        * enhReach * ribAmt;
    enhanced += pal * pow(1.0 - diff, 3.0) * 0.12 * (1.0 - ribAmt);
    // The end light seen through the glass, in the lead's hue.
    enhanced += endLight * ribBacklight * (0.6 - 0.3 * diff) * (1.0 + 0.5 * uIntensity) * ribAmt * 0.35;
    // The veins: the cracks glow in the palette, above the bloom threshold. This adds to the basic veins that follow the
    // marker, and their weights sum to at most 1, so the veins stay inside their bound (contract C1).
    float enhVeinWeight = crackMask * ENH_VEIN_GLOW * (0.6 + 0.4 * uIntensity)
        * (1.0 - 0.5 * clamp(t / 40.0, 0.0, 1.0));
    enhanced += vortexEmission(pal, enhVeinWeight, vec3(0.0), 0.0, vec3(0.0), 0.0, vec3(0.0), 0.0, vec3(0.0), 0.0);

    // The kick glow of the basic look, so the beat reads the same in both.
    enhanced += mix(tint * 0.55, ribColor, ribAmt) * uKickGlow * uGlow * 1.2 * exp(-dist * 0.35) * diff;
    col = mix(col, enhanced, uEnhance);
}
#endif
`;

// Three's NeutralToneMapping (tonemapping_pars_fragment), with the exposure as an argument.
const NEUTRAL_TONE_MAP = /* glsl */ `
vec3 NeutralToneMap(vec3 color, float exposure) {
    const float StartCompression = 0.8 - 0.04;
    const float Desaturation = 0.15;
    color *= exposure;
    float x = min(color.r, min(color.g, color.b));
    float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
    color -= offset;
    float peak = max(color.r, max(color.g, color.b));
    if (peak < StartCompression) return color;
    float d = 1.0 - StartCompression;
    float newPeak = 1.0 - d * d / (peak + d - StartCompression);
    color *= newPeak / peak;
    float g = 1.0 - 1.0 / (Desaturation * (peak - newPeak) + 1.0);
    return mix(color, vec3(newPeak), g);
}
`;

// The enhanced look's output: the basic gamma picture and the tone-mapped one, mixed by the fade, so at uEnhance = 0 it
// is the basic output exactly. renderer.toneMapping is never touched; the tone map runs here, on the bloomed target.
export const ENHANCED_OUTPUT_FRAGMENT = /* glsl */ `
uniform sampler2D tHdr;
uniform float uEnhance;
uniform float uExposure;
uniform float uChromatic;
varying vec2 vUv;
${NEUTRAL_TONE_MAP}
void main() {
    // Edge-weighted chromatic aberration: red is pushed out and blue pulled in along the radial direction by
    // uChromatic * d^2, where d is 0 at the center and 1 at the corners, so the middle of the frame stays sharp and only
    // the outer frame fringes. It reads only the target and its own strength. At uChromatic 0 the three samples are the same
    // texel, which is the basic output exactly.
    vec2 fromCenter = vUv - 0.5;
    float edge = length(fromCenter) * 1.41421356;
    vec2 radial = fromCenter / max(length(fromCenter), 0.0001);
    vec2 shift = radial * (uChromatic * edge * edge);
    vec3 col = vec3(
        texture2D(tHdr, vUv + shift).r,
        texture2D(tHdr, vUv).g,
        texture2D(tHdr, vUv - shift).b
    );
    vec3 basic = pow(clamp(col, 0.0, 1.0), vec3(0.4545));
    vec3 toned = pow(clamp(NeutralToneMap(col, uExposure), 0.0, 1.0), vec3(0.4545));
    gl_FragColor = vec4(mix(basic, toned, uEnhance), 1.0);
}
`;

// Float64 port of NeutralToneMap above, line for line, for tests (and anything that needs the curve on the CPU).
// `out` may be the same array as `rgb`.
export function neutralToneMap(rgb: ArrayLike<number>, exposure: number, out: number[] | Float64Array): void {
    const startCompression = 0.8 - 0.04;
    const desaturation = 0.15;
    let r = rgb[0] * exposure;
    let g = rgb[1] * exposure;
    let b = rgb[2] * exposure;
    const x = Math.min(r, Math.min(g, b));
    const offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
    r -= offset;
    g -= offset;
    b -= offset;
    const peak = Math.max(r, Math.max(g, b));
    if (peak < startCompression) {
        out[0] = r;
        out[1] = g;
        out[2] = b;
        return;
    }
    const d = 1 - startCompression;
    const newPeak = 1 - (d * d) / (peak + d - startCompression);
    const scale = newPeak / peak;
    r *= scale;
    g *= scale;
    b *= scale;
    const mixAmount = 1 - 1 / (desaturation * (peak - newPeak) + 1);
    out[0] = r + (newPeak - r) * mixAmount;
    out[1] = g + (newPeak - g) * mixAmount;
    out[2] = b + (newPeak - b) * mixAmount;
}

// Replaces both markers of MARCH_FRAGMENT with the enhanced source. Throws when a marker is missing, so a change to the
// basic shader that drops one fails loudly (and the host keeps the basic look) instead of compiling a plain program.
export function injectEnhancedSurface(source: string): string {
    if (!source.includes(ENHANCED_DECLARATIONS_MARKER) || !source.includes(ENHANCED_SHADING_MARKER)) {
        throw new Error('The march shader has no enhanced-surface marker to inject into.');
    }
    // Function replacers, so a `$` in the GLSL is never read as a replacement pattern.
    return source
        .replace(ENHANCED_DECLARATIONS_MARKER, () => ENHANCED_DECLARATIONS)
        .replace(ENHANCED_SHADING_MARKER, () => ENHANCED_SHADING);
}
