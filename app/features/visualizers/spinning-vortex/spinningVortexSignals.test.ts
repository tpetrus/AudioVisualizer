import { describe, expect, it } from 'vitest';
import { labTestSignals } from '~/test/labThree';
import { KICK_GLOW_MAX, REST_SWAY_X, REST_SWAY_Y, REST_TWIST, RIB_SPACING } from './spinningVortexConfig';
import { createSpinningVortexValues, mapSpinningVortexSignals } from './spinningVortexSignals';

function map(values: Parameters<typeof labTestSignals>[0]) {
    return mapSpinningVortexSignals(labTestSignals(values), createSpinningVortexValues());
}

describe('mapSpinningVortexSignals', () => {
    it('is calm at rest', () => {
        const v = map({});
        expect(v).toMatchObject({
            travel: 0,
            wallHeave: 0,
            vaultHeave: 0,
            ribPush: 0,
            kickGlow: 0,
            strobe: 0,
            fissure: 0,
            frost: 0,
            lead: 0,
        });
    });

    it('travels exactly one rib per beat', () => {
        expect(map({ beatPosition: 1 }).travel).toBe(RIB_SPACING);
        expect(map({ beatPosition: 2.5 }).travel).toBeCloseTo(2.5 * RIB_SPACING);
    });

    it('heaves the walls and vault with sub and bass', () => {
        expect(map({ sub: 1 }).wallHeave).toBeGreaterThan(0);
        expect(map({ bass: 1 }).wallHeave).toBeGreaterThan(0);
        expect(map({ sub: 1 }).vaultHeave).toBeGreaterThan(0);
        expect(map({ bass: 1 }).vaultHeave).toBeGreaterThan(0);
    });

    it('twists and sways with the bar phase', () => {
        expect(map({ barPhase: 0.25 }).twist).toBeGreaterThan(0);
        expect(map({ barPhase: 0.75 }).twist).toBeLessThan(0);
        expect(map({ barPhase: 0.25 }).swayX).toBeGreaterThan(0);
        expect(map({ barPhase: 0 }).swayY).toBeGreaterThan(0);
    });

    // The resting motion runs every bar, so it is kept almost still (motion sickness); see REST_TWIST.
    it('keeps the resting twist and sway almost still', () => {
        for (let i = 0; i < 16; i++) {
            const v = map({ barPhase: i / 16 });
            expect(Math.abs(v.twist)).toBeLessThanOrEqual(REST_TWIST);
            expect(Math.abs(v.swayX)).toBeLessThanOrEqual(REST_SWAY_X);
            expect(Math.abs(v.swayY)).toBeLessThanOrEqual(REST_SWAY_Y);
        }
        // The far nave (30 units deep) turns at most about 7 degrees either way.
        expect((REST_TWIST * 30 * 180) / Math.PI).toBeLessThan(7.5);
    });

    it('pushes the ribs and glows locally on a kick but never strobes', () => {
        const v = map({ kickStrength: 1 });
        expect(v.ribPush).toBeGreaterThan(0);
        expect(v.kickGlow).toBe(KICK_GLOW_MAX);
        expect(KICK_GLOW_MAX).toBeLessThanOrEqual(0.15);
        expect(v.strobe).toBe(0);
    });

    it('strobes only from flash', () => {
        const v = map({ flash: 0.8 });
        expect(v.strobe).toBe(0.8);
        expect(v.ribPush).toBe(0);
    });

    it('wires snare, hats, lead and lead hue to their own channels', () => {
        expect(map({ snareStrength: 0.6 })).toMatchObject({ fissure: 0.6, frost: 0, lead: 0 });
        expect(map({ hats: 0.4 })).toMatchObject({ fissure: 0, frost: 0.4, lead: 0 });
        expect(map({ lead: 0.7, leadHue: 0.3, time: 5 })).toMatchObject({ lead: 0.7, leadHue: 0.3, time: 5 });
    });

    it('crossfades the architecture on a section change', () => {
        expect(map({ sectionCount: 1, sectionAge: 0.5 }).variant).toMatchObject({ from: 0, to: 1 });
        expect(map({ sectionCount: 1, sectionAge: 0.5 }).variant.mix).toBeCloseTo(0.5);
    });

    it('writes into the object it was given', () => {
        const out = createSpinningVortexValues();
        expect(mapSpinningVortexSignals(labTestSignals({ sub: 1 }), out)).toBe(out);
    });
});
