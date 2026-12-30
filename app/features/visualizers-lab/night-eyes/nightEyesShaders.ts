import { NIGHT_EYE } from './nightEyesEyes';

// Every color here is written straight to the canvas as sRGB: the scene is flat shapes with no lighting, so there is
// nothing to do in linear space.

const float = (value: number) => value.toFixed(4);

// The moon hangs up and to the right; heads are rim lit from there.
const SKY_PARS = `
uniform float uFlash;
uniform float uAspect;
const vec2 MOON = vec2(0.72, 0.74);

float nightHash(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
}

float nightNoise(float x) {
    float i = floor(x);
    float f = x - i;
    return mix(nightHash(vec2(i, 3.1)), nightHash(vec2(i + 1.0, 3.1)), f * f * (3.0 - 2.0 * f));
}
`;

export const NIGHT_SCREEN_VERTEX = `
varying vec2 vUv;
void main() {
    vUv = uv;
    // A full screen quad that ignores the camera, so no window shape shows a bare edge.
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const NIGHT_SKY_FRAGMENT = `
${SKY_PARS}
uniform float uGlint;
varying vec2 vUv;

void main() {
    float aspect = max(uAspect, 0.01);
    vec2 p = vec2(vUv.x * aspect, vUv.y);
    vec2 moon = vec2(MOON.x * aspect, MOON.y);
    float toMoon = distance(p, moon);

    vec3 color = mix(vec3(0.020, 0.040, 0.085), vec3(0.030, 0.050, 0.125), smoothstep(0.0, 1.0, vUv.y));
    color += vec3(0.085, 0.120, 0.200) * exp(-toMoon * 2.6);
    color += vec3(0.020, 0.040, 0.055) * exp(-abs(vUv.y - 0.22) * 6.0);

    // Sparse stars, fading toward the horizon.
    vec2 cell = p * 46.0;
    vec2 id = floor(cell);
    float pick = nightHash(id);
    vec2 at = vec2(nightHash(id + 7.0), nightHash(id + 13.0)) * 0.6 + 0.2;
    float star = 1.0 - smoothstep(0.02, 0.13, distance(fract(cell), at));
    color += vec3(0.55, 0.65, 0.85) * star * step(0.93, pick) * smoothstep(0.35, 0.8, vUv.y) * (pick - 0.93) * 9.0;
    // The highs brighten the stars themselves, which are too small to light the sky.
    color += vec3(0.55, 0.65, 0.85) * star * step(0.93, pick) * smoothstep(0.35, 0.8, vUv.y) * uGlint * 0.6;

    // The moon: a disk with a few soft seas.
    float radius = 0.062;
    float px = fwidth(p.y) + 1e-5;
    float disk = 1.0 - smoothstep(radius - px, radius + px, toMoon);
    vec2 m = (p - moon) / radius;
    float seas = (1.0 - smoothstep(0.1, 0.55, distance(m, vec2(-0.3, 0.2)))) * 0.6
        + (1.0 - smoothstep(0.05, 0.4, distance(m, vec2(0.25, -0.15)))) * 0.5
        + (1.0 - smoothstep(0.05, 0.3, distance(m, vec2(-0.1, -0.5)))) * 0.4;
    vec3 face = mix(vec3(0.88, 0.90, 0.86), vec3(0.66, 0.71, 0.76), seas);
    color = mix(color, face, disk);

    // Two rows of garden hedge, the far one lighter.
    float far = 0.20 + 0.11 * nightNoise(p.x * 3.3) + 0.045 * nightNoise(p.x * 11.0) + 0.012 * nightNoise(p.x * 47.0);
    color = mix(color, vec3(0.022, 0.048, 0.078), 1.0 - smoothstep(far - px, far + px, vUv.y));
    float near = 0.08 + 0.10 * nightNoise(p.x * 4.7 + 20.0) + 0.04 * nightNoise(p.x * 17.0)
        + 0.012 * nightNoise(p.x * 61.0);
    color = mix(color, vec3(0.010, 0.028, 0.048), 1.0 - smoothstep(near - px, near + px, vUv.y));

    color += vec3(0.035, 0.045, 0.070) * uFlash;
    // A little noise hides the banding of so dark a gradient.
    color += (nightHash(gl_FragCoord.xy * 0.013) - 0.5) / 255.0;
    gl_FragColor = vec4(color, 1.0);
}
`;

export const NIGHT_GRASS_FRAGMENT = `
${SKY_PARS}
varying vec2 vUv;

// One row of blades: the coverage at p, with blades \`spacing\` apart and up to \`tall\` high (both in screen heights).
float blades(vec2 p, float spacing, float tall, float salt) {
    float cover = 0.0;
    float px = fwidth(p.y) + 1e-5;
    float column = floor(p.x / spacing);
    for (int n = -2; n <= 2; n++) {
        float id = column + float(n);
        float height = tall * (0.35 + 0.65 * nightHash(vec2(id, salt)));
        float root = (id + nightHash(vec2(id, salt + 1.0))) * spacing;
        float lean = (nightHash(vec2(id, salt + 2.0)) - 0.5) * spacing * 3.0;
        float up = clamp(p.y / height, 0.0, 1.0);
        float width = spacing * 0.34 * (1.0 - up);
        float blade = 1.0 - smoothstep(width - px, width + px, abs(p.x - root - lean * up * up));
        cover = max(cover, blade * step(p.y, height));
    }
    return cover;
}

void main() {
    vec2 p = vec2(vUv.x * max(uAspect, 0.01), vUv.y);
    float tips = blades(p, 0.014, 0.085, 5.0);
    float base = max(blades(p, 0.009, 0.050, 9.0), 1.0 - smoothstep(0.006, 0.022, vUv.y));
    float cover = max(tips, base);
    vec3 color = mix(vec3(0.020, 0.052, 0.062), vec3(0.004, 0.014, 0.022), base);
    color += vec3(0.020, 0.028, 0.045) * uFlash;
    gl_FragColor = vec4(color * cover, cover);
}
`;

export const NIGHT_CAT_VERTEX = `
attribute vec4 aPlace;
attribute vec4 aLook;
attribute vec4 aEye;
attribute vec4 aPose;
varying vec2 vP;
varying vec4 vLook;
varying vec4 vEye;
varying vec4 vPose;

void main() {
    // Head units: the quad leaves room for ears, whiskers and the eyes' glow.
    vP = position.xy * vec2(1.6, 1.45) + vec2(0.0, 0.12);
    vLook = aLook;
    vEye = aEye;
    vPose = aPose;
    vec3 world = aPlace.xyz + vec3(vP + vec2(0.0, aPose.w), 0.0) * aPlace.w;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
}
`;

export const NIGHT_CAT_FRAGMENT = `
uniform float uFlash;
uniform float uCore;
varying vec2 vP;
// (tint, eye kind, nearness 0..1, seed)
varying vec4 vLook;
// (openness, pupil, gain, ear twitch)
varying vec4 vEye;
// (gaze x, gaze y, tilt, rise)
varying vec4 vPose;

const vec2 LIGHT = vec2(0.55, 0.835);

vec2 spin(vec2 p, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

float ellipse(vec2 p, vec2 r) {
    float k0 = length(p / r);
    float k1 = max(length(p / (r * r)), 1e-5);
    return k0 * (k0 - 1.0) / k1;
}

float triangle(vec2 p, vec2 a, vec2 b, vec2 c) {
    vec2 e0 = b - a, e1 = c - b, e2 = a - c;
    vec2 v0 = p - a, v1 = p - b, v2 = p - c;
    vec2 q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
    vec2 q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
    vec2 q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
    float s = sign(e0.x * e2.y - e0.y * e2.x);
    vec2 d = min(min(
        vec2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)),
        vec2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))),
        vec2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x)));
    return -sqrt(d.x) * sign(d.y);
}

float unite(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
}

// A number per cat and trait, so no two heads are quite the same.
float trait(float salt) {
    // The seed is a whole number; rounding keeps the interpolation's noise from giving each pixel its own trait.
    return fract(sin(floor(vLook.w + 0.5) * 12.9898 + salt * 78.233) * 43758.5453);
}

vec2 earTip() {
    return vec2(0.70 + 0.30 * trait(1.0), 1.04 + 0.24 * trait(2.0));
}

// The ear on side \`s\` (-1 left, 1 right), folded out by the twitch.
float ear(vec2 p, float s, float twitch) {
    vec2 root = vec2(0.5, 0.42);
    vec2 q = vec2(p.x * s, p.y);
    q = spin(q - root, twitch * 0.42) + root;
    return triangle(q, vec2(0.93, 0.08), earTip(), vec2(0.12, 0.64)) - 0.035;
}

float head(vec2 p, float turn) {
    // Some heads are broad, some narrow.
    p.x /= 0.92 + 0.15 * trait(3.0);
    float leftTwitch = max(-vEye.w, 0.0);
    float rightTwitch = max(vEye.w, 0.0);
    float skull = ellipse(p - vec2(0.0, 0.02), vec2(0.88, 0.72));
    // Round cheeks with a tuft, wider than the skull and low.
    float cheeks = ellipse(vec2(abs(p.x - turn * 0.09) - 0.34, p.y + 0.22), vec2(0.62 + 0.09 * trait(4.0), 0.46));
    float tuft = triangle(vec2(abs(p.x), p.y), vec2(0.6, -0.05), vec2(0.97 + 0.17 * trait(5.0), -0.34), vec2(0.55, -0.55)) - 0.02;
    float d = unite(unite(skull, cheeks, 0.16), tuft, 0.07);
    float ears = min(ear(p, -1.0, leftTwitch), ear(p, 1.0, rightTwitch));
    return unite(d, ears, 0.05);
}

vec3 irisColor(float kind, float side) {
    vec3 green = vec3(0.47, 0.74, 0.26);
    vec3 amber = vec3(0.86, 0.56, 0.11);
    vec3 blue = vec3(0.30, 0.62, 0.86);
    if (kind < 0.5) return green;
    if (kind < 1.5) return amber;
    if (kind < 2.5) return blue;
    return side < 0.0 ? blue : amber;
}

void main() {
    float near = vLook.z;
    float turn = vPose.x;
    vec2 p = spin(vP - vec2(0.0, -0.3), -vPose.z) + vec2(0.0, -0.3);
    float px = max(fwidth(p.x), fwidth(p.y)) + 1e-4;

    float d = head(p, turn);
    float inside = 1.0 - smoothstep(-px, px, d);

    // Coats from black to blue gray, the far ones fading into the night.
    vec3 coat = mix(vec3(0.012, 0.018, 0.038), vec3(0.062, 0.080, 0.128), vLook.x);
    coat += vec3(0.022, 0.030, 0.052) * smoothstep(-0.3, 0.9, p.y + 0.4 * p.x);
    coat = mix(vec3(0.028, 0.048, 0.092), coat, 0.45 + 0.55 * near);

    // Moonlight: a bright edge where the outline faces the moon, a faint one all round.
    float width = max(0.052, 1.8 * px);
    float lit = smoothstep(-width * 0.7, width * 0.35, head(p + LIGHT * width, turn));
    float outline = smoothstep(-width * 0.8, 0.0, d);
    float sheen = smoothstep(-0.3, 0.0, d) * smoothstep(-0.1, 0.9, dot(p, LIGHT));
    vec3 moonlight = vec3(0.42, 0.55, 0.78) * (0.45 + 0.55 * near);
    coat = mix(coat, moonlight, max(lit * (0.45 + 0.55 * smoothstep(-0.6, 0.7, p.y)), outline * 0.26) * 0.92);
    coat += moonlight * sheen * 0.12;

    // Inner ears.
    float leftTwitch = max(-vEye.w, 0.0);
    float rightTwitch = max(vEye.w, 0.0);
    float side = p.x < 0.0 ? -1.0 : 1.0;
    vec2 q = vec2(abs(p.x), p.y);
    q = spin(q - vec2(0.5, 0.42), (side < 0.0 ? leftTwitch : rightTwitch) * 0.42) + vec2(0.5, 0.42);
    float inner = triangle(q, vec2(0.76, 0.45), mix(vec2(0.55, 0.53), earTip(), 0.7), vec2(0.38, 0.64)) - 0.015;
    coat = mix(coat, vec3(0.105, 0.062, 0.105) * (0.6 + 0.4 * near), 1.0 - smoothstep(-px, px + 0.02, inner));

    // Tabbies: three strokes down the forehead and two on each cheek.
    if (trait(6.0) < 0.45) {
        float fx = p.x - turn * 0.1;
        float brow = min(abs(fx), abs(abs(fx) - 0.17 - (p.y - 0.4) * 0.12));
        float stroke = (1.0 - smoothstep(0.022, 0.05, brow)) * smoothstep(0.26, 0.4, p.y) * (1.0 - smoothstep(0.55, 0.72, p.y));
        float ax = abs(p.x);
        float cheek = min(abs(p.y + 0.12 - (ax - 0.7) * 0.25), abs(p.y + 0.27 - (ax - 0.7) * 0.05));
        stroke = max(stroke, (1.0 - smoothstep(0.015, 0.045, cheek)) * smoothstep(0.66, 0.82, ax));
        coat = mix(coat, moonlight * 0.42, stroke * 0.65);
    }

    // Muzzle, nose and mouth, shifted with the head's turn.
    vec2 f = p - vec2(turn * 0.26, -0.31 + vPose.y * 0.03);
    float muzzle = ellipse(vec2(abs(f.x) - 0.13, f.y + 0.09), vec2(0.19, 0.14));
    // A few have a white muzzle, gray in this light.
    float white = step(0.78, trait(7.0));
    coat = mix(coat + vec3(0.030, 0.038, 0.058) * (1.0 - smoothstep(-0.05, 0.05, muzzle)),
        vec3(0.20, 0.26, 0.38) * (0.6 + 0.4 * near), white * (1.0 - smoothstep(-0.03, 0.04, muzzle)));
    float nose = triangle(f, vec2(-0.085, 0.055), vec2(0.085, 0.055), vec2(0.0, -0.035)) - 0.015;
    coat = mix(coat, vec3(0.27, 0.16, 0.22) * (0.55 + 0.45 * near), 1.0 - smoothstep(-px, px, nose));
    vec2 m = vec2(abs(f.x) - 0.075, f.y + 0.085);
    float mouth = abs(length(m) - 0.075) - 0.006;
    mouth = max(mouth, m.y + 0.01);
    coat = mix(coat, vec3(0.16, 0.21, 0.32), (1.0 - smoothstep(0.0, px, mouth)) * near);

    // The chin sinks into the dark, so a head belongs to a cat that sits in the night rather than floating as a cutout.
    float shown = inside * smoothstep(-0.74, -0.3, p.y);
    vec3 color = coat * shown;
    float alpha = shown;

    // Whiskers reach past the head, three a side.
    float along = abs(f.x) - 0.2;
    float whisker = 1.0;
    for (int i = 0; i < 3; i++) {
        float n = float(i) - 1.0;
        float y = -0.04 + n * 0.055 + n * 0.17 * along - 0.09 * along * along;
        whisker = min(whisker, abs(f.y - y));
    }
    float hair = (1.0 - smoothstep(0.0, max(0.011, px * 1.1), whisker))
        * smoothstep(0.0, 0.1, along) * (1.0 - smoothstep(0.45, 1.05, along)) * (0.22 + 0.3 * near);
    color = mix(color, vec3(0.50, 0.62, 0.84), hair);
    alpha = max(alpha, hair);

    // Eyes. The head's turn moves them across the face and narrows the far one as much as it widens the near one.
    float eyeSide = p.x - turn * 0.2 < 0.0 ? -1.0 : 1.0;
    vec2 center = vec2(eyeSide * ${float(NIGHT_EYE.offsetX)} + turn * 0.2, ${float(NIGHT_EYE.offsetY)} + vPose.y * 0.035);
    // The outer corners sit a little higher.
    vec2 e = spin(p - center, -eyeSide * 0.14);
    float halfWidth = ${float(NIGHT_EYE.halfWidth)} * (1.0 + 0.16 * eyeSide * turn);
    float open = clamp(vEye.x, 0.0, 1.0);
    float pupil = clamp(vEye.y, 0.0, 1.0);
    float height = ${float(NIGHT_EYE.halfHeight)} * open * (1.0 + ${float(NIGHT_EYE.widen)} * pupil);
    float u = e.x / halfWidth;
    float arch = max(1.0 - u * u, 0.0);
    // Closing lids meet a little below the middle.
    float drop = 0.045 * (1.0 - open) * arch;
    float lid = abs(e.y + drop) - height * arch;
    float eyeMask = (1.0 - smoothstep(-px, px, lid)) * step(abs(u), 1.0) * smoothstep(0.0, 0.12, open);

    // A dark socket makes the iris stand out, and a closed eye keeps a soft lash line.
    float socket = (1.0 - smoothstep(0.0, 0.07, abs(e.y) - ${float(NIGHT_EYE.halfHeight)} * arch)) * step(abs(u), 1.08);
    color = mix(color, vec3(0.006, 0.009, 0.020) * alpha, socket * 0.75);
    float lash = (1.0 - smoothstep(0.012, 0.012 + px, abs(e.y + 0.045 * arch))) * step(abs(u), 0.92);
    color = mix(color, vec3(0.34, 0.42, 0.58) * (0.6 + 0.4 * near), lash * (1.0 - smoothstep(0.1, 0.5, open)));

    vec3 iris = irisColor(vLook.y, eyeSide);
    vec2 gaze = vec2(turn * 0.085, vPose.y * 0.022);
    float r = length((e - gaze) / vec2(halfWidth, ${float(NIGHT_EYE.halfHeight)} * 1.25));
    vec3 ball = iris * mix(1.22, 0.62, smoothstep(0.1, 1.05, r));
    ball += vec3(0.18, 0.16, 0.02) * exp(-r * r * 6.0);
    ball *= vEye.z * (0.82 + 0.18 * near);
    vec2 radii = vec2(
        mix(${float(NIGHT_EYE.slitWidth)}, ${float(NIGHT_EYE.roundWidth)}, pupil),
        mix(${float(NIGHT_EYE.slitHeight)}, ${float(NIGHT_EYE.roundHeight)}, pupil));
    float slit = ellipse(e - gaze, radii);
    ball = mix(ball, vec3(0.008, 0.012, 0.018), 1.0 - smoothstep(-px * 0.7, px * 0.7, slit));
    // The upper lid shades the eye.
    ball *= 1.0 - 0.28 * smoothstep(0.0, 1.0, (e.y + drop) / max(height * arch, 0.01));
    color = mix(color, ball, eyeMask);
    alpha = max(alpha, eyeMask);

    // The catchlight swells on the core pulse.
    float spark = 0.032 * (1.0 + 0.6 * uCore);
    float glint = 1.0 - smoothstep(spark - px, spark + px, length(e - gaze * 0.4 - vec2(-0.07, 0.055)));
    color = mix(color, vec3(0.94, 0.97, 1.0), glint * eyeMask * 0.95);

    // The glow adds light on top (premultiplied, no coverage). It follows the lids, so a blink dims its own eye only.
    vec2 g = vec2(abs(p.x - turn * 0.2) - ${float(NIGHT_EYE.offsetX)}, p.y - ${float(NIGHT_EYE.offsetY)});
    float glow = exp(-dot(g / vec2(0.3, 0.22), g / vec2(0.3, 0.22))) * (0.35 + 0.65 * open);
    float fade = 1.0 - smoothstep(1.1, 1.4, abs(p.x));
    color += iris * glow * fade * 0.13 * (1.0 - eyeMask);
    color += vec3(0.02, 0.03, 0.05) * uFlash * alpha;

    gl_FragColor = vec4(color, alpha);
}
`;
