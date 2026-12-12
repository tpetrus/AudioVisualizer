// The enhanced look's tuning. The bloom is the only thing it adds, and it is driven by the Bloom control and the
// already-capped hub flash, so the flash cap and the kick-glow limit hold (AC10).
export const spinningVortexEnhancedConfig = {
    // Bloom strength = settings.bloom * (BASE + FLASH_GAIN * flash). At the default Bloom of 0.6 that is 0.27 at rest and
    // 0.42 at a full flash; at Bloom 1 it tops out at 0.7, under cubes' 0.9 and bass-ink's 1.2. The numbers are low on
    // purpose: the march is already bright and its frames (a captured 22 s and 26 s of summer2000) read near white, so
    // the bloom is a soft halo and the flash lifts it by about half of what is already there, never a second flash.
    bloomBase: 0.45,
    bloomFlashGain: 0.25,
    // The march color is linear and unclamped here; only light above this blooms, so the dark nave and the faint kick
    // glow stay clean and only the brightest crystal blooms (cubes and bass-ink use 0.55 on darker scenes).
    bloomThreshold: 0.8,
    bloomRadius: 0.5,
    // Below this many device pixels on a side the bloom's mip chain would reach zero-size targets, so it is off.
    bloomMinSidePx: 32,
} as const;
