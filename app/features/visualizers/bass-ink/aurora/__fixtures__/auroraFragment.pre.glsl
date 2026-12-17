
#define MAX_LAYERS 4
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

float layerPeriod(int i) {
    if (i == 0) return 8.0;
    if (i == 1) return 11.0;
    if (i == 2) return 14.0;
    return 18.0;
}

float layerCells(int i) {
    if (i == 0) return 1.2;
    if (i == 1) return 1.4;
    if (i == 2) return 1.6;
    return 1.8;
}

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

void main() {
    vec2 ndc = vUv * 2.0 - 1.0;
    float sway = TAU * uSway;
    float rise = 0.1 + 0.22 * uHeight;
    float foldAmount = 0.12 + (0.5 - 0.12) * uRipple;
    float rayDensity = 6.0;
    float fineDensity = rayDensity * 3.0;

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
        float cell = ndc.x * uAspect * layerCells(i) + uParallax * period + uDrift * period;
        cell += 0.35 * sin(sway + fi * 1.9);
        float drift = 0.6 * cos(sway + fi * 1.3);
        // The fold ripple bends the curtain itself (which stretches are lit and where the ribbon runs), while the rays
        // only lean with a small share of it: rays that followed the whole fold snaked sideways like ribbons, and real
        // aurora rays hang nearly straight.
        float fold = foldAmount * sin(vUv.y * 5.5 * (1.0 + uRipple) + sway + fi * 2.3);
        float folded = cell + fold;
        float rayCell = cell + 0.08 * fold;
        // Every noise below reads the same periodic lattice (or a whole multiple of it), so the parallax wrap stays
        // seamless. Along the curtain: which stretches are lit, and how the ribbon bends up and down.
        float along = smoothstep(0.3, 0.75, periodicNoise(vec2(folded, fi * 7.31 + drift), period));
        float bend = periodicNoise(vec2(folded, fi * 5.13 + 40.0 + drift), period);
        float ribbon = 0.24 + 0.2 * (bend - 0.5) - 0.08 * (1.0 - depth);
        // The rays: thin vertical striations, a few bright and most faint, each setting how high its column rises.
        float ray = periodicNoise(vec2(rayCell * rayDensity, fi * 3.17), period * rayDensity);
        float rays = 0.2 + 0.8 * pow(ray, 2.0);
        if (uRays > 0.0) {
            float fine = periodicNoise(vec2(rayCell * fineDensity, fi * 9.71), period * fineDensity);
            rays *= mix(1.0, 0.4 + 1.2 * fine, 0.6 * uRays);
        }
        float columnRise = rise * (0.4 + 0.6 * ray);
        // A crisp lower edge and a long fade upward: aurora hangs from its ribbon like a lit curtain.
        float d = vUv.y - ribbon;
        float vertical = d < 0.0 ? exp(d / 0.015) : exp(-d / columnRise);
        float light = along * rays * vertical * mix(0.45, 1.0, depth);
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
    }

    // The middle of the screen is where the cloud is: keep it dark. The disc is round in screen space.
    float centerDistance = length(vec2(ndc.x * uAspect, ndc.y));
    float mask = smoothstep(0.48, 0.9299999999999999, centerDistance);

    // A hue rotation can push a channel below 0, and an additive blend would then take light away from the ink.
    vec3 c = max(hueRotate(sum, uHueShift), 0.0) * (mask * uIntensity * 0.55);
    // The cap applies to the sum of the layers, so stacked layers cannot add up past what the look allows. It uses the
    // Rec.601 weights because that is the luma UnrealBloom's high pass measures, so the cap bounds what bloom sees. It is
    // a soft knee (cap * (1 - exp(-luma / cap))), which never reaches the cap: a hard clip flattened every bright fold
    // into one even blob with a sharp edge where its fade finally dropped below the cap.
    float luma = dot(c, vec3(0.299, 0.587, 0.114));
    c *= uMaxLuma * (1.0 - exp(-luma / uMaxLuma)) / max(luma, 1e-5);
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
}
