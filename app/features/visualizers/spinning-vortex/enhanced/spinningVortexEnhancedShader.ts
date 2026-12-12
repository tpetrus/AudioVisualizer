// The enhanced look's GLSL and the two helpers that must agree with it. Import this module only from the lazy enhanced
// chunk: the basic look never ships this source (contract C3 in docs/plans/spinning-vortex/enhanced-contracts.md).
import { BLOCK_HEIGHT, BLOCK_LENGTH, BLOCK_ROWS, JOINT_WIDTH, TWO_PI } from '../spinningVortexConfig';
import { ENHANCED_DECLARATIONS_MARKER, ENHANCED_SHADING_MARKER, glslFloat } from '../spinningVortexShaders';
import { spinningVortexEnhancedConfig } from './spinningVortexEnhancedConfig';

const {
    lodDistance,
    normalStrength,
    triplanarSharpness,
    surfaceKnee,
    surfaceCap,
    stoneScale,
    iceRoughness,
    jointDarken,
    crystalBrighten,
    fractureGain,
    frostWhiten,
    iceReflect,
    reflectGain,
    rimStrength,
    grainGain,
    wallNormalGain,
} = spinningVortexEnhancedConfig;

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
const float ENH_ICE_ROUGHNESS = ${glslFloat(iceRoughness)};
const float ENH_JOINT_DARKEN = ${glslFloat(jointDarken)};
const float ENH_CRYSTAL_BRIGHTEN = ${glslFloat(crystalBrighten)};
const float ENH_FRACTURE_GAIN = ${glslFloat(fractureGain)};
const float ENH_FROST_WHITEN = ${glslFloat(frostWhiten)};
const float ENH_ICE_REFLECT = ${glslFloat(iceReflect)};
const float ENH_REFLECT_GAIN = ${glslFloat(reflectGain)};
const float ENH_GRAIN_GAIN = ${glslFloat(grainGain)};
const float ENH_WALL_NORMAL_GAIN = ${glslFloat(wallNormalGain)};
const vec3 ENH_LUMA = vec3(0.2126, 0.7152, 0.0722);
const vec3 ENH_SLATE = vec3(0.25, 0.27, 0.3);
const float ENH_RIM = ${glslFloat(rimStrength)};
const float ENH_BLOCK_ROW_ANGLE = ${glslFloat(TWO_PI / BLOCK_ROWS)};
const float ENH_BLOCK_HEIGHT = ${glslFloat(BLOCK_HEIGHT)};
const float ENH_BLOCK_LENGTH = ${glslFloat(BLOCK_LENGTH)};
const float ENH_JOINT_WIDTH = ${glslFloat(JOINT_WIDTH)};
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
// ribAmt, ribMask and col in scope, and ends with the fade mix, so at uEnhance = 0 the color is the basic one. The
// material split is ribAmt (contract C4): the walls are dark cut slate with no hue of their own, the ribs are cold
// crystal in the variant's hue.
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
    // slate so they stay calm.
    float lod = log2(max(1.0, t * uPixelFootprint * ENH_TEXTURE_SIZE * uTexScale / max(diff, 0.25)));
    float detail = 1.0 - smoothstep(0.55 * ENH_LOD_DISTANCE, ENH_LOD_DISTANCE, t);

    // The mortar joints again, with the basic shader's constants, so the masonry reads without the fissure glow.
    float enhRowPos = atan(tp.y, dot(tp.xy, tp.xy) > 1e-12 ? tp.x : 1e-6) / ENH_BLOCK_ROW_ANGLE;
    float enhRow = floor(enhRowPos);
    float enhAlong = tp.z / ENH_BLOCK_LENGTH + 0.5 * mod(enhRow, 2.0);
    float enhRowEdge = min(fract(enhRowPos), 1.0 - fract(enhRowPos)) * ENH_BLOCK_HEIGHT;
    float enhBlockEdge = min(fract(enhAlong), 1.0 - fract(enhAlong)) * ENH_BLOCK_LENGTH;
    float enhJoint = (1.0 - smoothstep(0.0, ENH_JOINT_WIDTH, min(enhRowEdge, enhBlockEdge))) * (1.0 - ribAmt);

    // Walls: the slate's own albedo and normal, neutral, with no hue from the variant.
    // Only the grain (the albedo's luminance against its mean) is taken from the texture; the color is a fixed cool
    // neutral, so the walls carry no hue of their own whatever the texture's tint.
    float grain = dot(enhTriplanar(uStoneAlbedo, uvw, w, lod).rgb, ENH_LUMA) / dot(ENH_STONE_MEAN, ENH_LUMA);
    float luma = 1.0 + (grain - 1.0) * ENH_GRAIN_GAIN * detail;
    vec3 slate = ENH_SLATE * ENH_STONE_SCALE * luma * (1.0 - ENH_JOINT_DARKEN * enhJoint);
    float texRough;
    vec3 nStone = enhTriplanarNormal(uvw, w, tn, lod, ENH_NORMAL_STRENGTH * ENH_WALL_NORMAL_GAIN * detail, texRough);
    float wallRough = mix(0.85, max(texRough, 0.7), detail);

    // Ribs: crystal in the variant's hue. The ice detail's G channel is the fine internal fractures and R a slight
    // frost whitening. Its height (B) is only used for a tiny normal, from one more explicit sample.
    vec4 iceTex = enhTriplanar(uIceDetail, uvw, w, lod);
    float fracture = clamp((iceTex.g - 0.13) * 8.0 * detail, -1.0, 1.0);
    vec3 crystal = pow(tint, vec3(1.5)) * (ENH_CRYSTAL_BRIGHTEN + ENH_FRACTURE_GAIN * fracture);
    crystal = mix(crystal, vec3(0.8, 0.9, 1.0) * dot(crystal, vec3(0.3333333)), ENH_FROST_WHITEN * iceTex.r * detail);

    float albedoMix = ribAmt;
    vec3 albedo = mix(slate, crystal, albedoMix);
    float roughness = mix(wallRough, ENH_ICE_ROUGHNESS, ribAmt);

    // The geometric normal on the ribs (they are smooth glass), the stone's on the walls; back to the world frame with
    // the transpose of the twist.
    vec3 nT = normalize(mix(nStone, tn, ribAmt));
    vec3 nW = normalize(vec3(transpose(enhTwist) * nT.xy, nT.z));

    float ndv = max(dot(nW, -rd), 0.0);
    vec3 enhanced = albedo * (0.12 + 1.1 * ndv * lamp);

    // GGX for a headlamp: light and view are both -rd, so the half vector is -rd, N.H = N.V and the Fresnel is F0.
    float f0 = mix(ENH_STONE_F0, ENH_ICE_F0, ribAmt);
    float a = max(roughness * roughness, 0.05);
    float a2 = a * a;
    float denom = ndv * ndv * (a2 - 1.0) + 1.0;
    float ggxD = a2 / (ENH_PI * denom * denom);
    float k = (roughness + 1.0) * (roughness + 1.0) * 0.125;
    float ggxG = ndv / (ndv * (1.0 - k) + k);
    float spec = ggxD * ggxG * ggxG / (4.0 * max(ndv, 0.05)) * f0 * uSpecular * lamp;
    enhanced += vec3(spec) * mix(vec3(0.35), mix(vec3(1.0), tint * 1.6, 0.35), ribAmt);

    // The room's light: a blurred lookup for the ambient (all the walls take) and a lookup along the mirror direction
    // for the reflection, which only the smooth crystal shows, with a Fresnel that grows toward grazing views.
    vec3 envAmbient = textureCubeUV(envMap, nW, 1.0).rgb;
    vec3 envReflect = textureCubeUV(envMap, reflect(rd, nW), roughness).rgb;
    float smoothness = 1.0 - roughness;
    float fresnel = f0 + (1.0 - f0) * pow(clamp(1.0 - ndv, 0.0, 1.0), 5.0);
    float reflectAmt = ribAmt * (ENH_ICE_REFLECT * fresnel + 0.1) * smoothness;
    enhanced += albedo * envAmbient * uEnvIntensity + envReflect * reflectAmt * uEnvIntensity * ENH_REFLECT_GAIN;
    // A faint rim in the crystal hue, so the ribs read as glass edges.
    enhanced += tint * pow(1.0 - ndv, 3.0) * ENH_RIM * ribAmt * lamp;

    enhanced = enhSoftCap(enhanced);
    // The kick glow of the basic look, so the beat reads the same in both.
    enhanced += mix(tint * 0.55, tint, ribAmt) * uKickGlow * uGlow * 1.2 * exp(-dist * 0.35) * diff;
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
