import { VARIANT_BLEND_SECONDS, VARIANT_COUNT } from './spinningVortexConfig';

// The nave has three architecture variants (helical ribs, lancet windows, pointed arches). A section change blends the previous variant
// into the next one over about a second, so the architecture never cuts.
export interface VariantBlend {
    // Variant indices 0..2 and how far the blend has moved from `from` to `to`, 0..1.
    from: number;
    to: number;
    mix: number;
}

export function createVariantBlend(): VariantBlend {
    return { from: 0, to: 0, mix: 0 };
}

// Picks the variants from the song-change counter and the seconds since it last changed, writing into `out`. A counter
// of N shows variant N % 3; for the first second after a change the previous one (N - 1) is blended out.
export function pickVariants(sectionCount: number, sectionAge: number, out: VariantBlend): void {
    const to = wrap(sectionCount);
    out.to = to;
    if (sectionAge >= VARIANT_BLEND_SECONDS) {
        out.from = to;
        out.mix = 0;
        return;
    }
    out.from = wrap(sectionCount - 1);
    const t = Math.min(1, Math.max(0, sectionAge / VARIANT_BLEND_SECONDS));
    // Smoothstep, so the blend starts and ends gently.
    out.mix = t * t * (3 - 2 * t);
}

function wrap(count: number): number {
    const whole = Number.isFinite(count) ? Math.floor(count) : 0;
    return ((whole % VARIANT_COUNT) + VARIANT_COUNT) % VARIANT_COUNT;
}
