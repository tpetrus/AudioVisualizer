// GLSL for the Tidepool Loom, one fragment shader per simulation pass. Every pass draws one fullscreen triangle with
// the same vertex shader. Velocity is in pool widths per second and the pool is the unit square, so a texel is one grid
// cell and the pressure maths below is in cell units.

// A fullscreen triangle: three vertices cover the clip square, so there is no diagonal seam.
export const VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Shared by the passes that write velocity or dye: keeps the length of the first three channels at or under a bound,
// and turns a NaN into 0 so one bad texel cannot spread.
const CLAMP_CHUNK = /* glsl */ `
vec3 clampLength(vec3 value, float limitLength) {
    if (!(length(value) < 1.0e6)) return vec3(0.0);
    float l = length(value);
    return l > limitLength ? value * (limitLength / l) : value;
}
`;

// Forces on the velocity: the gyre (a swirl around the center), the slosh (one push over the whole pool) and the
// kick's shock ring (an outward push on an annulus), then drag and the speed clamp.
export const FORCE_FRAGMENT = /* glsl */ `
uniform sampler2D tVelocity;
uniform float uDt;
uniform float uDrag;
uniform float uMaxSpeed;
uniform float uGyre;
uniform vec2 uSlosh;
uniform float uRingRadius;
uniform float uRingWidth;
uniform float uRingAccel;
varying vec2 vUv;
${CLAMP_CHUNK}
void main() {
    vec2 velocity = texture2D(tVelocity, vUv).xy;
    vec2 r = vUv - 0.5;
    float len = length(r);
    vec2 dir = len > 1.0e-4 ? r / len : vec2(0.0);
    float core = smoothstep(0.0, 0.12, len) * exp(-len * len * 6.0);
    vec2 accel = uGyre * vec2(-dir.y, dir.x) * core + uSlosh;
    float ring = exp(-pow((len - uRingRadius) / uRingWidth, 2.0));
    accel += dir * ring * uRingAccel;
    velocity += accel * uDt;
    velocity *= exp(-uDrag * uDt);
    gl_FragColor = vec4(clampLength(vec3(velocity, 0.0), uMaxSpeed).xy, 0.0, 1.0);
}
`;

// Adds a Gaussian splat along the segment A to B (a point when they are equal) to a target: dye color for the dye,
// a velocity in x and y for the water.
export const SPLAT_FRAGMENT = /* glsl */ `
uniform sampler2D tTarget;
uniform vec2 uA;
uniform vec2 uB;
uniform float uRadius;
uniform vec3 uColor;
uniform float uMax;
varying vec2 vUv;
${CLAMP_CHUNK}
void main() {
    vec2 ab = uB - uA;
    float denom = dot(ab, ab);
    float t = denom > 1.0e-8 ? clamp(dot(vUv - uA, ab) / denom, 0.0, 1.0) : 0.0;
    vec2 d = vUv - (uA + ab * t);
    float falloff = exp(-dot(d, d) / (uRadius * uRadius));
    vec3 base = texture2D(tTarget, vUv).xyz;
    gl_FragColor = vec4(clampLength(base + uColor * falloff, uMax), 1.0);
}
`;

// Semi-Lagrangian advection of any target by the velocity field, with a per-step decay and a clamp. The same shader
// moves the velocity itself and the dye.
export const ADVECT_FRAGMENT = /* glsl */ `
uniform sampler2D tVelocity;
uniform sampler2D tSource;
uniform float uDt;
uniform float uDecay;
uniform float uMax;
varying vec2 vUv;
${CLAMP_CHUNK}
void main() {
    vec2 velocity = texture2D(tVelocity, vUv).xy;
    vec3 value = texture2D(tSource, vUv - uDt * velocity).xyz * uDecay;
    gl_FragColor = vec4(clampLength(value, uMax), 1.0);
}
`;

// Velocity divergence with solid walls: outside the pool the normal velocity reflects.
export const DIVERGENCE_FRAGMENT = /* glsl */ `
uniform sampler2D tVelocity;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
    vec2 c = texture2D(tVelocity, vUv).xy;
    float l = texture2D(tVelocity, vUv - vec2(uTexel.x, 0.0)).x;
    float r = texture2D(tVelocity, vUv + vec2(uTexel.x, 0.0)).x;
    float b = texture2D(tVelocity, vUv - vec2(0.0, uTexel.y)).y;
    float t = texture2D(tVelocity, vUv + vec2(0.0, uTexel.y)).y;
    if (vUv.x - uTexel.x < 0.0) l = -c.x;
    if (vUv.x + uTexel.x > 1.0) r = -c.x;
    if (vUv.y - uTexel.y < 0.0) b = -c.y;
    if (vUv.y + uTexel.y > 1.0) t = -c.y;
    gl_FragColor = vec4(0.5 * (r - l + t - b), 0.0, 0.0, 1.0);
}
`;

// One Jacobi iteration of the pressure Poisson solve, clamped so a bad frame cannot wind the pressure up.
export const PRESSURE_FRAGMENT = /* glsl */ `
uniform sampler2D tPressure;
uniform sampler2D tDivergence;
uniform vec2 uTexel;
uniform float uMaxPressure;
varying vec2 vUv;
void main() {
    float l = texture2D(tPressure, vUv - vec2(uTexel.x, 0.0)).x;
    float r = texture2D(tPressure, vUv + vec2(uTexel.x, 0.0)).x;
    float b = texture2D(tPressure, vUv - vec2(0.0, uTexel.y)).x;
    float t = texture2D(tPressure, vUv + vec2(0.0, uTexel.y)).x;
    float divergence = texture2D(tDivergence, vUv).x;
    float p = clamp((l + r + b + t - divergence) * 0.25, -uMaxPressure, uMaxPressure);
    gl_FragColor = vec4(p, 0.0, 0.0, 1.0);
}
`;

// Subtracts the pressure gradient so the velocity is divergence free, then clamps the speed once more.
export const GRADIENT_FRAGMENT = /* glsl */ `
uniform sampler2D tVelocity;
uniform sampler2D tPressure;
uniform vec2 uTexel;
uniform float uMaxSpeed;
varying vec2 vUv;
${CLAMP_CHUNK}
void main() {
    float l = texture2D(tPressure, vUv - vec2(uTexel.x, 0.0)).x;
    float r = texture2D(tPressure, vUv + vec2(uTexel.x, 0.0)).x;
    float b = texture2D(tPressure, vUv - vec2(0.0, uTexel.y)).x;
    float t = texture2D(tPressure, vUv + vec2(0.0, uTexel.y)).x;
    vec2 velocity = texture2D(tVelocity, vUv).xy - 0.5 * vec2(r - l, t - b);
    gl_FragColor = vec4(clampLength(vec3(velocity, 0.0), uMaxSpeed).xy, 0.0, 1.0);
}
`;

// The oil-on-water look from above. The dye's length is the film thickness, which a cosine palette turns into
// interference colors (two palettes crossfaded by uPaletteMix); the lead's pigment tints it. The core pulse swells a
// drop in the middle that magnifies the film (uLens), the highs ripple it (uRipple) and their glints are small specular
// sparkles; the only whole-frame change is the uBrightness multiplier, which follows the flash alone.
export const DISPLAY_FRAGMENT = /* glsl */ `
uniform sampler2D tDye;
uniform sampler2D tVelocity;
uniform vec2 uTexel;
uniform vec2 uViewScale;
uniform float uPaletteMix;
uniform float uTime;
uniform float uLens;
uniform float uRipple;
uniform float uGlints;
uniform float uBrightness;
varying vec2 vUv;

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

vec3 palette(float t) {
    vec3 a = mix(vec3(0.0, 0.33, 0.67), vec3(0.55, 0.15, 0.85), uPaletteMix);
    vec3 b = mix(vec3(0.0, 0.1, 0.2), vec3(0.3, 0.55, 0.1), uPaletteMix);
    return 0.5 + 0.5 * cos(6.2831853 * (vec3(1.0) * t + mix(a, b, 0.35)));
}

void main() {
    vec2 uv = 0.5 + (vUv - 0.5) * uViewScale;
    vec2 fromCenter = uv - 0.5;
    uv -= fromCenter * uLens * exp(-dot(fromCenter, fromCenter) / 0.012);
    uv += uRipple * vec2(sin(uv.y * 70.0 + uTime * 9.0), sin(uv.x * 63.0 - uTime * 8.0));
    vec3 dye = texture2D(tDye, uv).rgb;
    vec2 velocity = texture2D(tVelocity, uv).xy;
    float thickness = length(dye);
    float tl = length(texture2D(tDye, uv - vec2(uTexel.x, 0.0)).rgb);
    float tr = length(texture2D(tDye, uv + vec2(uTexel.x, 0.0)).rgb);
    float tb = length(texture2D(tDye, uv - vec2(0.0, uTexel.y)).rgb);
    float tt = length(texture2D(tDye, uv + vec2(0.0, uTexel.y)).rgb);
    vec2 slope = vec2(tr - tl, tt - tb);

    vec3 water = mix(vec3(0.012, 0.03, 0.04), vec3(0.03, 0.065, 0.085), vUv.y);
    float phase = thickness * 1.3 + length(velocity) * 1.5 + 0.12 * sin(uv.x * 6.0 + uTime * 0.2);
    float cover = 1.0 - exp(-thickness * 2.2);
    vec3 color = mix(water, palette(phase) * (0.35 + 0.65 * cover), cover) + dye * 0.35;

    vec3 normal = normalize(vec3(-slope * 6.0, 1.0));
    color += pow(max(dot(normal, normalize(vec3(-0.4, 0.5, 0.8))), 0.0), 40.0) * 0.5 * cover;

    vec2 cell = floor(uv * 90.0);
    float sparkle = pow(hash21(cell + floor(uTime * 10.0)), 40.0);
    color += vec3(1.0, 0.95, 0.85) * sparkle * 6.0 * uGlints * (0.4 + cover);

    color *= uBrightness;
    gl_FragColor = vec4(pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}
`;
