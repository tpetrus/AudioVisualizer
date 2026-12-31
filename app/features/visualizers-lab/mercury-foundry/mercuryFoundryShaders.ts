// GLSL injected into MeshPhysicalMaterial with onBeforeCompile, so the chrome keeps three's own lighting and
// environment reflections.

// Six needle directions (unit vectors), turned by uSpin = (cos spinY, sin spinY, cos spinX, sin spinX).
export const MERCURY_VERTEX_PARS = /* glsl */ `
uniform float uSwell;
uniform float uSpike;
uniform float uSharp;
uniform vec4 uSpin;
uniform float uRippleFront;
uniform float uRippleAmp;
uniform float uBelt;
uniform float uShiver;
uniform float uTime;
varying vec3 vMercuryDir;
const vec3 NEEDLES[6] = vec3[6](
    vec3(0.0, 1.0, 0.0),
    vec3(0.894, 0.447, 0.0),
    vec3(-0.447, 0.447, 0.775),
    vec3(-0.447, 0.447, -0.775),
    vec3(0.0, -0.8, 0.6),
    vec3(0.6, -0.8, -0.2)
);
vec3 mercurySpin(vec3 v) {
    // About the vertical axis, then tilted about the horizontal one.
    vec3 r = vec3(uSpin.x * v.x + uSpin.y * v.z, v.y, -uSpin.y * v.x + uSpin.x * v.z);
    return vec3(r.x, uSpin.z * r.y - uSpin.w * r.z, uSpin.w * r.y + uSpin.z * r.z);
}
`;

export const MERCURY_VERTEX_BEGIN = /* glsl */ `
vec3 mercuryN = normalize(position);
vMercuryDir = mercuryN;
float needles = 0.0;
for (int i = 0; i < 6; i++) {
    needles += pow(max(dot(mercuryN, mercurySpin(NEEDLES[i])), 0.0), uSharp);
}
// The ring leaves the pole (+y) and travels outward with the kick's age.
float ringAngle = acos(clamp(mercuryN.y, -1.0, 1.0));
float ring = exp(-pow((ringAngle - uRippleFront) * 5.0, 2.0));
// The core pulse swells the equator; the highs run a fine, quick shiver over the whole surface.
float belt = exp(-pow(mercuryN.y * 3.5, 2.0));
float shiver = sin(dot(mercuryN, vec3(23.0, 31.0, 19.0)) + uTime * 11.0);
float push = uSwell + uSpike * min(needles, 1.0) + uRippleAmp * ring + uBelt * belt + uShiver * shiver;
vec3 transformed = position + normal * push;
`;

export const MERCURY_FRAGMENT_PARS = /* glsl */ `
uniform float uSeam;
uniform float uSparkle;
uniform float uLead;
uniform float uLeadHue;
uniform float uTime;
uniform float uGlintCells;
varying vec3 vMercuryDir;
vec3 mercuryHue(float h) {
    vec3 k = clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    return k;
}
float mercuryHash(vec3 p) {
    return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}
`;

export const MERCURY_FRAGMENT_EMISSIVE = /* glsl */ `
#include <emissivemap_fragment>
{
    vec3 d = normalize(vMercuryDir);
    // Snare: thin bright latitude and longitude seams.
    float lat = abs(fract(asin(clamp(d.y, -1.0, 1.0)) * 3.8197) - 0.5);
    // atan(0, 0) is undefined in GLSL, which is where both arguments land at the poles.
    float lon = abs(fract(atan(d.z, d.x + 1e-5) * 0.9549) - 0.5);
    float seam = max(1.0 - smoothstep(0.0, 0.03, lat), 1.0 - smoothstep(0.0, 0.03, lon));
    totalEmissiveRadiance += vec3(1.0) * seam * uSeam * 1.2;

    // Highs: small glints at grazing angles, which flicker with time.
    float grazing = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);
    float cell = mercuryHash(floor(d * uGlintCells) + floor(uTime * 12.0));
    float glint = step(0.93, cell) * grazing;
    totalEmissiveRadiance += vec3(1.0) * glint * uSparkle * 2.0;

    // Lead: an iridescent band around the blob, tinted by the lead hue.
    float bandCentre = 0.25 * sin(uTime * 0.4);
    float band = exp(-pow((d.y - bandCentre) * 4.0, 2.0));
    totalEmissiveRadiance += mercuryHue(uLeadHue + d.y * 0.25) * band * uLead * 0.7;
}
`;
