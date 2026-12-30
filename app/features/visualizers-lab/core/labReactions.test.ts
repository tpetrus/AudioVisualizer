import { describe, expect, it } from 'vitest';
import { LabScript } from '~/test/labReactions';
import { DETAIL } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import { bodySwell, fineMotion, innerPulse, kickLevel, liveliness } from './labReactions';

describe('labReactions', () => {
    it("takes the body's swell from the mode's own", () => {
        const focused = new LabScript(true);
        const full = new LabScript(false);
        for (const { reactions } of [focused, full]) {
            reactions.swell = 0.4;
            reactions.shellSwell = 0.6;
        }
        expect(bodySwell(focused.frame)).toBe(0.4);
        expect(bodySwell(full.frame)).toBe(0.6);
    });

    it('lets a kick die away, and reads 0 before the first one', () => {
        const script = new LabScript(true);
        expect(kickLevel(script.reactions, 5)).toBe(0);
        script.kick(0.8);
        expect(kickLevel(script.reactions, 5)).toBe(0.8);
        script.reactions.kickAge = 0.2;
        expect(kickLevel(script.reactions, 5)).toBeCloseTo(0.8 / Math.E, 9);
    });

    it('sizes the inner pulse by the section phase', () => {
        const { reactions } = new LabScript(true);
        reactions.corePulse = 0.8;
        reactions.phaseScale = 0.5;
        expect(innerPulse(reactions)).toBe(0.4);
    });

    it('is liveliest at the peak and never still', () => {
        const { reactions } = new LabScript(true);
        reactions.phaseScale = 1;
        expect(liveliness(reactions)).toBe(1);
        reactions.phaseScale = 0;
        expect(liveliness(reactions)).toBe(0.5);
    });

    it('reads fine motion from the highs or the busiest layer, so both modes have some', () => {
        const { reactions } = new LabScript(true);
        reactions.high = 0.3;
        expect(fineMotion(reactions)).toBe(0.3);
        reactions.detail[DETAIL.lead] = 0.5;
        expect(fineMotion(reactions)).toBe(0.5);
    });
});
