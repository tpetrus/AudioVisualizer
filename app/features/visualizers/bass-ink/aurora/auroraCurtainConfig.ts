import type { AuroraVariant } from './auroraTypes';

// One row of the layer table: how many curtain layers the shader sums and whether it adds the thin ray-streak octave.
export interface AuroraLayerRow {
    layers: number;
    rays: boolean;
}

// Tunables of the curtain mesh and its shader (contract C2, S2). The shader reads these as baked-in constants, so none
// of them can change after the program compiles; only the uniforms move at run time.
export interface AuroraCurtainConfig {
    // Layers and rays per look. A variant's rows are indexed by the enhanced look's step-down level and the last row
    // repeats for any level beyond the table. The CPU rasterizer (software) pays per pixel per layer, so it gets one
    // layer and no rays; the rich look spends its budget on depth and streaks and gives them back level by level.
    table: Readonly<Record<AuroraVariant, readonly AuroraLayerRow[]>>;
    // Share of a tint's luminance-gray that is mixed back in (0 keeps the palette's color, 1 is gray). The scene's ink
    // palette is vivid; the aurora should only hint at it, so it never competes with the cloud.
    desaturation: number;
    // The neutral dim gray every tint starts from, before the scene hands over its first palette.
    restTint: number;
    // The shader's per-layer pattern periods in lattice cells, far layer first. Whole numbers, because the camera's
    // parallax shifts a layer by parallax * period cells and the noise wraps modulo the period, so a full camera turn
    // (parallax going from 1 back to 0) lands on the identical picture. Near layers have more cells, so they sweep past
    // faster than far ones.
    periods: readonly number[];
    // Lattice cells per screen height unit, per layer. Slightly finer for nearer layers so near curtains read as
    // narrower, which sells the depth. The period divided by this is the layer's sweep speed.
    cellsPerUnit: readonly number[];
    // Brightness of the farthest layer relative to the nearest (1). Far light is dimmer, which is part of the depth.
    farGain: number;
    // How sharp the curtain bands are: the exponent applied to the smoothed noise. Higher gives narrower bright folds
    // with dark gaps between, which is what makes it read as curtains and not as fog.
    foldSharpness: number;
    // The noise range that maps to 0 and 1 for the band shape; values below `bandLow` are dark sky.
    bandLow: number;
    bandHigh: number;
    // Vertical frequency (radians per screen height) and sideways amplitude (cells) of the fold ripple at full and at
    // no uRipple. A little ripple is always present so a quiet passage still looks like drapery.
    foldFrequency: number;
    foldAmplitude: number;
    foldAmplitudeRest: number;
    // How far, in cells, the pattern sways sideways over a sway cycle, and how far the noise's second lattice axis
    // travels (that axis is what changes the band shapes slowly without any time uniform).
    swayAmplitude: number;
    swayDrift: number;
    // The curtain's bottom edge as a screen fraction (0 bottom, 1 top), the width of its fade in, the width of the fade
    // out below uHeight, and the least height the curtain reaches so a quiet passage still shows a low glow.
    baseY: number;
    bottomFade: number;
    topFade: number;
    minReach: number;
    // How much dimmer the upper part of a curtain is than its foot (0..1), as in real aurora, which glows from below.
    footBias: number;
    // The ray octave: each ray cell is 1/rayDensity of a pattern cell, so thin streaks. Must be a whole number so the
    // ray lattice still repeats with the pattern period. rayStrength is how deeply the streaks cut into the band.
    rayDensity: number;
    rayStrength: number;
    // The centre mask: a disc of this radius (screen height units, 1 is the half height) stays dark and the mask
    // opens over `centerSoftness`, so the area behind the cloud is left to the ink.
    centerRadius: number;
    centerSoftness: number;
}

export const auroraCurtainConfig: AuroraCurtainConfig = {
    table: {
        software: [{ layers: 1, rays: false }],
        standard: [{ layers: 2, rays: false }],
        rich: [
            { layers: 4, rays: true },
            { layers: 3, rays: true },
            { layers: 2, rays: true },
        ],
    },
    desaturation: 0.45,
    restTint: 0.12,
    periods: [8, 11, 14, 18],
    cellsPerUnit: [1.2, 1.4, 1.6, 1.8],
    farGain: 0.45,
    foldSharpness: 2.2,
    bandLow: 0.3,
    bandHigh: 0.85,
    foldFrequency: 5.5,
    foldAmplitude: 0.5,
    foldAmplitudeRest: 0.12,
    swayAmplitude: 0.35,
    swayDrift: 0.6,
    baseY: 0.1,
    bottomFade: 0.18,
    topFade: 0.35,
    minReach: 0.3,
    footBias: 0.55,
    rayDensity: 6,
    rayStrength: 0.6,
    centerRadius: 0.38,
    centerSoftness: 0.45,
};

// The most layers any row asks for: the shader's loop bound, and the length the per-layer arrays must reach.
export function maxLayerCount(config: Readonly<AuroraCurtainConfig> = auroraCurtainConfig): number {
    let most = 1;
    for (const rows of Object.values(config.table)) {
        for (const row of rows) most = Math.max(most, row.layers);
    }
    return most;
}

// The enhanced look's render scales, one per step-down level (ENHANCED_RENDER_SCALES in
// enhanced/bassInkEnhancedConfig.ts; a spec keeps the two equal). Copied rather than imported: that config is part of the
// lazily loaded enhanced look, and importing it here would split it into a chunk the standard look fetches too.
export const AURORA_RICH_RENDER_SCALES: readonly number[] = [1, 0.75, 0.5];

// The enhanced look's step-down level for its current render scale: the index of the nearest scale in the table, so a
// scale that is off by rounding still finds its level. A non-finite scale reads as full quality (level 0).
export function richLevelFor(renderScale: number): number {
    if (!Number.isFinite(renderScale)) return 0;
    let best = 0;
    for (let i = 1; i < AURORA_RICH_RENDER_SCALES.length; i++) {
        if (
            Math.abs(AURORA_RICH_RENDER_SCALES[i] - renderScale) <
            Math.abs(AURORA_RICH_RENDER_SCALES[best] - renderScale)
        ) {
            best = i;
        }
    }
    return best;
}

// The row for a variant at a level. A negative or non-finite level reads as 0 and a level past the table clamps to its
// last row, so a bad value from the scene can never index outside the table.
export function layerRow(
    variant: AuroraVariant,
    level: number,
    config: Readonly<AuroraCurtainConfig> = auroraCurtainConfig,
): AuroraLayerRow {
    const rows = config.table[variant];
    const index = Number.isFinite(level) && level > 0 ? Math.floor(level) : 0;
    return rows[Math.min(index, rows.length - 1)];
}
