import { Color } from 'three';

// A studio tint and the tint the chrome reflects through. The studio colors are all light grays of nearly the same
// brightness, so a palette change never reads as a brightness jump (AC9).
interface MercuryPalette {
    background: number;
    chrome: number;
}

export const MERCURY_PALETTES: readonly MercuryPalette[] = [
    { background: 0xe6e8ea, chrome: 0xffffff },
    { background: 0xece8e2, chrome: 0xffe3c4 },
    { background: 0xe2e8ec, chrome: 0xc9e3ff },
    { background: 0xe9e4ec, chrome: 0xe3d4ff },
];

// A section change crossfades over this long (AC9: never a cut).
export const PALETTE_CROSSFADE_SECONDS = 1;

export interface PaletteBlend {
    from: number;
    to: number;
    // 0 shows `from`, 1 shows `to`.
    mix: number;
}

function wrapIndex(index: number): number {
    const count = MERCURY_PALETTES.length;
    return ((Math.trunc(index) % count) + count) % count;
}

// Which two palettes are blended and by how much. Each section change moves on to the next palette; sectionAge is
// SIGNAL_NEVER before the first change, which settles on the current palette with no fade.
export function paletteBlend(sectionCount: number, sectionAge: number, out: PaletteBlend): PaletteBlend {
    out.to = wrapIndex(sectionCount);
    out.from = wrapIndex(sectionCount - 1);
    const t = Math.min(1, Math.max(0, sectionAge / PALETTE_CROSSFADE_SECONDS));
    out.mix = t * t * (3 - 2 * t);
    return out;
}

// Holds the palettes as Colors and writes the blended pair into the scene's colors, in place.
export class PaletteMixer {
    private readonly backgrounds = MERCURY_PALETTES.map((palette) => new Color(palette.background));
    private readonly chromes = MERCURY_PALETTES.map((palette) => new Color(palette.chrome));
    private readonly blend: PaletteBlend = { from: 0, to: 0, mix: 1 };

    mix(sectionCount: number, sectionAge: number, background: Color, chrome: Color): void {
        const { from, to, mix } = paletteBlend(sectionCount, sectionAge, this.blend);
        background.lerpColors(this.backgrounds[from], this.backgrounds[to], mix);
        chrome.lerpColors(this.chromes[from], this.chromes[to], mix);
    }
}
