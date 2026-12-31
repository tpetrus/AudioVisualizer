// The scene change (a drop or a song change): the oil-film palette flips and the pool flushes. Both are timed from the
// age of the set director's latest shape change so nothing ever cuts.
export const PALETTE_CROSSFADE_SECONDS = 1;
export const FLUSH_SECONDS = 1;
// The extra dye decay rate at the start of a flush; it eases to 0 over FLUSH_SECONDS. exp(-5 / 2) leaves about 8% of
// the dye after the second, which reads as the pool clearing rather than blinking out.
export const FLUSH_RATE = 5;

// 0 selects palette A, 1 palette B. Every scene change flips to the other one, so the target follows the parity of
// the change count and the mix eases there over PALETTE_CROSSFADE_SECONDS with a smoothstep.
export function paletteMixFor(changeCount: number, changeAge: number): number {
    const target = Math.abs(Math.trunc(changeCount)) % 2;
    const progress = Math.min(1, Math.max(0, changeAge / PALETTE_CROSSFADE_SECONDS));
    const eased = progress * progress * (3 - 2 * progress);
    return target === 1 ? eased : 1 - eased;
}

// Extra dye decay per second while the pool flushes, 0 outside the flush.
export function flushRateFor(changeAge: number): number {
    if (changeAge < 0 || changeAge >= FLUSH_SECONDS) return 0;
    return FLUSH_RATE * (1 - changeAge / FLUSH_SECONDS);
}
