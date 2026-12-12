// The enhanced look's GLSL and the two helpers that must agree with it. Import this module only from the lazy enhanced
// chunk: the basic look never ships this source (contract C3 in docs/plans/spinning-vortex/enhanced-contracts.md).
import { ENHANCED_DECLARATIONS_MARKER, ENHANCED_SHADING_MARKER, glslFloat } from '../spinningVortexShaders';
import { spinningVortexEnhancedConfig } from './spinningVortexEnhancedConfig';

const { lodDistance, normalStrength, triplanarSharpness, surfaceKnee, surfaceCap, stoneScale } =
    spinningVortexEnhancedConfig;

// The textures are 512 px and the stone's mean linear color (measured from the committed albedo), which is what far
// walls fade to so the detail never changes the average brightness.
const TEXTURE_SIZE = 512;
const STONE_MEAN = 'vec3(0.286, 0.364, 0.475)';

// Declarations: the uniforms, the cube-UV sampler of three's own PMREM layout, and the helpers. All of it sits behind
// ENHANCED_SURFACE, so a program built without the define is the basic one.
export const ENHANCED_DECLARATIONS = /* glsl */ `
#ifdef ENHANCED_SURFACE
uniform sampler2D uStoneAlbedo;
uniform sampler2D uStoneNormalRough;
uniform sampler2D uIceDetail;
uniform sampler2D envMap;
uniform float uEnvIntensity;
uniform float uSpecular;
uniform float uTexScale;
uniform float uEnhance;
uniform float uPixelFootprint;

// textureCubeUV and its helpers, which need ENVMAP_TYPE_CUBE_UV and the CUBEUV_* defines of the PMREM target.
#include <cube_uv_reflection_fragment>

const float ENH_PI = 3.14159265;
const float ENH_LOD_DISTANCE = ${glslFloat(lodDistance)};
const float ENH_NORMAL_STRENGTH = ${glslFloat(normalStrength)};
const float ENH_TRIPLANAR_SHARPNESS = ${glslFloat(triplanarSharpness)};
const float ENH_TEXTURE_SIZE = ${glslFloat(TEXTURE_SIZE)};
const float ENH_KNEE = ${glslFloat(surfaceKnee)};
const float ENH_CAP = ${glslFloat(surfaceCap)};
const float ENH_ICE_ROUGHNESS = 0.3;
const float ENH_ICE_F0 = 0.05;
const float ENH_STONE_F0 = 0.04;
const vec3 ENH_STONE_MEAN = ${STONE_MEAN};
const float ENH_STONE_SCALE = ${glslFloat(stoneScale)};

// Weights of the three projections from the normal: the x axis projects onto zy, y onto xz and z onto xy.
vec3 enhTriplanarWeights(vec3 tn) {
    vec3 w = pow(abs(tn) + 0.0001, vec3(ENH_TRIPLANAR_SHARPNESS));
    return w / (w.x + w.y + w.z);
}

// All three projections at an explicit LOD (no implicit derivatives, so it is safe inside the hit branch).
vec4 enhTriplanar(sampler2D tex, vec3 uvw, vec3 w, float lod) {
    return textureLod(tex, uvw.zy, lod) * w.x + textureLod(tex, uvw.xz, lod) * w.y + textureLod(tex, uvw.xy, lod) * w.z;
}

// The stone's tangent normal blended onto the geometric normal with the whiteout blend, per projection, in the twisted
// frame. The roughness rides in the normal map's alpha and is averaged with the same weights.
vec3 enhTriplanarNormal(vec3 uvw, vec3 w, vec3 nrm, float lod, float strength, out float rough) {
    vec4 sx = textureLod(uStoneNormalRough, uvw.zy, lod);
    vec4 sy = textureLod(uStoneNormalRough, uvw.xz, lod);
    vec4 sz = textureLod(uStoneNormalRough, uvw.xy, lod);
    rough = sx.a * w.x + sy.a * w.y + sz.a * w.z;
    vec3 nx = vec3((sx.xy * 2.0 - 1.0) * strength, sx.z * 2.0 - 1.0);
    vec3 ny = vec3((sy.xy * 2.0 - 1.0) * strength, sy.z * 2.0 - 1.0);
    vec3 nz = vec3((sz.xy * 2.0 - 1.0) * strength, sz.z * 2.0 - 1.0);
    nx = vec3(nx.xy + nrm.zy, abs(nx.z) * nrm.x);
    ny = vec3(ny.xy + nrm.xz, abs(ny.z) * nrm.y);
    nz = vec3(nz.xy + nrm.xy, abs(nz.z) * nrm.z);
    return normalize(nx.zyx * w.x + ny.xzy * w.y + nz.xyz * w.z);
}

// Compresses the brightest channel smoothly toward ENH_CAP, keeping the hue, so a highlight never reaches the bloom.
vec3 enhSoftCap(vec3 c) {
    float peak = max(c.r, max(c.g, c.b));
    if (peak <= ENH_KNEE) return c;
    float room = ENH_CAP - ENH_KNEE;
    float newPeak = ENH_KNEE + room * (1.0 - exp(-(peak - ENH_KNEE) / room));
    return c * (newPeak / peak);
}
#endif
`;

// Shading: replaces the basic headlamp color. It runs in the hit branch with p, n, rd, ro, t, dist, lamp, diff, tint, cz,
// ribMask and col in scope, and ends with the fade mix, so at uEnhance = 0 the color is the basic one.
export const ENHANCED_SHADING = /* glsl */ `
#ifdef ENHANCED_SURFACE
{
    // The twisted frame map() works in, so the stone is glued to the nave and the rib travel scrolls it.
    float enhAngle = uTwist * p.z;
    float enhC = cos(enhAngle);
    float enhS = sin(enhAngle);
    mat2 enhTwist = mat2(enhC, -enhS, enhS, enhC);
    vec3 tp = vec3(enhTwist * p.xy, p.z + uRibTravel);
    vec3 tn = vec3(enhTwist * n.xy, n.z);
    vec3 w = enhTriplanarWeights(tn);
    vec3 uvw = tp * uTexScale;

    // The LOD follows the pixel's footprint on the wall (a grazing view smears it), and far walls fade to the plain
    // tint so they stay calm.
    float lod = log2(max(1.0, t * uPixelFootprint * ENH_TEXTURE_SIZE * uTexScale / max(diff, 0.25)));
    float detail = 1.0 - smoothstep(0.55 * ENH_LOD_DISTANCE, ENH_LOD_DISTANCE, t);

    vec3 stone = mix(ENH_STONE_MEAN, enhTriplanar(uStoneAlbedo, uvw, w, lod).rgb, detail) * ENH_STONE_SCALE;
    vec4 iceTex = enhTriplanar(uIceDetail, uvw, w, lod);
    // Frost patches and the high spots of the ice height become ice; the rib rings always read as ice.
    float iceAmt = max(0.7 * ribMask, detail * smoothstep(0.6, 0.8, 0.5 * iceTex.r + 0.5 * iceTex.b));
    vec3 ice = vec3(0.42, 0.56, 0.68) * (0.85 + 0.3 * (iceTex.g - 0.13) * detail);
    // Each variant's own cold tint shifts the stone's hue without changing its brightness.
    vec3 tintShift = mix(vec3(1.0), tint / dot(tint, vec3(0.3333333)), 0.5);
    vec3 albedo = mix(stone, ice, iceAmt) * tintShift;

    float texRough;
    vec3 nT = enhTriplanarNormal(uvw, w, tn, lod, ENH_NORMAL_STRENGTH * detail * (1.0 - 0.6 * iceAmt), texRough);
    float roughness = mix(mix(0.74, texRough, detail), ENH_ICE_ROUGHNESS, iceAmt);
    // Back to the world frame with the transpose of the twist.
    vec3 nW = normalize(vec3(transpose(enhTwist) * nT.xy, nT.z));

    float ndv = max(dot(nW, -rd), 0.0);
    vec3 enhanced = albedo * (0.12 + 1.1 * ndv * lamp);

    // GGX for a headlamp: light and view are both -rd, so the half vector is -rd, N.H = N.V and the Fresnel is F0.
    float f0 = mix(ENH_STONE_F0, ENH_ICE_F0, iceAmt);
    float a = max(roughness * roughness, 0.05);
    float a2 = a * a;
    float denom = ndv * ndv * (a2 - 1.0) + 1.0;
    float ggxD = a2 / (ENH_PI * denom * denom);
    float k = (roughness + 1.0) * (roughness + 1.0) * 0.125;
    float ggxG = ndv / (ndv * (1.0 - k) + k);
    enhanced += vec3(ggxD * ggxG * ggxG / (4.0 * max(ndv, 0.05)) * f0 * uSpecular * lamp) * tintShift;

    // The room's light: a blurred lookup for the ambient and a lookup along the mirror direction for the reflection,
    // which only smooth ice shows much of.
    vec3 envAmbient = textureCubeUV(envMap, nW, 1.0).rgb;
    vec3 envReflect = textureCubeUV(envMap, reflect(rd, nW), roughness).rgb;
    float smoothness = 1.0 - roughness;
    float fresnel = (f0 + (1.0 - f0) * pow(clamp(1.0 - ndv, 0.0, 1.0), 5.0)) * smoothness * smoothness;
    enhanced += (albedo * envAmbient + envReflect * fresnel) * uEnvIntensity * tintShift;

    enhanced = enhSoftCap(enhanced);
    // The kick glow of the basic look, so the beat reads the same in both.
    enhanced += tint * uKickGlow * uGlow * 1.2 * exp(-dist * 0.35) * diff;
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
varying vec2 vUv;
${NEUTRAL_TONE_MAP}
void main() {
    vec3 col = texture2D(tHdr, vUv).rgb;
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

// The three CUBEUV_* defines three r186's WebGLProgram derives from the PMREM target's height (generateCubeUVSize), as
// the values it writes into the program. A raw ShaderMaterial gets them only if we pass them.
export function cubeUvDefines(imageHeight: number): Record<string, string | number> {
    const maxMip = Math.log2(imageHeight) - 2;
    return {
        CUBEUV_TEXEL_WIDTH: 1 / (3 * Math.max(Math.pow(2, maxMip), 7 * 16)),
        CUBEUV_TEXEL_HEIGHT: 1 / imageHeight,
        CUBEUV_MAX_MIP: `${maxMip}.0`,
    };
}
