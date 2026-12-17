import { describe, expect, it } from 'vitest';
import { SECTION_PHASE } from '../../rhythm/sectionEnergy';
import { bassInkConfig } from './bassInkConfig';
import { createSectionReadout, glidePhaseScale, phaseScaleFor } from './bassInkBounce';

describe('phaseScaleFor, glidePhaseScale and the readout', () => {
    it('is 1 when disabled or unknown and the configured scale otherwise', () => {
        expect(phaseScaleFor(SECTION_PHASE.warmUp, false)).toBe(1);
        expect(phaseScaleFor(undefined, true)).toBe(1);
        expect(phaseScaleFor(SECTION_PHASE.buildUp, true)).toBe(bassInkConfig.bounce.phaseScale[1]);
        expect(phaseScaleFor(9 as never, true)).toBe(1);
        expect(phaseScaleFor(SECTION_PHASE.warmUp, true)).toBeLessThan(phaseScaleFor(SECTION_PHASE.peak, true));
    });

    it('glides toward the target and holds on a bad dt', () => {
        expect(glidePhaseScale(1, 0.5, 0)).toBe(1);
        expect(glidePhaseScale(1, 0.5, Number.NaN)).toBe(1);
        const after = glidePhaseScale(1, 0.5, 1);
        expect(after).toBeLessThan(1);
        expect(after).toBeGreaterThan(0.5);
    });

    it('creates a readout with the core gate closed at warm-up', () => {
        expect(createSectionReadout()).toEqual({ level: 0, trend: 0, phase: 0, coreGate: 0 });
    });
});
