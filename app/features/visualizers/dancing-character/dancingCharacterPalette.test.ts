import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { paletteColor, type ClubPalette } from './dancingCharacterPalette';
import { CLUB_TILE_LIGHTNESS, CLUB_TILE_SATURATION } from './dancingCharacterConfig';

function palette(overrides: Partial<ClubPalette> = {}): ClubPalette {
    return {
        rainbow: true,
        hueOffset: 0,
        floor: new THREE.Color('#2b3a55'),
        accent: new THREE.Color('#ff7ab6'),
        ...overrides,
    };
}

describe('paletteColor', () => {
    it('places a rainbow color at the hue offset plus the place, wrapped', () => {
        const out = new THREE.Color();
        const expected = new THREE.Color().setHSL(0.25, CLUB_TILE_SATURATION, CLUB_TILE_LIGHTNESS);
        expect(paletteColor(palette({ hueOffset: 0.5 }), 0.75, out)).toBe(out);
        expect(out.equals(expected)).toBe(true);
        // A negative place wraps as well.
        paletteColor(palette({ hueOffset: 0.5 }), -0.25, out);
        expect(out.r).toBeCloseTo(expected.r, 6);
        expect(out.g).toBeCloseTo(expected.g, 6);
        expect(out.b).toBeCloseTo(expected.b, 6);
    });

    it('blends the floor toward the accent by a cosine of the place when the rainbow is off', () => {
        const p = palette({ rainbow: false });
        const out = new THREE.Color();
        // Place 0 is the full accent, place 0.5 the floor.
        paletteColor(p, 0, out);
        expect(out.equals(p.accent)).toBe(true);
        paletteColor(p, 0.5, out);
        expect(out.r).toBeCloseTo(p.floor.r, 6);
        expect(out.b).toBeCloseTo(p.floor.b, 6);
    });
});
