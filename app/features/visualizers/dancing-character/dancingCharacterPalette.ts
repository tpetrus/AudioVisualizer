import * as THREE from 'three';
import { CLUB_TILE_LIGHTNESS, CLUB_TILE_SATURATION } from './dancingCharacterConfig';

// The floor's palette, shared with the room. ClubSet owns one instance and updates it in place; the floor's tiles and
// the room's tubes both read it through paletteColor, so they never drift apart.
export interface ClubPalette {
    readonly rainbow: boolean;
    // 0..1, where the rainbow starts on the color wheel.
    readonly hueOffset: number;
    readonly floor: THREE.Color;
    readonly accent: THREE.Color;
}

// Writes the palette's color at `place` (0..1 around the wheel, wrapped here) into `out`: in rainbow mode the hue is
// hueOffset + place, otherwise the floor color blended toward the accent by a cosine of the place.
export function paletteColor(palette: ClubPalette, place: number, out: THREE.Color): THREE.Color {
    if (palette.rainbow) {
        const hue = place + palette.hueOffset;
        return out.setHSL(hue - Math.floor(hue), CLUB_TILE_SATURATION, CLUB_TILE_LIGHTNESS);
    }
    const mix = 0.5 + 0.5 * Math.cos(place * Math.PI * 2);
    return out.copy(palette.floor).lerp(palette.accent, mix);
}
