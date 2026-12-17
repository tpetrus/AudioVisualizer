import { auroraCurtainConfig as config, maxLayerCount } from './auroraCurtainConfig';

// GLSL needs a decimal point on every float literal; String(8) would be "8" and fail to compile.
export function glslFloat(value: number): string {
    return Number.isInteger(value) ? `${value}.0` : String(value);
}

// The per-layer constants as a function of the layer index, because indexing a constant array by the loop counter is
// less portable than an if chain, and the chain is at most a handful of entries.
function layerFunction(name: string, values: readonly number[]): string {
    const last = values.length - 1;
    const lines = values.slice(0, last).map((v, i) => `    if (i == ${i}) return ${glslFloat(v)};`);
    return `float ${name}(int i) {\n${lines.join('\n')}\n    return ${glslFloat(values[last])};\n}`;
}

// The largest layer count in the table; the fragment loop never runs past it and uLayers only breaks out earlier.
export const AURORA_MAX_LAYERS = maxLayerCount();

// The vertex shader writes clip space directly, so the quad fills the screen whatever the camera does. z = w = 1 puts
// it on the far plane, behind everything the cloud draws (and depth testing is off anyway).
export const auroraVertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

// Everything the fragment shader declares before main(): the define, constants, uniforms, the vUv varying and the helper
// functions. It is its own export so a second aurora shape (a tunnel) can reuse the same layer maths and uniforms
// without copying them; the curtain's assembled source below must stay byte-identical to what it was before the split.
// Value noise on a lattice whose x index wraps modulo `period` (a whole number of cells), so shifting x by exactly one
// period gives the same picture. That is what makes the camera parallax seamless when it wraps from 1 to 0.
export const auroraFragmentPrelude = /* glsl */ `
#define MAX_LAYERS ${AURORA_MAX_LAYERS}
const float TAU = 6.28318530718;

uniform float uIntensity;
uniform float uHeight;
uniform float uRipple;
uniform float uSway;
uniform float uDrift;
uniform float uHueShift;
uniform float uTintMix;
uniform float uParallax;
uniform float uAspect;
uniform int uLayers;
uniform float uRays;
uniform float uMaxLuma;
uniform vec3 uTint0;
uniform vec3 uTint1;
uniform vec3 uTint2;
uniform vec3 uPrevTint0;
uniform vec3 uPrevTint1;
uniform vec3 uPrevTint2;
varying vec2 vUv;

${layerFunction('layerPeriod', config.periods)}

${layerFunction('layerCells', config.cellsPerUnit)}

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float periodicNoise(vec2 p, float period) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float x0 = mod(cell.x, period);
    float x1 = mod(cell.x + 1.0, period);
    float a = hash21(vec2(x0, cell.y));
    float b = hash21(vec2(x1, cell.y));
    float c = hash21(vec2(x0, cell.y + 1.0));
    float d = hash21(vec2(x1, cell.y + 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// A rotation of the color about the gray axis, in turns: a cheap hue shift that keeps luminance nearly unchanged.
vec3 hueRotate(vec3 c, float turns) {
    float angle = TAU * turns;
    float cs = cos(angle);
    float sn = sin(angle);
    vec3 axis = vec3(0.57735027);
    return c * cs + cross(axis, c) * sn + axis * dot(axis, c) * (1.0 - cs);
}

// Far (depth 0) to near (depth 1) tint: core, the color between, then edge.
vec3 depthTint(float depth, vec3 t0, vec3 t1, vec3 t2) {
    return depth < 0.5 ? mix(t0, t1, depth * 2.0) : mix(t1, t2, depth * 2.0 - 1.0);
}

`;

// The layer loop as GLSL statements, with the two things that differ between aurora shapes left as parameters: the
// layer's horizontal lattice coordinate (cellExpr, which may read i, fi, period, ndc or any local the caller declared
// before this block) and the height the ribbon and fold are measured against (yExpr, vUv.y for the curtain). Plain
// string substitution keeps one copy of the layer maths for every shape; the result leaves `sum` for the finish below.
export function auroraLayerSum(cellExpr: string, yExpr: string): string {
    return `    float sway = TAU * uSway;
    float rise = ${glslFloat(config.riseMin)} + ${glslFloat(config.riseSpan)} * uHeight;
    float foldAmount = ${glslFloat(config.foldAmplitudeRest)} + (${glslFloat(config.foldAmplitude)} - ${glslFloat(config.foldAmplitudeRest)}) * uRipple;
    float rayDensity = ${glslFloat(config.rayDensity)};
    float fineDensity = rayDensity * ${glslFloat(config.fineRayDensity)};

    vec3 sum = vec3(0.0);
    for (int i = 0; i < MAX_LAYERS; i++) {
        if (i >= uLayers) break;
        float fi = float(i);
        float depth = uLayers > 1 ? fi / float(uLayers - 1) : 1.0;
        float period = layerPeriod(i);
        // The horizontal lattice coordinate: screen x, scaled, shifted by parallax times a whole period, by the sway
        // and by the drift: drift times one whole period, so the wrap at 1 is seamless too, and nearer layers
        // (longer periods) flow faster than far ones.
        // The fold ripple below moves with the sway phase, so it needs no clock and wraps seamlessly.
        float cell = ${cellExpr};
        cell += ${glslFloat(config.swayAmplitude)} * sin(sway + fi * 1.9);
        float drift = ${glslFloat(config.swayDrift)} * cos(sway + fi * 1.3);
        // The fold ripple bends the curtain itself (which stretches are lit and where the ribbon runs), while the rays
        // only lean with a small share of it: rays that followed the whole fold snaked sideways like ribbons, and real
        // aurora rays hang nearly straight.
        float fold = foldAmount * sin(${yExpr} * ${glslFloat(config.foldFrequency)} * (1.0 + uRipple) + sway + fi * 2.3);
        float folded = cell + fold;
        float rayCell = cell + ${glslFloat(config.rayLean)} * fold;
        // Every noise below reads the same periodic lattice (or a whole multiple of it), so the parallax wrap stays
        // seamless. Along the curtain: which stretches are lit, and how the ribbon bends up and down.
        float along = smoothstep(${glslFloat(config.bandLow)}, ${glslFloat(config.bandHigh)}, periodicNoise(vec2(folded, fi * 7.31 + drift), period));
        float bend = periodicNoise(vec2(folded, fi * 5.13 + 40.0 + drift), period);
        float ribbon = ${glslFloat(config.ribbonY)} + ${glslFloat(config.ribbonBend)} * (bend - 0.5) - ${glslFloat(config.farDrop)} * (1.0 - depth);
        // The rays: thin vertical striations, a few bright and most faint, each setting how high its column rises.
        float ray = periodicNoise(vec2(rayCell * rayDensity, fi * 3.17), period * rayDensity);
        float rays = 0.2 + 0.8 * pow(ray, ${glslFloat(config.rayContrast)});
        if (uRays > 0.0) {
            float fine = periodicNoise(vec2(rayCell * fineDensity, fi * 9.71), period * fineDensity);
            rays *= mix(1.0, 0.4 + 1.2 * fine, ${glslFloat(config.fineRayStrength)} * uRays);
        }
        float columnRise = rise * (0.4 + 0.6 * ray);
        // A crisp lower edge and a long fade upward: aurora hangs from its ribbon like a lit curtain.
        float d = ${yExpr} - ribbon;
        float vertical = d < 0.0 ? exp(d / ${glslFloat(config.footSoftness)}) : exp(-d / columnRise);
        float light = along * rays * vertical * mix(${glslFloat(config.farGain)}, 1.0, depth);
        // The color moves from the layer's own tint at the ribbon toward the opposite end of the palette at the top, as
        // real aurora shifts color with altitude.
        float up = clamp(d / columnRise, 0.0, 1.0);
        vec3 tintNow = mix(depthTint(depth, uTint0, uTint1, uTint2), depthTint(1.0 - depth, uTint0, uTint1, uTint2), up);
        vec3 tintBefore = mix(
            depthTint(depth, uPrevTint0, uPrevTint1, uPrevTint2),
            depthTint(1.0 - depth, uPrevTint0, uPrevTint1, uPrevTint2),
            up
        );
        sum += mix(tintBefore, tintNow, uTintMix) * light;
    }`;
}

// The tail every aurora shape shares: hue shift, the soft luma cap and the color-space conversion. It reads a `float
// mask` the caller declares first, because what is masked out (the curtain keeps the middle of the screen dark) is the
// one part that depends on the shape.
export const auroraFragmentFinish = /* glsl */ `    // A hue rotation can push a channel below 0, and an additive blend would then take light away from the ink.
    vec3 c = max(hueRotate(sum, uHueShift), 0.0) * (mask * uIntensity * ${glslFloat(config.gain)});
    // The cap applies to the sum of the layers, so stacked layers cannot add up past what the look allows. It uses the
    // Rec.601 weights because that is the luma UnrealBloom's high pass measures, so the cap bounds what bloom sees. It is
    // a soft knee (cap * (1 - exp(-luma / cap))), which never reaches the cap: a hard clip flattened every bright fold
    // into one even blob with a sharp edge where its fade finally dropped below the cap.
    float luma = dot(c, vec3(0.299, 0.587, 0.114));
    c *= uMaxLuma * (1.0 - exp(-luma / uMaxLuma)) / max(luma, 1e-5);
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>`;

// The curtain: the shared pieces around its own lattice coordinate (screen x, scaled, shifted by parallax and drift) and
// its own mask, which keeps the middle of the screen, where the cloud is, dark.
export const auroraFragmentShader = /* glsl */ `${auroraFragmentPrelude}void main() {
    vec2 ndc = vUv * 2.0 - 1.0;
${auroraLayerSum('ndc.x * uAspect * layerCells(i) + uParallax * period + uDrift * period', 'vUv.y')}

    // The middle of the screen is where the cloud is: keep it dark. The disc is round in screen space.
    float centerDistance = length(vec2(ndc.x * uAspect, ndc.y));
    float mask = smoothstep(${glslFloat(config.centerRadius)}, ${glslFloat(config.centerRadius + config.centerSoftness)}, centerDistance);

${auroraFragmentFinish}
}
`;
