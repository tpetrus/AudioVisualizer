// Shaders of the Bass Ink background dust. Used with a ShaderMaterial, so three.js declares `position`, the matrices and
// the precision for us. The GLSL strings carry no comments: they ship verbatim in the bundle, so the why-comments sit
// above each piece here.

// A point's twinkle factor, the same maths as the vertex shader: a sine around 1 with its own phase offset `rand`
// (0..1), so every point has its own constant mean of 1 and the mean over many points is 1 at any time. `phaseCycles`
// is the shared phase the CPU integrates, and `depth` is how far the factor swings (0.5 gives 0.5 to 1.5). Because the
// field's total light is constant, the twinkle can never read as a flash. Exported so a spec can check the mean; the
// GLSL below must match it.
// In bass ink's focused look every point also belongs to one of four groups, each following one texture layer of the
// music (the hats, the high band, the mid band, the lead): `spark` (0..1, the group's followed level) deepens the swing
// by up to `sparkDepth`, and `sparkPhase` is the group's own phase, which runs faster while its layer is busy. Both only
// change how far and how fast the factor swings around 1, so the mean stays 1 and a busy layer still cannot flash.
export function dustTwinkle(
    rand: number,
    phaseCycles: number,
    depth: number,
    spark = 0,
    sparkPhase = 0,
    sparkDepth = 0,
): number {
    return 1 + (depth + sparkDepth * spark) * Math.sin(6.2831853 * (phaseCycles + sparkPhase + rand));
}

// The phase is a uniform the CPU integrates, so a change of speed (the high band) bends the rate and never jumps the
// phase. Size attenuates with distance like the cloud's points and is clamped to the renderer's point size limit.
export const dustVertexShader = /*glsl*/ `
attribute float aRand;
attribute float aGroup;

uniform float uPhase;
uniform float uDepth;
uniform vec4 uSpark;
uniform vec4 uSparkPhase;
uniform float uSparkDepth;
uniform float uSize;
uniform float uPointScale;
uniform float uMaxPointSize;

varying float vTwinkle;

void main() {
    vec4 pick = vec4(equal(vec4(aGroup), vec4(0.0, 1.0, 2.0, 3.0)));
    float spark = dot(uSpark, pick);
    vTwinkle = 1.0 + (uDepth + uSparkDepth * spark) * sin(6.2831853 * (uPhase + dot(uSparkPhase, pick) + aRand));
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uSize * uPointScale / max(-mv.z, 0.1), 1.0, uMaxPointSize);
}
`;

// A soft round sprite in the palette's edge color mixed toward white (done on the CPU, so it is one uniform). The
// twinkle scales only this point's alpha.
export const dustFragmentShader = /*glsl*/ `
uniform vec3 uColor;
uniform float uAlpha;

varying float vTwinkle;

void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float d2 = dot(c, c);
    if (d2 > 1.0) {
        discard;
    }
    float soft = 1.0 - d2;
    gl_FragColor = vec4(uColor, uAlpha * vTwinkle * soft * soft);
    #include <colorspace_fragment>
}
`;
