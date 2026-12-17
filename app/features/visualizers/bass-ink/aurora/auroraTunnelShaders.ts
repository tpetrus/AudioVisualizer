import { AURORA_MAX_LAYERS, auroraFragmentFinish, auroraFragmentPrelude, glslFloat } from './auroraShaders';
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

// The lane count of a layer as a function of its index, an if chain like the prelude's per-layer constants; a layer past
// the table's end reuses its last entry.
function laneFunction(): string {
    const lanes = Array.from(
        { length: AURORA_MAX_LAYERS },
        (_v, i) => config.lanes[Math.min(i, config.lanes.length - 1)],
    );
    const last = lanes.length - 1;
    const lines = lanes.slice(0, last).map((v, i) => `    if (i == ${i}) return ${glslFloat(v)};`);
    return `float layerLanes(int i) {\n${lines.join('\n')}\n    return ${glslFloat(lanes[last])};\n}`;
}

// The hyperspeed look (contract C6): thin light streaks running lengthwise along the cone, so in perspective they
// radiate from the vanishing point at the ink like star lines at warp speed. Nothing here repeats only along v (that
// would be a ring): each streak lives in one lane around the cone, and the lane's hash decides whether it exists, how
// fast it travels, how often it repeats along v, how bright and what color it is. A lane count is a whole number so the
// lattice closes at the uv seam, a speed multiplier is a whole number so the drift wrap (1 to 0) lands on the same picture,
// and uParallax is not read (the camera's azimuth is already the cone's pose).
export const auroraTunnelFragmentShader = /* glsl */ `${auroraFragmentPrelude}
uniform float uWarp;
${laneFunction()}

// A streak's brightness at q, its position within one repeat counted from the head: q = 0 is the head on the camera
// side and the tail trails toward the ink (larger q), like motion blur behind something moving toward the viewer.
float streakProfile(float q, float len) {
    float head = smoothstep(0.0, ${glslFloat(config.headSoftness)}, q);
    float tail = exp(-${glslFloat(config.tailDecay)} * q / len) * (1.0 - smoothstep(0.7 * len, len, q));
    return head * tail;
}

void main() {
    float sway = TAU * uSway;
    float energy = clamp(uIntensity, 0.0, 1.0);
    // The warp of a shape transition (uWarp, contract C8) stretches every streak toward warpLength, thins it and
    // brightens it a little; its speed-up arrives through uDrift.
    float len = mix(mix(${glslFloat(config.lengthRest)}, ${glslFloat(config.lengthLoud)}, energy), ${glslFloat(config.warpLength)}, uWarp);
    float veilLen = min(len * ${glslFloat(config.veilLength)}, 0.95);
    float density = ${glslFloat(config.laneDensity)} + ${glslFloat(config.laneDensityRipple)} * uRipple;
    // A lane is a fixed share of the circumference, and the cone is several times wider at the camera end than at the
    // ink end, so a lane-relative width would turn every streak into a wedge that fans out toward the viewer (it read as
    // spokes). Scaling by the radius here keeps a streak's width constant in the world, so perspective alone thickens it
    // as it nears the camera, as a real star line would.
    float radiusRatio = ${glslFloat(config.inkEndRadius)} / mix(${glslFloat(config.cameraEndRadius)}, ${glslFloat(config.inkEndRadius)}, vUv.y);

    vec3 sum = vec3(0.0);
    for (int i = 0; i < MAX_LAYERS; i++) {
        if (i >= uLayers) break;
        float fi = float(i);
        float depth = uLayers > 1 ? fi / float(uLayers - 1) : 1.0;
        float lanes = layerLanes(i);
        // The slow twist: the whole lane lattice turns a little with the sway, differently per layer. It only shifts u,
        // and the lane index below is taken modulo the lane count, so the seam stays closed.
        float u = vUv.x + ${glslFloat(config.twistAmplitude)} * sin(sway + fi * 1.9);
        float lanePos = u * lanes;
        float baseLane = floor(lanePos);
        float coreWidth = mix(${glslFloat(config.widthFar)}, ${glslFloat(config.widthNear)}, depth) * radiusRatio * mix(1.0, ${glslFloat(config.warpThin)}, uWarp);
        float layerGain = mix(${glslFloat(config.farGain)}, 1.0, depth) * (1.0 + ${glslFloat(config.warpGain)} * uWarp);
        // The wave and the veil let a streak reach past its own lane, so this pixel also adds the streaks of both
        // neighboring lanes; otherwise a lane edge would cut a streak off in a straight line.
        for (int k = -1; k <= 1; k++) {
            float lane = mod(baseLane + float(k), lanes);
            float within = lanePos - baseLane - float(k);
            float seed = fi * 17.31 + lane;
            float present = hash21(vec2(seed, 1.7));
            if (present > density) continue;
            float hSpeed = hash21(vec2(seed, 2.9));
            float hRepeat = hash21(vec2(seed, 4.1));
            float hPhase = hash21(vec2(seed, 5.3));
            float hGain = hash21(vec2(seed, 6.7));
            float hSide = hash21(vec2(seed, 8.3));
            float hTint = hash21(vec2(seed, 9.9));
            float hWave = hash21(vec2(seed, 11.3));
            // Whole numbers throughout: floor of a scaled hash is a whole float, so the drift wrap cannot jump.
            float speedSpan = floor(mix(0.4, 1.0, depth) * ${glslFloat(config.speedMax - config.speedMin)});
            float speed = ${glslFloat(config.speedMin)} + floor(hSpeed * (speedSpan + 1.0));
            float repeats = 1.0 + floor(hRepeat * ${glslFloat(config.repeatMax)});
            // Moving toward v = 0 (the camera) as the drift rises.
            float travel = repeats * vUv.y + speed * uDrift + hPhase;
            float q = fract(travel);
            float along = streakProfile(q, len);
            // A bright head that thins into its tail, like a comet: the head carries most of the light, so each streak
            // reads as a point of light racing past rather than a flat bar.
            float tailShare = clamp(q / len, 0.0, 1.0);
            float headGlow = 1.0 + ${glslFloat(config.headGlow)} * exp(-tailShare / ${glslFloat(config.headGlowShare)});
            // The aurora's sideways ripple: the center sways in a wave read from the same travel coordinate, so the
            // wave rides along with its streak like a streamer in a current. Whole cycles per repeat keep the drift wrap
            // seamless, and the radius ratio keeps the swing the same size in the world along the whole cone.
            float wave = ${glslFloat(config.waveAmplitude)} * radiusRatio * sin(TAU * (${glslFloat(config.waveCycles)} * travel + hWave) + sway);
            float dx = within - 0.5 - (hSide - 0.5) * 2.0 * ${glslFloat(config.laneJitter)} - wave;
            float coreDx = dx / (coreWidth * mix(1.0, ${glslFloat(config.tailWidth)}, tailShare));
            float veilDx = dx / (${glslFloat(config.veilWidth)} * radiusRatio);
            float flicker = 1.0 + ${glslFloat(config.shimmerDepth)} * uRipple * sin(sway * ${glslFloat(config.shimmerCycles)} + TAU * hPhase);
            float gain = flicker * (0.5 + 0.5 * hGain) * layerGain;
            // The veil: a dim, wide body around the streak that trails a little farther, so the streaks read as
            // translucent sheets of light like the curtain's rather than bare lines.
            float veil = streakProfile(q, veilLen) * exp(-veilDx * veilDx) * ${glslFloat(config.veilGain)};
            float light = (along * headGlow * exp(-coreDx * coreDx) + veil) * gain;
            float tintDepth = clamp(depth + (hTint - 0.5) * 0.5, 0.0, 1.0);
            vec3 tint = mix(
                depthTint(tintDepth, uPrevTint0, uPrevTint1, uPrevTint2),
                depthTint(tintDepth, uTint0, uTint1, uTint2),
                uTintMix
            );
            sum += tint * (light * ${glslFloat(config.streakGain)});
        }
    }

    // The haze: lengthwise filaments (whole cells around the cone, few along it) that stream toward the camera with the
    // drift. The noise is periodic around the cone but not along v, so the drift wrap would shift it by a whole number
    // of cells; two samples a whole stream apart are cross-faded by the drift, which makes the wrap land on the same
    // picture (the faint haze can afford the small contrast dip in the middle of the fade).
    float hazeU = vUv.x + ${glslFloat(config.twistAmplitude)} * sin(sway);
    float hazeY = ${glslFloat(config.hazeAlong)} * vUv.y + ${glslFloat(config.hazeStream)} * uDrift;
    float hazeA = periodicNoise(vec2(hazeU * ${glslFloat(config.hazeAround)}, hazeY), ${glslFloat(config.hazeAround)});
    float hazeB = periodicNoise(vec2(hazeU * ${glslFloat(config.hazeAround)}, hazeY - ${glslFloat(config.hazeStream)}), ${glslFloat(config.hazeAround)});
    float haze = mix(hazeA, hazeB, uDrift);
    float reach = ${glslFloat(config.hazeReachRest)} + ${glslFloat(config.hazeReachSpan)} * uHeight;
    vec3 hazeTint = mix(
        depthTint(haze, uPrevTint0, uPrevTint1, uPrevTint2),
        depthTint(haze, uTint0, uTint1, uTint2),
        uTintMix
    );
    sum += hazeTint * (smoothstep(0.35, 0.9, haze) * reach * ${glslFloat(config.hazeGain)});

    // Fade both ends of the cone so no streak is cut off at the start, no walls glare near the camera and the lanes do not
    // pile up at the vanishing point. There are no bands, so nothing fades along a band's phase.
    float cameraFade = smoothstep(0.0, ${glslFloat(config.cameraFadeLength)}, vUv.y);
    float inkFade = 1.0 - smoothstep(${glslFloat(1 - config.inkFadeLength)}, 1.0, vUv.y);
    float mask = cameraFade * inkFade;

${auroraFragmentFinish}
}
`;
