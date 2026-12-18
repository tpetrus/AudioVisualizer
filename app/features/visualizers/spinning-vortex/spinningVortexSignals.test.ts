import { describe, expect, it } from 'vitest';
import { labTestSignals } from '~/test/labThree';
import { KICK_GLOW_MAX, RIB_SPACING } from './spinningVortexConfig';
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

    it('twists and sways once per bar, counted from the beat position', () => {
        expect(map({ beatPosition: 1 }).twist).toBeGreaterThan(0);
        expect(map({ beatPosition: 3 }).twist).toBeLessThan(0);
        expect(map({ beatPosition: 1 }).swayX).toBeGreaterThan(0);
        expect(map({ beatPosition: 0 }).swayY).toBeGreaterThan(0);
    });

    // The tracker's bar phase jumps on a relock or a moved downbeat; the twist must not jump with it.
    it('ignores the bar phase, so a tracker jump never snaps the rotation', () => {
        const before = map({ beatPosition: 13.37, barPhase: 0.1 });
        const twist = before.twist;
        const swayX = before.swayX;
        const after = map({ beatPosition: 13.37, barPhase: 0.85 });
        expect(after.twist).toBe(twist);
        expect(after.swayX).toBe(swayX);
    });

    it('moves the twist smoothly as the beat position advances', () => {
        let previous = map({ beatPosition: 0 }).twist;
        for (let i = 1; i <= 400; i++) {
            const next = map({ beatPosition: i / 50 }).twist;
            // A fiftieth of a beat moves the twist by at most 0.06 * 2pi / 200.
            expect(Math.abs(next - previous)).toBeLessThanOrEqual((0.06 * 2 * Math.PI) / 200 + 1e-12);
            previous = next;
        }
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
