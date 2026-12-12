// The section change: the oil-film palette flips and the pool flushes. Both are timed from HubSignals.sectionAge so
// nothing ever cuts.
export const PALETTE_CROSSFADE_SECONDS = 1;
export const FLUSH_SECONDS = 1;
// The extra dye decay rate at the start of a flush; it eases to 0 over FLUSH_SECONDS. exp(-5 / 2) leaves about 8% of
// the dye after the second, which reads as the pool clearing rather than blinking out.
export const FLUSH_RATE = 5;

// 0 selects palette A, 1 palette B. Every section change flips to the other one, so the target follows the parity of
// the section count and the mix eases there over PALETTE_CROSSFADE_SECONDS with a smoothstep.
export function paletteMixFor(sectionCount: number, sectionAge: number): number {
    const target = Math.abs(Math.trunc(sectionCount)) % 2;
    const progress = Math.min(1, Math.max(0, sectionAge / PALETTE_CROSSFADE_SECONDS));
    const eased = progress * progress * (3 - 2 * progress);
    return target === 1 ? eased : 1 - eased;
}

// Extra dye decay per second while the pool flushes, 0 outside the flush.
export function flushRateFor(sectionAge: number): number {
    if (sectionAge < 0 || sectionAge >= FLUSH_SECONDS) return 0;
    return FLUSH_RATE * (1 - sectionAge / FLUSH_SECONDS);
}
