import { SPREAD_HEIGHT } from './liquidCatBody';
import { CAPSULES, TORSO_CAPSULES } from './liquidCatPoses';

// The whole picture is one quad facing the camera; the shader works in the quad's own world units.
export const LIQUID_CAT_VERTEX = /* glsl */ `
varying vec2 vPoint;

void main() {
    vPoint = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Every field below is (distance to the outline, radius of the part it belongs to). The radius turns the distance into a
// round cross-section, so parts of different thickness all get the shading of a full, wet surface.
export const LIQUID_CAT_FRAGMENT = /* glsl */ `
varying vec2 vPoint;

uniform vec4 uCapsules[${CAPSULES}];
uniform vec2 uRadii[${CAPSULES}];
// x, y, radius, tilt; and the drawn place: x, y, width and height scale.
uniform vec4 uHead;
uniform vec4 uHeadPlace;
uniform vec3 uTail[TAIL_POINTS];
uniform float uTailInFront;
uniform float uSquash;
uniform float uSpread;
uniform float uLean;
uniform float uMelt;
uniform float uPuddle;
uniform float uRipple;
uniform float uRipplePhase;
uniform float uEyes;
uniform float uGloss;
uniform float uExposure;
uniform float uGlint;

const vec3 GINGER = vec3(0.98, 0.56, 0.20);
const vec3 GINGER_DEEP = vec3(0.80, 0.30, 0.10);
const vec3 CREAM = vec3(1.0, 0.91, 0.78);
const vec3 PINK = vec3(0.96, 0.52, 0.50);
const vec3 INK = vec3(0.16, 0.07, 0.08);

vec2 blend(vec2 a, vec2 b, float k) {
    float h = clamp(0.5 + 0.5 * (b.x - a.x) / k, 0.0, 1.0);
    return vec2(mix(b.x, a.x, h) - k * h * (1.0 - h), mix(b.y, a.y, h));
}

// z is how far along the capsule the nearest point is.
vec3 capsule(vec2 p, vec2 a, vec2 b, float ra, float rb) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float t = clamp(dot(pa, ba) / (dot(ba, ba) + 1e-6), 0.0, 1.0);
    float r = mix(ra, rb, t);
    return vec3(length(pa - ba * t) - r, r, t);
}

vec3 capsuleAt(vec2 p, int i) {
    return capsule(p, uCapsules[i].xy, uCapsules[i].zw, uRadii[i].x, uRadii[i].y);
}

// From the picture back to the resting body: undoes the lean, the squash and the spread, in that order.
vec2 toRest(vec2 p) {
    float y = p.y / uSquash;
    float above = 1.0 - clamp(y / ${SPREAD_HEIGHT.toFixed(2)}, 0.0, 1.0);
    return vec2((p.x - uLean * p.y) / (1.0 + uSpread * above * above), y);
}

vec2 torso(vec2 rest) {
    vec2 field = capsuleAt(rest, 0).xy;
    for (int i = 1; i < ${TORSO_CAPSULES}; i++) field = blend(field, capsuleAt(rest, i).xy, 0.16);
    return field;
}

// z: 0 where the limb grows out of the body, 1 at the paw.
vec3 limbs(vec2 rest) {
    vec3 field = capsuleAt(rest, ${TORSO_CAPSULES});
    for (int i = ${TORSO_CAPSULES + 1}; i < ${CAPSULES}; i++) {
        vec3 limb = capsuleAt(rest, i);
        if (limb.x < field.x) field = limb;
    }
    return field;
}

vec3 tail(vec2 p) {
    vec3 field = vec3(1e3, 0.1, 0.0);
    for (int i = 0; i < TAIL_POINTS - 1; i++) {
        vec3 piece = capsule(p, uTail[i].xy, uTail[i + 1].xy, uTail[i].z, uTail[i + 1].z);
        piece.z = (float(i) + piece.z) / float(TAIL_POINTS - 1);
        if (piece.x < field.x) field = piece;
    }
    return field;
}

// The head's own frame: its center at 0, its radius 1, upright.
vec2 toHead(vec2 p) {
    vec2 q = (p - uHeadPlace.xy) / uHeadPlace.zw;
    float c = cos(uHead.w);
    float s = sin(uHead.w);
    return vec2(c * q.x + s * q.y, c * q.y - s * q.x) / uHead.z;
}

// A soft triangle: the inside of three half planes, blended at the corners.
float ear(vec2 q, float grow) {
    q.x = abs(q.x);
    // Outer edge, inner edge and base of the right ear.
    float outer = dot(q - vec2(0.93, 0.35), normalize(vec2(1.0, 0.17)));
    float inner = dot(q - vec2(0.14, 0.84), normalize(vec2(-0.62, 0.78)));
    float base = 0.3 - q.y;
    float d = -blend(vec2(-outer, 0.0), vec2(-inner, 0.0), 0.16).x;
    return max(d, base) - grow;
}

vec2 skull(vec2 q) {
    vec2 field = vec2(length(q * vec2(0.9, 1.08)) - 0.94, 1.0);
    // Cheeks, so the face is wider than it is tall.
    vec2 cheek = vec2(abs(q.x), q.y) - vec2(0.44, -0.24);
    return blend(field, vec2(length(cheek) - 0.56, 0.9), 0.3);
}

// In world units, like the body's fields.
vec2 headField(vec2 p) {
    vec2 q = toHead(p);
    vec2 field = blend(skull(q), vec2(ear(q, 0.0), 0.4), 0.1);
    return field * uHead.z;
}

vec2 puddle(vec2 p) {
    float height = 0.035 + 0.05 * uMelt;
    float reach = 0.8 + uPuddle * 1.5;
    return vec2((length(p / vec2(reach, height)) - 1.0) * height, height * 1.4);
}

vec2 bodyField(vec2 p) {
    vec2 rest = toRest(p);
    vec2 field = blend(torso(rest), limbs(rest).xy, 0.05);
    float wet = smoothstep(0.02, 0.3, uPuddle);
    vec2 pool = puddle(p);
    pool.x += (1.0 - wet) * 0.1;
    return blend(field, pool, 0.14);
}

// The outline of everything, with the soft joins of a liquid.
vec2 catField(vec2 p) {
    vec2 field = blend(bodyField(p), tail(p).xy, 0.06);
    return blend(field, headField(p), 0.1);
}

// The normal of the round cross-section: flat on the part's middle line, facing outward at its outline.
vec3 dome(vec2 field, vec2 slope) {
    float edge = clamp((field.y + field.x) / field.y, 0.0, 1.0);
    vec2 away = slope / max(length(slope), 1e-5);
    return vec3(away * edge, sqrt(max(1.0 - edge * edge, 0.0)));
}

const float STEP = 0.004;

vec3 bodyNormal(vec2 p) {
    vec2 field = catField(p);
    vec2 slope = vec2(catField(p + vec2(STEP, 0.0)).x, catField(p + vec2(0.0, STEP)).x) - field.x;
    return dome(field, slope);
}

vec3 headNormal(vec2 p, vec2 field) {
    vec2 slope = vec2(headField(p + vec2(STEP, 0.0)).x, headField(p + vec2(0.0, STEP)).x) - field.x;
    return dome(field, slope);
}

vec3 limbNormal(vec2 p, vec3 field) {
    vec2 slope =
        vec2(limbs(toRest(p + vec2(STEP, 0.0))).x, limbs(toRest(p + vec2(0.0, STEP))).x) - field.x;
    return dome(field.xy, slope);
}

vec3 tailNormal(vec2 p, vec3 field) {
    vec2 slope = vec2(tail(p + vec2(STEP, 0.0)).x, tail(p + vec2(0.0, STEP)).x) - field.x;
    return dome(field.xy, slope);
}

float cover(float d) {
    float w = max(fwidth(d), 1e-5);
    return 1.0 - smoothstep(-w, w, d);
}

float box(vec2 p, vec2 size, float soft) {
    vec2 d = abs(p) - size;
    return (1.0 - smoothstep(-soft, soft, d.x)) * (1.0 - smoothstep(-soft, soft, d.y));
}

// A wet surface in a bright studio: soft key light, a warm glow inside the thin edges, and the mirror image of a window.
vec3 wet(vec3 base, vec3 n) {
    float key = dot(n, normalize(vec3(-0.45, 0.75, 0.55)));
    vec3 color = base * (0.62 + 0.46 * smoothstep(-0.5, 1.0, key));
    color = mix(color, base * vec3(0.72, 0.42, 0.42), 0.55 * (1.0 - smoothstep(-0.9, 0.15, key)));
    float rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0);
    color += rim * vec3(0.16, 0.24, 0.24) * uGloss;

    vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);
    vec2 window = vec2(r.x + 0.52, r.y - 0.62);
    window.x += 0.25 * window.y;
    float light = box(window, vec2(0.2, 0.24), 0.04);
    light *= 1.0 - 0.85 * (1.0 - smoothstep(0.0, 0.035, abs(window.x)));
    light *= 1.0 - 0.85 * (1.0 - smoothstep(0.0, 0.035, abs(window.y)));
    float strip = box(vec2(r.x - 0.86, r.y + 0.05), vec2(0.05, 0.42), 0.05);
    return color + (light * 0.8 + strip * 0.3) * uGloss * vec3(1.0, 0.98, 0.94);
}

float line(vec2 p, vec2 a, vec2 b, float width) {
    float d = capsule(p, a, b, width, width * 0.35).x;
    return cover(d);
}

// A curve of a circle, open at the bottom or the top, for closed eyes and the mouth.
float arc(vec2 p, float radius, float width) {
    float d = max(abs(length(p) - radius) - width, p.y + radius * 0.25);
    return cover(d);
}

vec3 face(vec3 color, vec2 q) {
    vec2 m = vec2(abs(q.x), q.y);
    // Forehead stripes and cheek stripes.
    float stripes = line(q, vec2(0.0, 0.8), vec2(0.0, 0.42), 0.075);
    stripes = max(stripes, line(m, vec2(0.26, 0.78), vec2(0.2, 0.48), 0.065));
    stripes = max(stripes, line(m, vec2(1.02, -0.02), vec2(0.78, -0.03), 0.06));
    stripes = max(stripes, line(m, vec2(0.98, -0.26), vec2(0.76, -0.22), 0.055));
    color = mix(color, color * vec3(0.78, 0.5, 0.4), stripes);

    // Muzzle.
    float muzzle = length((m - vec2(0.15, -0.38)) * vec2(1.0, 1.25)) - 0.25;
    color = mix(color, color * vec3(1.05, 1.5, 2.4), (1.0 - smoothstep(-0.06, 0.05, muzzle)) * 0.9);

    // Eyes: an almond that closes into a sleepy curve.
    vec2 e = m - vec2(0.43, 0.02);
    float open = clamp(uEyes, 0.0, 1.0);
    float startled = max(uEyes - 1.0, 0.0);
    float size = 0.21 + 0.22 * startled;
    float height = max(open, 0.02);
    float almond = (length(e / vec2(1.0, height)) - size) * height;
    float eyeball = cover(almond) * smoothstep(0.08, 0.2, open);
    float iris = clamp(length(e) / size, 0.0, 1.0);
    vec3 eye = mix(vec3(0.62, 0.86, 0.36), vec3(0.16, 0.50, 0.30), iris);
    vec2 pupil = vec2(0.075 + 0.35 * startled, 0.17);
    eye = mix(eye, INK, cover((length(e / pupil) - 1.0) * pupil.x));
    eye = mix(eye, INK, smoothstep(0.82, 0.95, iris));
    // The highs swell the catch-light into a small sparkle.
    eye += cover(length(vec2(q.x - sign(q.x) * 0.43, q.y) - vec2(-0.06, 0.09)) - 0.045 - 0.03 * uGlint);
    color = mix(color, eye, eyeball);
    // The lid's edge, and the closed eye.
    color = mix(color, INK, cover(abs(almond) - 0.022) * smoothstep(0.08, 0.2, open));
    color = mix(color, INK, arc(e - vec2(0.0, 0.1), 0.19, 0.026) * (1.0 - smoothstep(0.08, 0.2, open)));

    // Nose and the two curves of the mouth.
    vec2 n = q - vec2(0.0, -0.25);
    float nose = max(abs(n.x) * 0.85 + (-n.y) * 0.75 - 0.075, n.y - 0.035);
    color = mix(color, PINK * 0.9, cover(nose - 0.015));
    color = mix(color, INK, arc(m - vec2(0.1, -0.35), 0.1, 0.018));
    return color;
}

float whiskers(vec2 q) {
    vec2 m = vec2(abs(q.x), q.y);
    float w = line(m, vec2(0.5, -0.3), vec2(1.42, -0.16), 0.014);
    w = max(w, line(m, vec2(0.52, -0.38), vec2(1.46, -0.4), 0.014));
    return max(w, line(m, vec2(0.5, -0.46), vec2(1.36, -0.64), 0.014));
}

vec3 backdrop(vec2 p) {
    float up = clamp((p.y + 0.6) / 3.2, 0.0, 1.0);
    vec3 wall = mix(vec3(0.24, 0.56, 0.56), vec3(0.10, 0.33, 0.40), smoothstep(0.0, 1.0, up));
    // A large pale disc behind the cat keeps its outline clear.
    float disc = length(p - vec2(0.0, 0.95));
    wall = mix(wall, vec3(0.50, 0.77, 0.71), 0.75 * (1.0 - smoothstep(1.36, 1.38, disc)));
    vec3 ground = mix(vec3(0.13, 0.38, 0.42), vec3(0.06, 0.22, 0.28), clamp(-p.y / 1.4, 0.0, 1.0));
    return mix(ground, wall, smoothstep(-0.006, 0.006, p.y));
}

// The cat over the color behind it.
vec3 paintCat(vec2 p, vec3 behind, out float alpha) {
    // Hat ripples: fine rings that run out from the belly and stay off the head and tail.
    vec2 center = p - vec2(-0.1, 0.45 * uSquash);
    float reach = length(center);
    float rings = sin(reach * 46.0 - uRipplePhase * 2.0) * uRipple * (1.0 - smoothstep(0.2, 1.3, reach));

    vec2 field = catField(p);
    alpha = cover(field.x);
    vec2 q = toHead(p);
    float lines = whiskers(q) * 0.75;
    if (alpha <= 0.0) {
        alpha = lines;
        return CREAM;
    }

    vec2 rest = toRest(p);
    vec3 n = bodyNormal(p);
    vec2 ringSlope = center / max(reach, 1e-4) * rings * 0.17;
    n = normalize(vec3(n.xy + ringSlope, n.z + 0.05));

    // Coat: a darker back with tabby bands across it, and a pale belly and chest.
    float bands = sin(rest.x * 13.0 + 1.6 * sin(rest.y * 3.2) + rest.y * 3.0);
    vec3 coat = mix(GINGER, GINGER_DEEP, smoothstep(0.45, 0.8, bands) * smoothstep(0.2, 0.62, rest.y) * 0.75);
    coat = mix(coat, CREAM, 0.75 * (1.0 - smoothstep(0.03, 0.2, p.y)) * smoothstep(0.0, 0.2, uPuddle) * 0.4);
    vec3 color = wet(coat, n);

    // Limbs and a wrapped tail lie in front: shaded on their own, with a contact shadow around them.
    vec3 limb = limbs(rest);
    float grown = smoothstep(0.1, 0.55, limb.z);
    float shade = (1.0 - smoothstep(0.0, 0.09, limb.x)) * grown;
    // Only a thin end is a paw; a thigh that lies on the body keeps the color of the coat.
    float sock = smoothstep(0.62, 0.8, limb.z) * (1.0 - smoothstep(0.13, 0.2, limb.y));
    vec3 leg = wet(mix(GINGER, CREAM, sock), limbNormal(p, limb));
    color = mix(color, color * 0.68, shade);
    color = mix(color, leg, cover(limb.x) * grown);

    vec3 t = tail(p);
    float wrapped = smoothstep(0.02, 0.25, t.z) * uTailInFront;
    // A standing tail shows wherever the body is not in front of it.
    float shown = max(wrapped, cover(-bodyField(p).x));
    vec3 tailCoat = mix(GINGER, GINGER_DEEP, smoothstep(0.35, 0.65, sin(t.z * 34.0)) * 0.8);
    tailCoat = mix(tailCoat, CREAM, smoothstep(0.84, 0.88, t.z));
    color = mix(color, color * 0.66, (1.0 - smoothstep(0.0, 0.09, t.x)) * wrapped);
    color = mix(color, wet(tailCoat, tailNormal(p, t)), cover(t.x) * shown);

    vec2 head = headField(p);
    color = mix(color, color * 0.6, 1.0 - smoothstep(0.0, 0.16, head.x + 0.05 * (q.y + 0.6)));
    vec3 fur = GINGER;
    float inner = cover(ear(q + vec2(0.0, 0.07), -0.11));
    fur = mix(fur, PINK, inner * smoothstep(0.42, 0.62, q.y));
    vec3 skin = face(wet(fur, headNormal(p, head)), q);
    color = mix(color, skin, cover(head.x));

    color = mix(color, CREAM, lines);
    alpha = max(alpha, lines);
    return color;
}

void main() {
    vec2 p = vPoint;
    vec3 color = backdrop(p) * uExposure;
    bool mirrored = p.y < 0.0;
    // The floor is polished: under the ground line it shows the cat again, upside down, shorter and fading.
    vec2 seen = mirrored ? vec2(p.x, -p.y * 1.15) : p;

    float width = (1.05 + uSpread) * 1.1;
    float shadow = exp(-p.x * p.x / (width * width) * 1.6) * exp(-abs(p.y) * 9.0);
    color *= 1.0 - 0.45 * shadow * (mirrored ? 1.0 : 0.0);

    float alpha;
    vec3 cat = paintCat(seen, color, alpha);
    if (mirrored) alpha *= 0.34 * exp(-seen.y * 1.9);
    color = mix(color, cat, alpha);

    // Written as display values on purpose: the palette above was picked by eye in sRGB.
    gl_FragColor = vec4(color, 1.0);
}
`;
