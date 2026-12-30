import { YARN_DENTS, YARN_PATH } from './yarnChasePath';
import { YARN_CHASE_EYE_LIFT, YARN_CHASE_HEAD, YARN_CHASE_PAW_X, YARN_CHASE_SHOULDER } from './yarnChaseLayout';

// All colors are written as sRGB values straight to the canvas, so no color space include is used. The canvas has no
// antialiasing, so every edge is softened over one pixel with fwidth.

function float(value: number): string {
    return value.toFixed(4);
}

const DEFINES = `
${Object.entries(YARN_PATH)
    .map(([name, value]) => `const float P_${name} = ${float(value)};`)
    .join('\n')}
const float PAW_X = ${float(YARN_CHASE_PAW_X)};
const float TAU = 6.2831853;
`;

const SDF = `
float cover(float d) {
    float w = max(fwidth(d), 1e-4);
    return 1.0 - smoothstep(-w, w, d);
}
float ellipse(vec2 p, vec2 r) {
    float k0 = length(p / r);
    float k1 = length(p / (r * r));
    return k0 * (k0 - 1.0) / max(k1, 1e-4);
}
float segment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    return length(pa - ba * h);
}
float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
}
vec2 turn(vec2 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}
`;

export const YARN_PLANE_VERTEX = `
varying vec2 vWorld;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
}
`;

// A teal room with a big round window of evening light behind the cat.
export const YARN_BACKDROP_FRAGMENT = `
uniform float uGlow;
varying vec2 vWorld;
${SDF}
void main() {
    vec2 p = vWorld;
    vec3 wall = mix(vec3(0.045, 0.155, 0.185), vec3(0.075, 0.25, 0.27), smoothstep(-5.0, 4.0, p.y));
    // Wallpaper stripes, faint enough to stay behind everything.
    float stripe = abs(fract(p.x / 0.9) - 0.5) - 0.25;
    wall *= 1.0 + 0.05 * (cover(stripe * 0.9) - 0.5);

    vec2 q = p - vec2(0.0, 0.85);
    float r = length(q);
    wall += vec3(0.10, 0.14, 0.11) * exp(-max(r - 3.05, 0.0) * 1.6);
    vec3 sky = mix(vec3(0.95, 0.72, 0.50), vec3(0.44, 0.68, 0.64), smoothstep(-2.0, 2.6, q.y));
    float bars = min(abs(q.x), abs(q.y - 0.55)) - 0.035;
    sky = mix(sky, vec3(0.10, 0.27, 0.29), 0.55 * cover(bars));
    vec3 color = mix(wall, sky, cover(r - 2.95));
    color = mix(color, vec3(0.93, 0.86, 0.70), cover(abs(r - 3.02) - 0.09));
    color = mix(color, vec3(0.04, 0.13, 0.15), cover(abs(r - 3.17) - 0.05));

    color *= 1.0 - 0.45 * smoothstep(2.5, 9.0, length(p * vec2(0.8, 1.0)));
    color += 0.07 * uGlow * vec3(1.0, 0.9, 0.75);
    gl_FragColor = vec4(color, 1.0);
}
`;

export const YARN_CAT_FRAGMENT = `
uniform vec2 uHead;
uniform float uTilt;
uniform float uWiggle;
uniform vec2 uEars;
uniform vec2 uLook;
uniform float uPupil;
uniform float uOpen;
uniform float uWhisker;
uniform float uGlint;
varying vec2 vWorld;
${SDF}
const vec2 HEAD = vec2(${float(YARN_CHASE_HEAD.x)}, ${float(YARN_CHASE_HEAD.y)});
const float EYE_Y = ${float(YARN_CHASE_EYE_LIFT)};
const vec3 FUR = vec3(0.055, 0.045, 0.085);

// A pointed ear with slightly bulging sides, standing on the origin and leaning outward.
float ear(vec2 p, float size) {
    p.x = abs(p.x);
    vec2 base = vec2(0.66 * size, 0.0);
    vec2 tip = vec2(0.0, 1.30 * size);
    vec2 side = normalize(tip - base);
    vec2 n = vec2(side.y, -side.x);
    float along = clamp(dot(p - base, side) / length(tip - base), 0.0, 1.0);
    float d = dot(p - base, n) - 0.07 * size * sin(3.14159 * along);
    return max(d, -p.y - 0.35) - 0.02;
}

void main() {
    vec2 p = vWorld;

    // Shoulders and chest, running off the bottom of any window.
    vec2 b = p - vec2(uWiggle, 0.0);
    float body = ellipse(b - vec2(0.0, -2.25), vec2(2.45, 1.95));
    float flank = max(abs(b.x) - (2.35 + 0.05 * clamp(-b.y - 2.2, 0.0, 8.0)), b.y + 2.3);
    body = smin(body, flank, 0.4);

    // Everything on the head moves with its tilt.
    vec2 h = turn(p - HEAD - uHead - vec2(0.0, -1.0), -uTilt) + vec2(0.0, -1.0);
    float head = ellipse(h, vec2(1.72, 1.36));
    float cheeks = ellipse(vec2(abs(h.x) - 0.55, h.y + 0.34), vec2(1.3, 0.86));
    head = smin(head, cheeks, 0.25);
    // Cheek tufts.
    vec2 t = vec2(abs(h.x), h.y);
    float tuft = min(segment(t, vec2(1.5, -0.42), vec2(2.02, -0.66)), segment(t, vec2(1.45, -0.65), vec2(1.83, -0.99)));
    head = smin(head, tuft - 0.04, 0.3);

    vec2 earL = turn(h - vec2(-1.02, 0.86), -0.36 - uEars.x);
    vec2 earR = turn(h - vec2(1.02, 0.86), 0.36 - uEars.y);
    float ears = min(ear(earL, 1.0), ear(earR, 1.0));
    head = smin(head, ears, 0.14);

    float d = smin(head, body, 0.18);
    float fur = cover(d);

    // A warm rim of window light, brightest on the upper edges.
    vec3 color = FUR + vec3(0.035, 0.02, 0.05) * smoothstep(-2.0, 2.0, h.y);
    float rim = smoothstep(-0.13, 0.0, d);
    color += rim * vec3(0.50, 0.34, 0.36) * (0.45 + 0.55 * smoothstep(-2.5, 1.5, p.y));
    // The chin separates the head from the chest.
    float chin = (1.0 - smoothstep(0.0, 0.07, abs(head))) * cover(body + 0.08) * (1.0 - smoothstep(-0.9, -0.4, h.y));
    color += chin * vec3(0.16, 0.11, 0.17);

    // Inner ears.
    float inner = min(ear(earL - vec2(0.0, 0.18), 0.6), ear(earR - vec2(0.0, 0.18), 0.6));
    inner = max(inner, -(ellipse(h, vec2(1.66, 1.30))));
    color = mix(color, mix(vec3(0.30, 0.11, 0.18), vec3(0.66, 0.28, 0.33), smoothstep(1.2, 2.1, h.y)), cover(inner));

    // Muzzle, nose and mouth.
    float muzzle = ellipse(vec2(abs(h.x) - 0.27, h.y + 0.55), vec2(0.38, 0.29));
    color = mix(color, vec3(0.17, 0.13, 0.20), cover(muzzle));
    vec2 n = h - vec2(0.0, -0.33);
    float nose = max(n.y - 0.07, dot(vec2(abs(n.x), n.y), vec2(0.70, -0.71)) - 0.07) - 0.035;
    color = mix(color, vec3(0.82, 0.42, 0.45), cover(nose));
    vec2 m = vec2(abs(h.x) - 0.15, h.y + 0.52);
    float mouth = m.y < 0.0 ? abs(length(m) - 0.15) : length(vec2(abs(m.x) - 0.15, m.y));
    mouth = min(mouth, segment(h, vec2(0.0, -0.40), vec2(0.0, -0.52))) - 0.017;
    color = mix(color, vec3(0.45, 0.29, 0.37), cover(mouth));

    // Eyes: a soft glow in the fur, an almond of amber and a pupil that widens from a slit.
    float side = h.x < 0.0 ? -1.0 : 1.0;
    vec2 e = h - vec2(0.74 * side, EYE_Y);
    color += vec3(0.30, 0.17, 0.02) * exp(-4.5 * max(length(e * vec2(0.85, 1.2)) - 0.36, 0.0)) * (0.35 + 0.65 * uOpen);
    vec2 a = turn(e, -0.13 * side);
    float lid = max(uOpen, 0.05) * (1.0 + 0.12 * uPupil);
    // Two circles make the almond; squeezing y closes it.
    vec2 al = vec2(a.x, a.y / lid);
    float eye = max(length(al - vec2(0.0, -0.36)) - 0.66, length(al - vec2(0.0, 0.33)) - 0.64) * min(lid, 1.0);
    float open = cover(eye);
    vec3 iris = mix(vec3(1.0, 0.86, 0.25), vec3(0.94, 0.48, 0.05), smoothstep(0.08, 0.52, length(e)));
    iris *= 1.0 - 0.45 * smoothstep(0.02, 0.28, a.y);
    vec2 gaze = uLook * vec2(0.17, 0.085);
    vec2 pupilSize = vec2(mix(0.052, 0.235, uPupil), mix(0.27, 0.265, uPupil));
    iris = mix(iris, vec3(0.04, 0.015, 0.04), cover(ellipse(e - gaze, pupilSize)));
    iris = mix(iris, vec3(1.0, 0.98, 0.92), cover(length(e - gaze * 0.6 - vec2(-0.11, 0.09)) - 0.055));
    iris = mix(iris, vec3(1.0, 0.95, 0.80), 0.7 * cover(length(e - gaze * 0.6 - vec2(0.1, -0.08)) - 0.025));
    color = mix(color, vec3(0.015, 0.01, 0.025), cover(eye - 0.05));
    color = mix(color, iris, open);
    // The highs swell the catch-light into a small sparkle.
    color = mix(color, vec3(1.0), uGlint * open * cover(length(e - gaze * 0.6 - vec2(-0.11, 0.09)) - 0.09));

    // Whiskers reach past the cheeks, so they carry their own coverage.
    vec2 w = vec2(abs(h.x), h.y + 0.52);
    float whisker = 10.0;
    for (int i = 0; i < 3; i++) {
        float k = float(i) - 1.0;
        vec2 from = vec2(0.52, k * 0.08);
        vec2 to = vec2(2.35 - 0.12 * abs(k), k * 0.36 + uWhisker + 0.06);
        float along = clamp((w.x - from.x) / (to.x - from.x), 0.0, 1.0);
        vec2 q = vec2(w.x, w.y - 0.10 * sin(3.14159 * along));
        whisker = min(whisker, segment(q, from, to) - mix(0.015, 0.004, along));
    }
    float hair = cover(whisker) * 0.85;
    color = mix(color, vec3(0.90, 0.82, 0.80), hair);

    float alpha = max(fur, hair);
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(color, alpha);
}
`;

export const YARN_PAW_FRAGMENT = `
uniform vec2 uPaw;
uniform vec2 uElbow;
uniform float uAngle;
uniform float uWiggle;
varying vec2 vWorld;
${SDF}
const vec2 SHOULDER = vec2(${float(YARN_CHASE_SHOULDER.x)}, ${float(YARN_CHASE_SHOULDER.y)});

// A limb that thins from radius ra to rb.
float limb(vec2 p, vec2 a, vec2 b, float ra, float rb) {
    vec2 ba = b - a;
    float h = clamp(dot(p - a, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    return length(p - a - ba * h) - mix(ra, rb, h);
}

void main() {
    vec2 p = vWorld;
    vec2 shoulder = SHOULDER + vec2(uWiggle, 0.0);
    float arm = smin(limb(p, shoulder, uElbow, 0.56, 0.36), limb(p, uElbow, uPaw, 0.36, 0.29), 0.2);
    // The upper arm runs down into the body, so a tall window never shows where it starts.
    arm = smin(arm, limb(p, shoulder, vec2(1.2 + uWiggle, -8.0), 0.56, 0.8), 0.2);

    // The paw faces the viewer, toes up.
    vec2 q = turn(p - uPaw, -uAngle);
    float paw = ellipse(q - vec2(0.0, -0.02), vec2(0.46, 0.41));
    float toes = length(vec2(abs(q.x) - 0.15, q.y - 0.33)) - 0.17;
    toes = min(toes, length(vec2(abs(q.x) - 0.37, q.y - 0.17)) - 0.15);
    paw = smin(paw, toes, 0.05);
    float d = smin(arm, paw, 0.14);

    vec3 color = vec3(0.085, 0.065, 0.12);
    color += smoothstep(-0.11, 0.0, d) * vec3(0.66, 0.47, 0.47);
    // Toe separations.
    float clefts = min(segment(vec2(abs(q.x), q.y), vec2(0.265, 0.25), vec2(0.29, 0.43)),
        segment(q, vec2(0.0, 0.31), vec2(0.0, 0.50))) - 0.014;
    color = mix(color, vec3(0.02, 0.015, 0.035), cover(clefts));

    vec3 pink = vec3(0.93, 0.55, 0.60);
    float pad = smin(ellipse(q - vec2(0.0, -0.12), vec2(0.19, 0.15)),
        length(vec2(abs(q.x) - 0.11, q.y + 0.18)) - 0.11, 0.07);
    float beans = ellipse(vec2(abs(q.x) - 0.12, q.y - 0.28), vec2(0.07, 0.09));
    beans = min(beans, ellipse(vec2(abs(q.x) - 0.31, q.y - 0.11), vec2(0.065, 0.085)));
    color = mix(color, pink, cover(min(pad, beans)));

    // A soft dark edge lifts the paw off the thread and the chest.
    float outline = cover(d - 0.035);
    color = mix(vec3(0.02, 0.012, 0.035), color, cover(d));
    if (outline < 0.003) discard;
    gl_FragColor = vec4(color, outline);
}
`;

// The mirror of yarnChasePath.ts.
const PATH = `
uniform float uWave;
uniform vec2 uPhase;
uniform float uJitter;
uniform float uPhaseJitter;
uniform float uTangle;
uniform float uWind;
uniform float uBounce;
uniform float uRoll;
uniform vec2 uDents[${YARN_DENTS}];
${DEFINES}
float smooth01(float x) {
    float t = clamp(x, 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}
vec3 loosePoint(float u) {
    float x0 = P_xStart + (P_xEnd - P_xStart) * u;
    float curl = x0 * TAU / P_curlLength + uPhase.y;
    float x = x0 + P_curlRadius * sin(curl);
    float y = P_y + P_curlRadius * cos(curl);
    y += uWave * (sin(x0 * TAU / P_swellLength - uPhase.x) + 0.45 * sin(x0 * TAU / P_rippleLength + uPhase.y));
    y += uJitter * (sin(x0 * P_jitterFrequency - uPhaseJitter)
        + 0.3 * sin(x0 * P_jitterFrequency * 1.55 + uPhaseJitter));
    float spread = x0 / P_tangleSpread;
    float near = exp(-spread * spread);
    float loop = P_loopRadius * uTangle * near * (1.0 + 0.3 * sin(x0 * 2.1));
    float q1 = x0 * TAU / P_loopLength + uPhase.y;
    x += loop * sin(q1);
    y += loop * cos(q1);
    float knot = P_knotRadius * uTangle * near;
    float q2 = x0 * TAU / P_knotLength - uPhase.x;
    x += knot * cos(q2);
    y += knot * 1.6 * sin(q2) - 0.18 * uTangle * near;
    float away = abs(x0 - PAW_X);
    for (int i = 0; i < ${YARN_DENTS}; i++) {
        float age = uDents[i].x;
        float front = (away - P_dentSpeed * age) / P_dentWidth;
        y += uDents[i].y * clamp(age / 0.05, 0.0, 1.0) * exp(-age * P_dentDecay - front * front);
    }
    return vec3(x, y, 0.0);
}
vec3 ballPoint(float v) {
    float wrap = TAU * P_ballWraps * v + uRoll;
    float tip = 0.1 + 1.25 * sin(TAU * 2.3 * v);
    float spin = TAU * 1.6 * v + uRoll;
    float radius = P_ballRadius * (0.93 + 0.07 * v);
    float across = cos(wrap) * cos(tip);
    float up = sin(wrap);
    return vec3(
        P_ballX + radius * (across * cos(spin) - up * sin(spin)),
        P_ballY + uBounce + radius * (across * sin(spin) + up * cos(spin)),
        -radius * cos(wrap) * sin(tip));
}
vec3 woundPoint(float u) {
    float v = (u - P_woundFrom) / (P_woundTo - P_woundFrom);
    vec3 p = ballPoint(clamp(v, 0.0, 1.0));
    if (v <= 1.0) return p;
    float t = (u - P_woundTo) / (1.0 - P_woundTo);
    float drop = smooth01(t * 2.0);
    p.x += 2.3 * t + 0.14 * sin(9.0 * t);
    p.y += (P_ballY + uBounce - 1.05 - p.y) * drop + 0.16 * sin(13.0 * t) * t;
    p.z *= 1.0 - drop;
    return p;
}
float windAt(float u) {
    return smooth01(uWind * 1.5 - u * 0.5);
}
vec3 yarnPath(float at) {
    float u = clamp(at, 0.0, 1.0);
    return mix(loosePoint(u), woundPoint(u), windAt(u));
}
`;

// position holds (u, side, 0). The ribbon widens across its own tangent in the picture plane, so it faces the camera.
export const YARN_THREAD_VERTEX = `
uniform float uStep;
uniform float uWidth;
uniform vec2 uOffset;
uniform float uFlat;
varying float vSide;
varying float vLength;
varying float vDepth;
varying float vWound;
${PATH}
void main() {
    float u = position.x;
    vec3 here = yarnPath(u);
    vec2 along = yarnPath(u + uStep).xy - yarnPath(u - uStep).xy;
    float size = length(along);
    vec2 dir = size > 1e-5 ? along / size : vec2(1.0, 0.0);
    here.xy += vec2(-dir.y, dir.x) * position.y * uWidth * 0.5 + uOffset;
    float wound = windAt(u);
    vSide = position.y;
    vWound = wound;
    // Roughly the length of thread so far, for the twist of the plies.
    vLength = u * mix(P_xEnd - P_xStart, 80.0, wound);
    vDepth = here.z / P_ballRadius;
    gl_Position = projectionMatrix * viewMatrix * vec4(here, 1.0);
    // The shadow lies flat at the back, so where it folds over itself the depth test keeps it from darkening twice.
    gl_Position.z = mix(gl_Position.z, 0.99 * gl_Position.w, uFlat);
}
`;

export const YARN_THREAD_FRAGMENT = `
varying float vSide;
varying float vLength;
varying float vDepth;
varying float vWound;
void main() {
    float across = abs(vSide);
    float soft = max(fwidth(vSide), 1e-4);
    float alpha = 1.0 - smoothstep(1.0 - 1.5 * soft, 1.0, across);
    if (alpha < 0.05) discard;
    float round = sqrt(max(1.0 - vSide * vSide, 0.0));
    vec3 color = mix(vec3(0.55, 0.055, 0.11), vec3(1.0, 0.36, 0.27), round);
    // Twisted plies: slanted grooves that bend over the round of the thread.
    float twist = vLength / 0.19 - vSide * 0.55 - 0.18 * asin(clamp(vSide, -1.0, 1.0));
    float groove = abs(fract(twist) - 0.5) * 2.0;
    float blur = clamp(fwidth(twist) * 2.0, 0.02, 1.0);
    float ply = mix(smoothstep(0.55 - blur, 0.55 + blur, groove), 0.5, smoothstep(0.35, 0.8, blur));
    color *= 1.06 - 0.38 * ply;
    color += vec3(0.30, 0.20, 0.14) * pow(max(1.0 - abs(vSide + 0.35) * 1.8, 0.0), 2.0) * (1.0 - ply);
    // A dark hem separates crossing strands, and the far side of the ball sits in shade.
    color *= 1.0 - 0.5 * smoothstep(0.68, 1.0, across);
    color *= mix(1.0, clamp(0.78 + 0.32 * vDepth, 0.45, 1.08), vWound);
    gl_FragColor = vec4(color, alpha);
}
`;

export const YARN_SHADOW_FRAGMENT = `
varying float vSide;
void main() {
    gl_FragColor = vec4(0.02, 0.01, 0.05, 0.3 * (1.0 - smoothstep(0.2, 1.0, abs(vSide))));
}
`;

// The dark heart of the ball, so the window never shows between its strands.
export const YARN_CORE_FRAGMENT = `
uniform float uAmount;
uniform vec2 uCenter;
uniform float uRadius;
varying vec2 vWorld;
${SDF}
void main() {
    vec2 q = (vWorld - uCenter) / uRadius;
    float r = length(q);
    float alpha = cover((r - 1.0) * uRadius) * uAmount;
    if (alpha < 0.003) discard;
    vec3 color = mix(vec3(0.62, 0.09, 0.13), vec3(0.24, 0.02, 0.08), smoothstep(0.1, 1.2, length(q - vec2(-0.35, 0.4))));
    gl_FragColor = vec4(color, alpha);
}
`;
