import { describe, expect, it } from 'vitest';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { BANDS } from './trioColorWaveConfig';
import { stepTrioGates, stepTrioTipTint, TRIO_TIP_TINT_BASE } from './trioFocused';

function gatesFor(
    values: Parameters<FakeAudioHubLayers['set']>[0],
    bass: { bassEnv?: number; kickStrength?: number } = {},
): number[] {
    const fake = new FakeAudioHubLayers();
    fake.set(values);
    const out = new Float32Array(BANDS.length);
    stepTrioGates(fake.layers, { bassEnv: bass.bassEnv ?? 0, kickStrength: bass.kickStrength ?? 0 }, out);
    return Array.from(out);
}

describe('stepTrioGates', () => {
    it('writes one gate per sheet, in BANDS order (highs, mids, bass), all 0 at rest', () => {
        expect(BANDS.map((band) => band.name)).toEqual(['Highs', 'Mids', 'Bass']);
        expect(gatesFor({})).toEqual([0, 0, 0]);
    });

    it('opens the bass sheet on the bassline, the kick or the low band, whichever is largest', () => {
        expect(gatesFor({}, { bassEnv: 0.7 })).toEqual([0, 0, expect.closeTo(0.7, 6)]);
        expect(gatesFor({ low: 0.4 }, { bassEnv: 0.2, kickStrength: 0.9 })[2]).toBeCloseTo(0.9, 6);
        expect(gatesFor({ low: 0.5 })[2]).toBeCloseTo(0.5, 6);
    });

    it('opens the mids on the mid band or the snare, with only half of the lead', () => {
        expect(gatesFor({ snare: 0.8, mid: 0.3 })[1]).toBeCloseTo(0.8, 6);
        expect(gatesFor({ lead: 1 })[1]).toBeCloseTo(0.5, 6);
    });

    it('opens the highs on the high band or the hats', () => {
        expect(gatesFor({ hats: 0.6, high: 0.2 })[0]).toBeCloseTo(0.6, 6);
    });

    it('stays within 0..1 and treats bad values as 0', () => {
        expect(gatesFor({ mid: Number.NaN, hats: -1 }, { bassEnv: 5 })).toEqual([0, 0, 1]);
    });
});

describe('stepTrioTipTint', () => {
    it('eases toward the brightness over about a second, never past it', () => {
        let tint = TRIO_TIP_TINT_BASE;
        tint = stepTrioTipTint(tint, 1, 1 / 60);
        expect(tint).toBeGreaterThan(TRIO_TIP_TINT_BASE);
        expect(tint).toBeLessThan(TRIO_TIP_TINT_BASE + 0.05);
        for (let i = 0; i < 300; i++) tint = stepTrioTipTint(tint, 1, 1 / 60);
        expect(tint).toBeCloseTo(0.85, 3);
        for (let i = 0; i < 300; i++) tint = stepTrioTipTint(tint, 0, 1 / 60);
        expect(tint).toBeCloseTo(TRIO_TIP_TINT_BASE, 3);
    });

    it('caps a long step and ignores a bad one', () => {
        expect(stepTrioTipTint(0.5, 1, 10)).toBeCloseTo(stepTrioTipTint(0.5, 1, 0.1), 9);
        expect(stepTrioTipTint(0.6, 1, Number.NaN)).toBe(0.6);
        expect(stepTrioTipTint(0.6, 1, -1)).toBe(0.6);
        expect(stepTrioTipTint(0.6, Number.NaN, 0.1)).toBeLessThan(0.6);
    });
});
