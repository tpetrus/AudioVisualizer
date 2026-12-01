import { describe, expect, it } from 'vitest';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import type { BandLevels } from '~/features/visualizers/shared/bandLevels';
import { bassInkSceneConfig } from './bassInkSceneConfig';
import {
    FOCUSED_RIPPLE_GAIN,
    FOCUSED_RIPPLE_LOBES,
    FOCUSED_RIPPLE_SPEED,
    stepFocusedBands,
    stepFocusedRipple,
    stepFocusedStars,
    stepFocusedTexture,
    type FocusedTexture,
} from './inkFocused';

const { columns } = bassInkSceneConfig.spectrum;

function setup() {
    const fake = new FakeAudioHubLayers();
    return { fake, layers: fake.layers, targets: new Float32Array(columns) };
}

const mean = (values: Float32Array) => values.reduce((sum, v) => sum + v, 0) / values.length;

describe('inkFocused', () => {
    it('rests at zero: no swell, no ripple, no band levels and no texture', () => {
        const { layers, targets } = setup();
        targets.fill(1);
        stepFocusedRipple(0, 12.3, targets);
        expect(Math.max(...targets)).toBe(0);

        const bands: BandLevels = { bass: 1, mids: 1, highs: 1, combined: 1 };
        stepFocusedBands(layers, bands);
        expect(bands).toEqual({ bass: 0, mids: 0, highs: 0, combined: 0 });

        const texture: FocusedTexture = { mid: 1, high: 1 };
        stepFocusedTexture(layers, texture);
        expect(texture).toEqual({ mid: 0, high: 0 });
    });

    it('ripples exactly as tall as the swell, so the shell moves with the core', () => {
        const { targets } = setup();
        stepFocusedRipple(1, 0.4, targets);
        const full = Array.from(targets);
        expect(Math.max(...full)).toBeCloseTo(FOCUSED_RIPPLE_GAIN, 2);
        expect(Math.min(...full)).toBeCloseTo(0, 2);
        expect(mean(targets)).toBeCloseTo(FOCUSED_RIPPLE_GAIN / 2, 5);
        // Half the swell is half the ripple at every column: nothing but the swell sets its height.
        stepFocusedRipple(0.5, 0.4, targets);
        targets.forEach((value, column) => expect(value).toBeCloseTo(full[column] / 2, 6));
    });

    it('has its lobes travel along the rim over time', () => {
        const { targets } = setup();
        stepFocusedRipple(1, 0, targets);
        const before = Array.from(targets);
        // A quarter of a lobe's period later, the pattern has moved a quarter of a lobe along the columns.
        const lobe = columns / FOCUSED_RIPPLE_LOBES;
        stepFocusedRipple(1, 0.25 / FOCUSED_RIPPLE_SPEED, targets);
        for (let column = 0; column + lobe / 4 < columns; column++) {
            expect(targets[column + lobe / 4]).toBeCloseTo(before[column], 5);
        }
        // A whole period later it is back where it started.
        stepFocusedRipple(1, 1 / FOCUSED_RIPPLE_SPEED, targets);
        targets.forEach((value, column) => expect(value).toBeCloseTo(before[column], 5));
    });

    it('stays within 0..1 and reads a bad swell or clock as calm', () => {
        const { targets } = setup();
        stepFocusedRipple(Number.NaN, 1, targets);
        expect(Math.max(...targets)).toBe(0);
        stepFocusedRipple(5, Number.POSITIVE_INFINITY, targets);
        expect(Math.max(...targets)).toBeLessThanOrEqual(FOCUSED_RIPPLE_GAIN + 1e-9);
        expect(Math.min(...targets)).toBeGreaterThanOrEqual(0);
    });

    it('reads the orbit bands from the layers', () => {
        const { fake, layers } = setup();
        const bands: BandLevels = { bass: 0, mids: 0, highs: 0, combined: 0 };
        fake.set({ bassline: 0.6, low: 0.3, mid: 0.2, lead: 1, high: 0.1, hats: 0.4 });
        stepFocusedBands(layers, bands);
        expect(bands.bass).toBeCloseTo(0.6, 6);
        expect(bands.mids).toBeCloseTo(0.5, 6);
        expect(bands.highs).toBeCloseTo(0.4, 6);
        expect(bands.combined).toBeCloseTo((0.6 + 0.5 + 0.4) / 3, 6);
    });

    it("reads the stars from the texture layers in the dust's group order, and nothing from the bass or drums", () => {
        const { fake, layers } = setup();
        const stars = new Float32Array(4).fill(1);
        fake.set({ bassline: 1, kick: 1, snare: 1, low: 1 });
        stepFocusedStars(layers, stars);
        expect(Array.from(stars)).toEqual([0, 0, 0, 0]);
        fake.set({ hats: 0.25, high: 0.5, mid: Number.NaN, lead: 2 });
        stepFocusedStars(layers, stars);
        expect(Array.from(stars)).toEqual([0.25, 0.5, 0, 1]);
    });

    it('reads the texture from snare or mid and hats or high', () => {
        const { fake, layers } = setup();
        const texture: FocusedTexture = { mid: 0, high: 0 };
        fake.set({ mid: 0.3, snare: 0.8, high: 0.6, hats: 0.2 });
        stepFocusedTexture(layers, texture);
        expect(texture).toEqual({ mid: 0.8, high: 0.6 });
    });

    describe('the dominant layer (AC10)', () => {
        function busy(dominant: number) {
            const { fake, layers } = setup();
            fake.set({ bassline: 0.7, kick: 0.9, low: 0.4, mid: 0.5, snare: 0.6, lead: 0.3, high: 0.5, hats: 0.7 });
            fake.set({ dominant });
            const bands: BandLevels = { bass: 0, mids: 0, highs: 0, combined: 0 };
            const texture: FocusedTexture = { mid: 0, high: 0 };
            stepFocusedBands(layers, bands);
            stepFocusedTexture(layers, texture);
            return { bands, texture };
        }

        it('never changes the orbit levels', () => {
            const none = busy(-1);
            for (const dominant of [0, 1, 2]) {
                const other = busy(dominant);
                expect(other.bands).toEqual(none.bands);
            }
        });

        it('changes only the accent: how much the mid swirl and the high glints show, never above the layers alone', () => {
            const none = busy(-1);
            expect(none.texture).toEqual({ mid: 0.6, high: 0.7 });
            const drums = busy(0).texture;
            const bass = busy(1).texture;
            const lead = busy(2).texture;
            expect(drums).toEqual(none.texture);
            expect(bass.high).toBeLessThan(none.texture.high);
            expect(lead.mid).toBeLessThan(none.texture.mid);
            for (const texture of [drums, bass, lead]) {
                expect(texture.mid).toBeLessThanOrEqual(none.texture.mid);
                expect(texture.high).toBeLessThanOrEqual(none.texture.high);
            }
        });

        it('ignores an index it does not know', () => {
            expect(busy(7).texture).toEqual(busy(-1).texture);
            expect(busy(Number.NaN).texture).toEqual(busy(-1).texture);
        });
    });
});
