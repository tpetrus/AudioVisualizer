import { auroraFragmentFinish, auroraFragmentPrelude, auroraLayerSum, glslFloat } from './auroraShaders';
import { auroraTunnelConfig as config } from './auroraTunnelConfig';

// The standard three.js projection: the cone is a world-space mesh, so the camera, the model matrix and the pose all
// apply. uv.x runs around the cone (0 to 1, the seam duplicated) and uv.y along it (0 at the camera end, 1 at the ink end).
export const auroraTunnelVertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// The curtain's layer maths on the cone's surface (contract C4). Around the cone (u) takes the curtain's horizontal
// lattice coordinate: u times the layer's whole period, so the lattice wraps seamlessly at the seam. Along the cone (v)
// takes the vertical one, but as a repeating band phase scrolled toward the camera: the phase falls as the drift rises, so
// the pattern moves from the ink end to the camera end, and a drift wrap adds a whole number of band cycles, which fract
// removes. uHeight keeps setting each band's reach, the sway still acts inside the layer loop, and uParallax is not read
// (the camera's azimuth is already the cone's pose).
export const auroraTunnelCellExpression = 'vUv.x * period';
export const auroraTunnelYExpression = 'bandPhase';

export const auroraTunnelFragmentShader = /* glsl */ `${auroraFragmentPrelude}void main() {
    float bandPhase = fract(${glslFloat(config.bands)} * vUv.y + ${glslFloat(config.streamCycles)} * uDrift);
${auroraLayerSum(auroraTunnelCellExpression, auroraTunnelYExpression)}

    // Fade both ends of the cone so no ring is cut off at the start, no walls glare near the camera and the bands do not
    // pile up at the vanishing point, and fade the top of each band's phase so its wrap leaves no seam.
    float cameraFade = smoothstep(0.0, ${glslFloat(config.cameraFadeLength)}, vUv.y);
    float inkFade = 1.0 - smoothstep(${glslFloat(1 - config.inkFadeLength)}, 1.0, vUv.y);
    float bandFade = 1.0 - smoothstep(${glslFloat(1 - config.bandTopFade)}, 1.0, bandPhase);
    float mask = cameraFade * inkFade * bandFade;

${auroraFragmentFinish}
}
`;
