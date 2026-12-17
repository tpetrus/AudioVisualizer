import { bassInkSceneConfig } from '../bass-ink/bassInkSceneConfig';

// Shaders of the Bass Ink spray: points thrown off the shell on bass hits. Used with a ShaderMaterial, so three.js
// declares `position` (here the point's origin), the matrices and the precision. All motion is here: the CPU only
// writes a point's origin, direction, birth time and strength once, when a burst is emitted.
//
// The GLSL strings carry no comments: they ship verbatim in the bundle, so the why-comments sit above each piece here.

// The distance a point has traveled `age` seconds after birth: it leaves at `speed` and drag slows it with time
// constant `drag`, so the distance approaches speed * drag and never passes it. That bound is what keeps the spray
// inside the fit's worst-case envelope. The vertex shader uses the same maths.
export function sprayOffset(
    age: number,
    speed: number = bassInkSceneConfig.spray.speed,
    drag: number = bassInkSceneConfig.spray.dragSeconds,
): number {
    return age <= 0 ? 0 : speed * drag * (1 - Math.exp(-age / drag));
}

// A point's alpha envelope (0..1, before strength, intensity and the peak alpha): 0 before birth and from `life` on,
// a linear rise over `attack` so a burst eases in instead of popping, then a linear fall to 0 at `life`. The vertex
// shader computes the same value and hands it to the fragment stage.
export function sprayAlpha(
    age: number,
    attack: number = bassInkSceneConfig.spray.attackSeconds,
    life: number = bassInkSceneConfig.spray.lifeSeconds,
): number {
    if (age < 0 || age >= life) {
        return 0;
    }
    return age < attack ? age / attack : (life - age) / (life - attack);
}

// The orbit (bass ink's hyperspeed tunnel, contract C7): with uOrbit above 0, a speck that has left the shell is carried,
// after uOrbitHandoff seconds, around the axis from the ink toward the camera, out to the tunnel's radius (widening as it
// streams) and toward the camera at an accelerating rate, so it joins the streaks flying past. It works in world space,
// so the cloud's own turning (the spray's model matrix) does not bend the orbit. The elapsed orbit time is scaled by
// uOrbit, so at 0 every term is 0 and the speck stays exactly where the drag formula puts it, and a style fade eases the
// whole orbit in and out. Shared by the standard and the enhanced spray shader so the two never disagree.
export const sprayOrbitDeclarations = /*glsl*/ `
uniform float uOrbit;
uniform vec3 uOrbitCenter;
uniform vec3 uOrbitAxis;
uniform float uOrbitHandoff;
uniform float uOrbitRadius;
uniform float uOrbitFlare;
uniform float uOrbitRadiusSeconds;
uniform float uOrbitSpin;
uniform float uOrbitStream;
uniform float uOrbitNearFade;
`;

export const sprayOrbitFunctions = /*glsl*/ `
vec3 sprayOrbitWorld(vec3 world, float age) {
    float t = max(age - uOrbitHandoff, 0.0) * uOrbit;
    vec3 rel = world - uOrbitCenter;
    float along = dot(rel, uOrbitAxis);
    vec3 radial = rel - uOrbitAxis * along;
    float r = length(radial);
    vec3 dir = r > 1e-4 ? radial / r : vec3(0.0);
    float angle = uOrbitSpin * t;
    vec3 turned = dir * cos(angle) + cross(uOrbitAxis, dir) * sin(angle);
    float stream = uOrbitStream * t * t;
    float target = uOrbitRadius + uOrbitFlare * stream;
    float radius = r + max(target - r, 0.0) * (1.0 - exp(-t / uOrbitRadiusSeconds));
    return uOrbitCenter + uOrbitAxis * (along + stream) + turned * radius;
}

float sprayOrbitFade(float viewDepth) {
    return mix(1.0, smoothstep(0.6, uOrbitNearFade, viewDepth), uOrbit);
}
`;

// Declarations. `position` is the origin, `aDir` the unit outward direction, `aBirth` the birth time (far in the past
// for unused slots) and `aStrength` the burst strength. The uniforms after them are constants from bassInkSceneConfig.
const VERTEX_HEADER = /*glsl*/ `
attribute vec3 aDir;
attribute float aBirth;
attribute float aStrength;

uniform float uTime;
uniform float uSpeed;
uniform float uDrag;
uniform float uLife;
uniform float uAttack;
uniform float uSize;
uniform float uMaxPointSize;
uniform float uPointScale;

varying float vStrength;
${sprayOrbitDeclarations}${sprayOrbitFunctions}`;

// Dead points (not born yet, or older than their life) are sent outside the clip volume, so they cost no fragments.
// Live ones move by the drag formula, then the orbit (a no-op at uOrbit 0), and take their strength times the
// attack/fall envelope and the orbit's fade near the camera.
const VERTEX_MAIN = /*glsl*/ `
void main() {
    float age = uTime - aBirth;
    if (age < 0.0 || age >= uLife) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 0.0;
        vStrength = 0.0;
        return;
    }
    vec3 p = position + aDir * uSpeed * uDrag * (1.0 - exp(-age / uDrag));
    vec4 world = modelMatrix * vec4(p, 1.0);
    vec4 mv = viewMatrix * vec4(sprayOrbitWorld(world.xyz, age), 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uSize * uPointScale / max(-mv.z, 0.1), 1.0, uMaxPointSize);
    vStrength = aStrength * (age < uAttack ? age / uAttack : (uLife - age) / (uLife - uAttack)) * sprayOrbitFade(-mv.z);
}
`;

export const sprayVertexShader = [VERTEX_HEADER, VERTEX_MAIN].join('');

// The alpha scale already holds the peak alpha times the flash-intensity control, so intensity 0 draws nothing. It is
// the only brightness input here, and bursts are rate limited, so the spray never flashes the frame.
export const sprayFragmentShader = /*glsl*/ `
uniform vec3 uColor;
uniform float uAlphaScale;

varying float vStrength;

void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float d2 = dot(c, c);
    if (d2 > 1.0) {
        discard;
    }
    float soft = 1.0 - d2;
    gl_FragColor = vec4(uColor, uAlphaScale * vStrength * soft * soft);
    #include <colorspace_fragment>
}
`;
