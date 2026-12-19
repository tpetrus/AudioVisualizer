import { describe, expect, it } from 'vitest';
import { SECTION_PHASE } from '~/features/rhythm/sectionEnergy';
import { glidePhaseScale, phaseScaleFor } from './phaseScale';
import { reactionConfig } from './reactionConfig';

describe('phaseScaleFor and glidePhaseScale', () => {
    it('is 1 when disabled or unknown and the configured scale otherwise', () => {
        expect(phaseScaleFor(SECTION_PHASE.warmUp, false)).toBe(1);
        expect(phaseScaleFor(undefined, true)).toBe(1);
        expect(phaseScaleFor(SECTION_PHASE.buildUp, true)).toBe(reactionConfig.bounce.phaseScale[1]);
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
});
