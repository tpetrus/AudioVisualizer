// Which material the enhanced look draws the cubes with (see cubesEnhancedConfig.ts, which takes it from here). It has a
// module of its own because the glints need it to choose their scale, and the config loads lazily with the look.
export type CubeMaterialVariant = 'glass' | 'opaqueEmissive';

export const CUBE_MATERIAL: CubeMaterialVariant = 'glass';
