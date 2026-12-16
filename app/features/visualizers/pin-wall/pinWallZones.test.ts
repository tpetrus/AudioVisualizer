import { describe, expect, it } from 'vitest';
import { HUB_BANDS } from '~/features/rhythm/rhythmConfig';
import {
    RIPPLE_HISTORY,
    RIPPLE_SAMPLE_HZ,
    RIPPLE_SPEED,
    ZONE_COUNT,
    ZONE_HIGH,
    ZONE_LOW,
    ZONE_MID,
    ZONE_PROFILE_SIZE,
    createZoneState,
    sampleProfile,
    stepZones,
    zoneInputs,
} from './pinWallZones';

const DT = 1 / 60;

function bandsWith(values: Partial<Record<(typeof HUB_BANDS)[number], number>>): number[] {
    return HUB_BANDS.map((band) => values[band] ?? 0);
}

// The profile value at square radius u.
const at = (profile: Float32Array, u: number) => sampleProfile(profile, u);

describe('zoneInputs', () => {
    it('takes the loudest low band for the center, the louder mid band for the wedges and the highs for the rim', () => {
        const out = new Float32Array(ZONE_COUNT);
        zoneInputs(bandsWith({ sub: 0.2, kick: 0.9, bass: 0.4, lowMid: 0.3, mid: 0.6, highs: 0.5 }), out);
        expect(Array.from(out)).toEqual([0.9, 0.6, 0.5].map(Math.fround));
    });

    it('clamps to 0..1 and reads a missing band as 0', () => {
        const out = new Float32Array(ZONE_COUNT);
        zoneInputs([2, -1, Number.NaN], out);
        expect(Array.from(out)).toEqual([1, 0, 0]);
    });
});

describe('stepZones', () => {
    it('rests flat without input', () => {
        const state = createZoneState();
        for (let i = 0; i < 30; i++) stepZones(state, new Float32Array(ZONE_COUNT), DT);
        expect(Math.max(...state.profile)).toBe(0);
        expect(state.profile).toHaveLength(ZONE_PROFILE_SIZE);
    });

    it.each([
        ['bass', ZONE_LOW, 0],
        ['mids', ZONE_MID, 0.5],
        ['highs', ZONE_HIGH, 1],
    ] as const)('lifts the %s zone most at its own place along the funnel', (_name, zone, center) => {
        const state = createZoneState();
        const inputs = new Float32Array(ZONE_COUNT);
        for (let i = 0; i < 30; i++) stepZones(state, inputs, DT);
        inputs[zone] = 1;
        for (let i = 0; i < 6; i++) stepZones(state, inputs, DT);
        expect(state.drives[zone]).toBeGreaterThan(0.8);
        const peak = at(state.profile, center);
        for (const other of [0, 0.5, 1]) if (other !== center) expect(peak).toBeGreaterThan(at(state.profile, other));
    });

    it('falls back when a band holds steady, so a loud mix does not pin the wall up', () => {
        const state = createZoneState();
        const inputs = new Float32Array([1, 1, 1]);
        for (let i = 0; i < 20; i++) stepZones(state, inputs, DT);
        const onset = at(state.profile, 0.5);
        for (let i = 0; i < 600; i++) stepZones(state, inputs, DT);
        expect(at(state.profile, 0.5)).toBeLessThan(onset * 0.6);
        expect(state.drives[ZONE_MID]).toBeGreaterThan(0);
    });

    it('sends a hit out as a ripple that arrives later and weaker the farther it travels', () => {
        // The frame the profile peaks at u after a short bass hit at the center, and how high that peak is.
        const crest = (u: number) => {
            const state = createZoneState();
            const inputs = new Float32Array(ZONE_COUNT);
            for (let i = 0; i < 60; i++) stepZones(state, inputs, DT);
            inputs[ZONE_LOW] = 1;
            for (let i = 0; i < 4; i++) stepZones(state, inputs, DT);
            inputs[ZONE_LOW] = 0;
            let best = -1;
            let frame = -1;
            for (let f = 0; f < 90; f++) {
                stepZones(state, inputs, DT);
                const value = at(state.profile, u);
                if (value > best) {
                    best = value;
                    frame = f;
                }
            }
            return { best, frame };
        };
        const near = crest(0.4);
        const far = crest(0.8);
        expect(near.best).toBeGreaterThan(0.02);
        expect(far.best).toBeGreaterThan(0);
        expect(far.best).toBeLessThan(near.best);
        // The extra 0.4 of u takes 0.4 / RIPPLE_SPEED seconds, within a few frames.
        const expectedFrames = (0.4 / RIPPLE_SPEED) * 60;
        expect(Math.abs(far.frame - near.frame - expectedFrames)).toBeLessThan(4);
    });

    it('damps the ripples by the given scale and leaves the direct response alone', () => {
        const run = (scale: number) => {
            const state = createZoneState();
            const inputs = new Float32Array(ZONE_COUNT);
            for (let i = 0; i < 60; i++) stepZones(state, inputs, DT, scale);
            inputs[ZONE_HIGH] = 1;
            for (let i = 0; i < 15; i++) stepZones(state, inputs, DT, scale);
            return state;
        };
        const full = run(1);
        const none = run(0);
        expect(Array.from(none.drives)).toEqual(Array.from(full.drives));
        expect(at(full.profile, 0.7)).toBeGreaterThan(at(none.profile, 0.7));
    });

    it('keeps the history bounded through a long frame and ignores a negative dt', () => {
        const state = createZoneState();
        const inputs = new Float32Array([1, 1, 1]);
        stepZones(state, inputs, (RIPPLE_HISTORY * 3) / RIPPLE_SAMPLE_HZ);
        expect(state.history.every(Number.isFinite)).toBe(true);
        const before = Array.from(state.levels);
        stepZones(state, inputs, -1);
        expect(Array.from(state.levels)).toEqual(before);
        expect(state.profile.every(Number.isFinite)).toBe(true);
    });
});

describe('sampleProfile', () => {
    it('interpolates between points and clamps u to 0..1', () => {
        const profile = new Float32Array([0, 1, 0]);
        expect(sampleProfile(profile, 0.25)).toBeCloseTo(0.5);
        expect(sampleProfile(profile, 0.5)).toBe(1);
        expect(sampleProfile(profile, -3)).toBe(0);
        expect(sampleProfile(profile, 7)).toBe(0);
    });
});
