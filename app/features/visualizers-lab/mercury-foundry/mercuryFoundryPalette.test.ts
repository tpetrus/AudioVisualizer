import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { MERCURY_PALETTES, PALETTE_CROSSFADE_SECONDS, PaletteMixer, paletteBlend } from './mercuryFoundryPalette';

const blend = { from: 0, to: 0, mix: 0 };

describe('paletteBlend', () => {
    it('settles on the current palette when no change has happened', () => {
        expect(paletteBlend(0, SIGNAL_NEVER, blend)).toEqual({ from: MERCURY_PALETTES.length - 1, to: 0, mix: 1 });
    });

    it('starts a section change on the previous palette', () => {
        const result = paletteBlend(2, 0, blend);
        expect(result).toMatchObject({ from: 1, to: 2, mix: 0 });
    });

    it('crosses over about one second with a smooth ramp', () => {
        const half = paletteBlend(1, PALETTE_CROSSFADE_SECONDS / 2, blend).mix;
        const quarter = paletteBlend(1, PALETTE_CROSSFADE_SECONDS / 4, blend).mix;
        expect(half).toBeCloseTo(0.5);
        expect(quarter).toBeGreaterThan(0);
        expect(quarter).toBeLessThan(0.25);
        expect(paletteBlend(1, PALETTE_CROSSFADE_SECONDS, blend).mix).toBe(1);
    });

    it('wraps around the palette list and survives a negative age or count', () => {
        expect(paletteBlend(MERCURY_PALETTES.length, 5, blend).to).toBe(0);
        expect(paletteBlend(-1, -3, blend)).toMatchObject({ to: MERCURY_PALETTES.length - 1, mix: 0 });
    });
});

describe('PaletteMixer', () => {
    it('writes the first palette at rest and the blend midway, into the given colors', () => {
        const mixer = new PaletteMixer();
        const background = new Color();
        const chrome = new Color();
        mixer.mix(1, SIGNAL_NEVER, background, chrome);
        expect(background.getHex()).toBe(MERCURY_PALETTES[1].background);
        expect(chrome.getHex()).toBe(MERCURY_PALETTES[1].chrome);

        mixer.mix(1, 0, background, chrome);
        expect(background.getHex()).toBe(MERCURY_PALETTES[0].background);
        mixer.mix(1, PALETTE_CROSSFADE_SECONDS / 2, background, chrome);
        expect(background.getHex()).not.toBe(MERCURY_PALETTES[0].background);
        expect(background.getHex()).not.toBe(MERCURY_PALETTES[1].background);
    });
});
