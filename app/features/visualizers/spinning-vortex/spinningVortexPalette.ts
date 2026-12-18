// The vortex's emissive palette (contract C1 in docs/plans/spinning-vortex/enhance-contracts.md). Both looks include
// this chunk, so the basic look needs no lazy import. Everything here is linear color.

// The largest each emissive term may add, in linear color. None is above what the old shading could reach: the
// ember's 2.0, the frost's 6.75 (1.5 times the sparkle's 4.5 peak), the rib strobe's 0.2 and the end core's 3.75
// (2.5 times its 1.5 intensity lift). The veins are new, so they get a bound of their own, below 1. A brighter palette
// therefore changes hue and contrast, never how much light a flash or a beat can add.
export const VORTEX_EMISSIVE_BOUNDS = {
    veins: 0.9,
    ember: 2.0,
    frost: 6.75,
    strobe: 0.2,
    endCore: 3.75,
} as const;

export type VortexEmissiveBounds = typeof VORTEX_EMISSIVE_BOUNDS;

const TAU = 2 * Math.PI;

// A GLSL float literal. The shaders module has the same helper, but it imports this one, so a copy avoids a cycle.
function glslFloat(value: number): string {
    return Number.isInteger(value) ? value.toFixed(1) : String(value);
}

// The palette's fixed colors, as the GLSL declares them.
const WARM = [1.0, 0.36, 0.2] as const; // amber to magenta, near the camera
const COOL = [0.05, 0.62, 0.95] as const; // teal to deep blue, far away
const LUMA = [0.299, 0.587, 0.114] as const;

// Where the warm-to-cool ramp starts and ends along the depth, and how far the variant's tint pulls it.
const RAMP_START = 0.1;
const RAMP_END = 0.85;
const TINT_BASE = 0.4;
const TINT_ENERGY = 0.2;
const TINT_SATURATION = 2.0;
const LEAD_PULL = 0.15;

export const VORTEX_PALETTE_GLSL = /* glsl */ `
const float VORTEX_TAU = ${glslFloat(TAU)};
const float VORTEX_VEINS_MAX = ${glslFloat(VORTEX_EMISSIVE_BOUNDS.veins)};
const float VORTEX_EMBER_MAX = ${glslFloat(VORTEX_EMISSIVE_BOUNDS.ember)};
const float VORTEX_FROST_MAX = ${glslFloat(VORTEX_EMISSIVE_BOUNDS.frost)};
const float VORTEX_STROBE_MAX = ${glslFloat(VORTEX_EMISSIVE_BOUNDS.strobe)};
const float VORTEX_END_CORE_MAX = ${glslFloat(VORTEX_EMISSIVE_BOUNDS.endCore)};

// A fully saturated hue, h in turns (period 1).
vec3 vortexHue(float h) {
    return clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
}

// The base hue of a point: warm near the camera and cool far away, pulled toward the variant's saturated tint and a
// little toward the lead's hue, with a slow periodic wobble along phase. energy is the slow intensity, never a flash.
vec3 vortexPalette(float depth, float phase, vec3 variantTint, float leadHue, float energy) {
    float farMix = smoothstep(${glslFloat(RAMP_START)}, ${glslFloat(RAMP_END)}, clamp(depth, 0.0, 1.0));
    vec3 ramp = mix(vec3(${WARM.map(glslFloat).join(', ')}), vec3(${COOL.map(glslFloat).join(', ')}), farMix);
    vec3 wave = 0.5 + 0.5 * cos(VORTEX_TAU * (phase + vec3(0.0, 1.0 / 3.0, 2.0 / 3.0)));
    ramp *= 0.8 + 0.2 * wave;
    vec3 vivid = clamp(mix(vec3(dot(variantTint, vec3(${LUMA.map(glslFloat).join(', ')}))), variantTint, ${glslFloat(TINT_SATURATION)}), 0.0, 1.0);
    vec3 tinted = mix(ramp, vivid, ${glslFloat(TINT_BASE)} + ${glslFloat(TINT_ENERGY)} * clamp(energy, 0.0, 1.0));
    return clamp(mix(tinted, vortexHue(leadHue), ${glslFloat(LEAD_PULL)}), 0.0, 1.0);
}

// Scales a color so its largest channel is at most 1.
vec3 vortexUnit(vec3 c) {
    return c / max(1.0, max(c.r, max(c.g, c.b)));
}

// The sum of the emissive terms. Each is a color (largest channel at most 1) times a weight clamped to 0..1 times that
// term's fixed bound, so no term can exceed the light it had before the palette changed.
vec3 vortexEmission(
    vec3 veinColor, float veinWeight,
    vec3 emberColor, float emberWeight,
    vec3 frostColor, float frostWeight,
    vec3 strobeColor, float strobeWeight,
    vec3 coreColor, float coreWeight
) {
    return vortexUnit(veinColor) * clamp(veinWeight, 0.0, 1.0) * VORTEX_VEINS_MAX
        + vortexUnit(emberColor) * clamp(emberWeight, 0.0, 1.0) * VORTEX_EMBER_MAX
        + vortexUnit(frostColor) * clamp(frostWeight, 0.0, 1.0) * VORTEX_FROST_MAX
        + vortexUnit(strobeColor) * clamp(strobeWeight, 0.0, 1.0) * VORTEX_STROBE_MAX
        + vortexUnit(coreColor) * clamp(coreWeight, 0.0, 1.0) * VORTEX_END_CORE_MAX;
}
`;

function clamp01(x: number): number {
    return Math.min(1, Math.max(0, x));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
}

// GLSL fract: x - floor(x), also for negative x.
function fract(x: number): number {
    return x - Math.floor(x);
}

// The CPU port of vortexHue, one channel at a time.
function hueChannel(h: number, offset: number): number {
    return clamp01(Math.abs(fract(h + offset) * 6 - 3) - 1);
}

// A float64 port of `vortexPalette`, written line for line, so specs can show that the variants and the lead hues give
// different colors. `tint` is the variant's tint, `out` receives linear r, g, b in 0..1.
export function vortexPaletteCpu(
    depth: number,
    phase: number,
    tint: ArrayLike<number>,
    leadHue: number,
    energy: number,
    out: number[] | Float64Array,
): void {
    const farMix = smoothstep(RAMP_START, RAMP_END, clamp01(depth));
    const luma = tint[0] * LUMA[0] + tint[1] * LUMA[1] + tint[2] * LUMA[2];
    const lead = [hueChannel(leadHue, 0), hueChannel(leadHue, 2 / 3), hueChannel(leadHue, 1 / 3)];
    const pull = TINT_BASE + TINT_ENERGY * clamp01(energy);
    for (let i = 0; i < 3; i++) {
        const ramp = WARM[i] + (COOL[i] - WARM[i]) * farMix;
        const wave = 0.5 + 0.5 * Math.cos(TAU * (phase + i / 3));
        const shaded = ramp * (0.8 + 0.2 * wave);
        const vivid = clamp01(luma + (tint[i] - luma) * TINT_SATURATION);
        const tinted = shaded + (vivid - shaded) * pull;
        out[i] = clamp01(tinted + (lead[i] - tinted) * LEAD_PULL);
    }
}
