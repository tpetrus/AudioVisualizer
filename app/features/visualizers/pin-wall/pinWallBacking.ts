import * as THREE from 'three';
import { BACKING_COLOR, BACKING_METALNESS, BACKING_OFFSET, BACKING_ROUGHNESS, PIN_RADIUS_RATIO } from './pinWallConfig';
import type { PinLayout } from './pinWallTypes';

// What shows between the pins: dark machined plates with a socket around every pin and grooves between the panels, and
// a molten core behind them. The core is dark in a calm part; as the intensity builds it lights from the apex outward in
// the pins' own heat colors, and it swells with the bass.

export const pinWallCoreConfig = {
    // The glow's size in square radius in a calm part and at full intensity, and what a bass hit adds.
    spreadCalm: 0.2,
    spreadPeak: 0.95,
    spreadSwell: 0.12,
    // The share of the glow that comes and goes with the bass. Small on purpose: the plates cover much of the view, so a
    // deep swing here would flash the whole screen; the pins do the moving.
    swellShare: 0.3,
    momentGain: 0.2,
    // A swell rises fast and falls slowly, and one starts at most three times a second whatever the tempo.
    swellStart: 0.3,
    swellRiseSeconds: 0.05,
    swellHoldSeconds: 0.12,
    swellFallSeconds: 0.3,
    swellSpacingSeconds: 0.34,
} as const;

export interface PinWallCore {
    // 0..1: how hot the core is.
    glow: number;
    // How far out it reaches, in square radius.
    spread: number;
    // 0..1: the bass swell now, and the seconds since the last one started.
    swell: number;
    age: number;
}

export function createPinWallCore(): PinWallCore {
    return { glow: 0, spread: pinWallCoreConfig.spreadCalm, swell: 0, age: Infinity };
}

const clamp01 = (value: number): number => (value > 0 ? (value < 1 ? value : 1) : 0);

// One frame of the core, in place. `intensity` and `momentSwell` are the drive's (slow already), `push` is the bass
// ripple's, and `swellScale` damps the swell under reduced motion.
export function stepCore(
    core: PinWallCore,
    intensity: number,
    momentSwell: number,
    push: number,
    dt: number,
    swellScale = 1,
): void {
    const c = pinWallCoreConfig;
    const step = dt > 0 ? dt : 0;
    core.age += step;
    if (push > c.swellStart && core.age >= c.swellSpacingSeconds) core.age = 0;
    const target = core.age < c.swellHoldSeconds ? clamp01(push) : 0;
    const tau = target > core.swell ? c.swellRiseSeconds : c.swellFallSeconds;
    core.swell += (target - core.swell) * (1 - Math.exp(-step / tau));
    const swell = core.swell * swellScale;
    const hot = clamp01(intensity);
    core.glow = clamp01(hot * (1 - c.swellShare + c.swellShare * swell) + c.momentGain * momentSwell * hot);
    core.spread = c.spreadCalm + (c.spreadPeak - c.spreadCalm) * hot + c.spreadSwell * swell * hot;
}

export interface PinWallBackingUniforms {
    uGlow: { value: number };
    uSpread: { value: number };
    uPitch: { value: number };
    uExtent: { value: THREE.Vector2 };
}

export interface PinWallBackingMaterial {
    material: THREE.MeshStandardMaterial;
    uniforms: PinWallBackingUniforms;
}

const VERTEX_HEAD = /* glsl */ `
varying vec3 vPlate;
varying vec3 vPlateNormal;
`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vPlate;
varying vec3 vPlateNormal;
uniform float uGlow;
uniform float uSpread;
uniform float uPitch;
uniform vec2 uExtent;
`;

// The plate's markings, all from the plate's own flat position, so they need no texture. A pin runs back along its
// wedge's normal and meets the plate a little outward of where it stands, so the pin of a socket is looked up further in; distances are
// measured in the plate's plane, which keeps the sockets round on the tilted wedges. Every line fades to its average
// before it gets finer than the pixels, so the deep end of the funnel does not shimmer.
const FRAGMENT_MARKS = /* glsl */ `
vec3 plateN = normalize(vPlateNormal);
vec2 socketAt = vPlate.xy + plateN.xy * ${BACKING_OFFSET.toFixed(3)} * plateN.z;
vec2 toPin = (socketAt / uPitch - floor(socketAt / uPitch + 0.5));
float toPinZ = -dot(plateN.xy, toPin) / plateN.z;
float socket = length(vec3(toPin, toPinZ));
float socketPx = max(fwidth(socketAt.x), fwidth(socketAt.y)) / uPitch / plateN.z;
float socketFade = 1.0 - smoothstep(0.12, 0.4, socketPx);
float gap = 1.0 - smoothstep(${(PIN_RADIUS_RATIO + 0.04).toFixed(3)}, ${(PIN_RADIUS_RATIO + 0.1).toFixed(3)}, socket);
float lip = smoothstep(${(PIN_RADIUS_RATIO + 0.06).toFixed(3)}, ${(PIN_RADIUS_RATIO + 0.11).toFixed(3)}, socket)
    * (1.0 - smoothstep(${(PIN_RADIUS_RATIO + 0.14).toFixed(3)}, ${(PIN_RADIUS_RATIO + 0.24).toFixed(3)}, socket));
// The lattice point of this socket only holds a pin when it lies on this plate's own wedge and off its seams, by the
// rule the layout picks its pins with.
vec2 pinAt = floor(socketAt / uPitch + 0.5) * uPitch;
bool upright = abs(vPlate.y) * uExtent.x >= abs(vPlate.x) * uExtent.y;
float pinInside = upright
    ? pinAt.y * sign(vPlate.y) * uExtent.x - abs(pinAt.x) * uExtent.y
    : pinAt.x * sign(vPlate.x) * uExtent.y - abs(pinAt.y) * uExtent.x;
float hasPin = step(${PIN_RADIUS_RATIO.toFixed(3)} * uPitch, pinInside / length(uExtent));
float seamAt = min(abs(vPlate.x * uExtent.y - vPlate.y * uExtent.x), abs(vPlate.x * uExtent.y + vPlate.y * uExtent.x))
    / length(uExtent);
gap = mix(0.25, gap, socketFade) * hasPin;
lip *= socketFade * hasPin;
float plateU = max(abs(vPlate.x) / uExtent.x, abs(vPlate.y) / uExtent.y);
float panel = plateU * 9.0;
float panelPx = fwidth(panel);
float groove = (1.0 - smoothstep(0.02 + panelPx * 0.5, 0.04 + panelPx * 1.5, abs(panel - floor(panel + 0.5))))
    * (1.0 - smoothstep(0.1, 0.4, panelPx));
float seamGroove = 1.0 - smoothstep(0.06, 0.16, seamAt);
float cut = max(groove, seamGroove);
float panelTone = 0.85 + 0.3 * fract(sin(floor(panel) * 12.9898) * 43758.5453);
`;

const FRAGMENT_COLOR = /* glsl */ `
diffuseColor.rgb *= panelTone * (1.0 + 1.6 * lip) * (1.0 - 0.8 * gap) * (1.0 - 0.75 * cut);
`;

// The core is amber at the apex and a deep red further out, so the orange pins stand out against it. It shines through whatever is open: brightest in the sockets' gaps and the grooves, dimmer through the plate.
const FRAGMENT_GLOW = /* glsl */ `
float core = uGlow * (1.0 - smoothstep(uSpread * 0.15, uSpread + 0.2, plateU));
vec3 coreColor = mix(vec3(0.42, 0.03, 0.008), vec3(1.0, 0.24, 0.04), core * (1.0 - 0.8 * plateU));
totalEmissiveRadiance += coreColor * core * (0.2 + 0.8 * max(gap, max(groove, 0.45 * seamGroove)));
`;

export function createBackingMaterial(): PinWallBackingMaterial {
    const uniforms: PinWallBackingUniforms = {
        uGlow: { value: 0 },
        uSpread: { value: pinWallCoreConfig.spreadCalm },
        uPitch: { value: 1 },
        uExtent: { value: new THREE.Vector2(1, 1) },
    };
    const material = new THREE.MeshStandardMaterial({
        color: BACKING_COLOR,
        metalness: BACKING_METALNESS,
        roughness: BACKING_ROUGHNESS,
    });
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader =
            VERTEX_HEAD +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvPlate = position;\nvPlateNormal = normal;',
            );
        shader.fragmentShader =
            FRAGMENT_HEAD +
            shader.fragmentShader
                .replace('#include <color_fragment>', `#include <color_fragment>${FRAGMENT_MARKS}${FRAGMENT_COLOR}`)
                .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${FRAGMENT_GLOW}`);
    };
    material.customProgramCacheKey = () => 'pin-wall-backing';
    return { material, uniforms };
}

// Fits the markings to a new set of pins.
export function fitBackingUniforms(uniforms: PinWallBackingUniforms, layout: Readonly<PinLayout>): void {
    uniforms.uPitch.value = layout.pitch;
    uniforms.uExtent.value.set(layout.extent.halfWidth, layout.extent.halfHeight);
}
