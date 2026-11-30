import { describe, expect, it } from 'vitest';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import type { BandLevels } from '~/features/visualizers/shared/bandLevels';
import { bassInkSceneConfig } from './bassInkSceneConfig';
import {
    createInkFocusedState,
    FOCUSED_BASS_SPREAD,
    FOCUSED_DRUM_SPREAD,
    FOCUSED_GROUP_COUNT,
    FOCUSED_GROUP_SCALE,
    FOCUSED_SWELL_SPREAD,
    stepFocusedBands,
    stepFocusedStars,
    stepFocusedTargets,
    stepFocusedTexture,
    type FocusedTexture,
} from './inkFocused';

const { columns, blurSigma } = bassInkSceneConfig.spectrum;

function setup() {
    const fake = new FakeAudioHubLayers();
    const state = createInkFocusedState(columns, blurSigma);
    return { fake, layers: fake.layers, state, targets: new Float32Array(columns) };
}

const group = columns / FOCUSED_GROUP_COUNT;

describe('inkFocused', () => {
    it('gives one scale per column group', () => {
        expect(FOCUSED_GROUP_SCALE).toHaveLength(FOCUSED_GROUP_COUNT);
    });

    it('rests at zero: no layers, no targets, no band levels and no texture', () => {
        const { layers, state, targets } = setup();
        targets.fill(1);
        stepFocusedTargets(layers, 0, state, targets);
        expect(Math.max(...targets)).toBe(0);

        const bands: BandLevels = { bass: 1, mids: 1, highs: 1, combined: 1 };
        stepFocusedBands(layers, bands);
        expect(bands).toEqual({ bass: 0, mids: 0, highs: 0, combined: 0 });

        const texture: FocusedTexture = { mid: 1, high: 1 };
        stepFocusedTexture(layers, texture);
        expect(texture).toEqual({ mid: 0, high: 0 });
    });

    it('puts each layer in its own group, in low-to-high order, as a hill rather than a block', () => {
        const { fake, layers, state, targets } = setup();
        const names = ['bassline', 'kick', 'low', 'mid', 'snare', 'lead', 'high', 'hats'] as const;
        names.forEach((name, index) => {
            fake.rest();
            fake.set({ [name]: 1 });
            stepFocusedTargets(layers, 0, state, targets);
            const peakAt = targets.indexOf(Math.max(...targets));
            expect(Math.floor(peakAt / group)).toBe(index);
            // The hill is soft: the peak is not a plateau of equal columns.
            expect(targets[peakAt]).toBeGreaterThan(0.4 * FOCUSED_GROUP_SCALE[index]);
            expect(targets[peakAt]).toBeLessThanOrEqual(FOCUSED_GROUP_SCALE[index]);
            expect(targets[Math.floor(peakAt / group) * group]).toBeLessThan(targets[peakAt]);
        });
    });

    it('keeps the lead small, since it only shapes the outline', () => {
        const { fake, layers, state, targets } = setup();
        fake.set({ lead: 1 });
        stepFocusedTargets(layers, 0, state, targets);
        expect(Math.max(...targets)).toBeLessThanOrEqual(0.25);
    });

    it('stays within 0..1 and treats bad values as 0', () => {
        const { fake, layers, state, targets } = setup();
        fake.set({ bassline: 5, kick: -2, snare: Number.NaN, hats: Number.POSITIVE_INFINITY });
        stepFocusedTargets(layers, 0, state, targets);
        expect(Math.min(...targets)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...targets)).toBeLessThanOrEqual(1);
        stepFocusedBands(layers, { bass: 0, mids: 0, highs: 0, combined: 0 });
    });

    it('lifts the whole outline with the bassline, more than with a drum hit, and its own group highest', () => {
        const { fake, layers, state, targets } = setup();
        fake.set({ bassline: 1 });
        stepFocusedTargets(layers, 0, state, targets);
        // The far end of the outline, the hats' group, rises with the bass alone.
        expect(targets[columns - 1]).toBeCloseTo(FOCUSED_BASS_SPREAD, 5);
        expect(Math.min(...targets)).toBeCloseTo(FOCUSED_BASS_SPREAD, 5);
        expect(targets.indexOf(Math.max(...targets))).toBeLessThan(group);

        fake.rest();
        fake.set({ kick: 1 });
        stepFocusedTargets(layers, 0, state, targets);
        expect(targets[columns - 1]).toBeCloseTo(FOCUSED_DRUM_SPREAD, 5);
        expect(FOCUSED_BASS_SPREAD).toBeGreaterThan(FOCUSED_DRUM_SPREAD);

        // The larger lift wins; the two never add up past it.
        fake.set({ kick: 1, bassline: 0.5 });
        stepFocusedTargets(layers, 0, state, targets);
        expect(targets[columns - 1]).toBeCloseTo(Math.max(FOCUSED_DRUM_SPREAD, 0.5 * FOCUSED_BASS_SPREAD), 5);
    });

    it("lifts the whole outline with the core's swell, under a full drum hit", () => {
        const { fake, layers, state, targets } = setup();
        stepFocusedTargets(layers, 1, state, targets);
        expect(Math.min(...targets)).toBeCloseTo(FOCUSED_SWELL_SPREAD, 5);
        expect(Math.max(...targets)).toBeCloseTo(FOCUSED_SWELL_SPREAD, 5);
        // A kick still rises out of the swell, so the beat stays visible on the shell.
        expect(FOCUSED_DRUM_SPREAD).toBeGreaterThan(FOCUSED_SWELL_SPREAD);
        fake.set({ kick: 1 });
        stepFocusedTargets(layers, 1, state, targets);
        expect(targets[columns - 1]).toBeCloseTo(FOCUSED_DRUM_SPREAD, 5);
        // A bad swell reads as none, and the lift never adds to the layers' own.
        fake.rest();
        stepFocusedTargets(layers, Number.NaN, state, targets);
        expect(Math.max(...targets)).toBe(0);
        stepFocusedTargets(layers, 5, state, targets);
        expect(Math.max(...targets)).toBeCloseTo(FOCUSED_SWELL_SPREAD, 5);
    });

    it('keeps the texture layers low, so they never shape the outline as the bass and the drums do', () => {
        // A full kick's own hill (above its 0.5 lift) against each texture layer's at the same full value.
        const { fake, layers, state, targets } = setup();
        fake.set({ kick: 1 });
        stepFocusedTargets(layers, 0, state, targets);
        const kickPeak = Math.max(...targets);
        expect(kickPeak).toBeGreaterThan(0.6);
        for (const name of ['low', 'mid', 'lead', 'high', 'hats'] as const) {
            fake.rest();
            fake.set({ [name]: 1 });
            stepFocusedTargets(layers, 0, state, targets);
            expect(Math.max(...targets)).toBeLessThanOrEqual(0.3);
            expect(Math.max(...targets)).toBeLessThan(kickPeak / 2);
        }
    });

    it('handles a column count that does not divide into the groups', () => {
        const fake = new FakeAudioHubLayers();
        const state = createInkFocusedState(20, 1);
        const out = new Float32Array(20);
        fake.set({ hats: 1, bassline: 1 });
        stepFocusedTargets(fake.layers, 0, state, out);
        expect(out[0]).toBeGreaterThan(0);
        expect(out[19]).toBeGreaterThan(0);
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
            const { fake, layers, state, targets } = setup();
            fake.set({ bassline: 0.7, kick: 0.9, low: 0.4, mid: 0.5, snare: 0.6, lead: 0.3, high: 0.5, hats: 0.7 });
            fake.set({ dominant });
            const bands: BandLevels = { bass: 0, mids: 0, highs: 0, combined: 0 };
            const texture: FocusedTexture = { mid: 0, high: 0 };
            stepFocusedTargets(layers, 0, state, targets);
            stepFocusedBands(layers, bands);
            stepFocusedTexture(layers, texture);
            return { targets: Array.from(targets), bands, texture };
        }

        it('never changes the field targets or the orbit levels', () => {
            const none = busy(-1);
            for (const dominant of [0, 1, 2]) {
                const other = busy(dominant);
                expect(other.targets).toEqual(none.targets);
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
