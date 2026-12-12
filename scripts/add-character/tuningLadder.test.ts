import { describe, expect, it } from 'vitest';
import { buildLadder, withArms, withTwistLegs } from './tuningLadder';

const mi = {
    lambada: { amplitude: [{ group: 'arms', scale: 0.6, restBlend: 0.3 }] },
    twist: {
        amplitude: [
            { group: 'arms', scale: 0.6 },
            { group: 'legs', scale: 0.92 },
        ],
    },
};

describe('tuning ladder', () => {
    it('lowers the twist legs without touching the input', () => {
        const out = withTwistLegs(mi, 0.85);
        expect(out.twist.amplitude?.[1].scale).toBe(0.85);
        expect(mi.twist.amplitude[1].scale).toBe(0.92);
        expect(withTwistLegs({}, 0.85).twist.amplitude).toEqual([{ group: 'legs', scale: 0.85 }]);
    });
    it('sets the arms in every dance, keeping rest blends', () => {
        const out = withArms({ ...mi, salsa: {} }, 0.5);
        expect(out.lambada.amplitude?.[0]).toEqual({ group: 'arms', scale: 0.5, restBlend: 0.3 });
        expect(out.salsa.amplitude).toEqual([{ group: 'arms', scale: 0.5 }]);
    });
    it('orders five candidates from none to the most adjusted', () => {
        const ladder = buildLadder({ lambada: {} }, mi);
        expect(ladder.map((c) => c.tuning === null)).toEqual([true, false, false, false, false]);
        expect(ladder[4].tuning?.twist.amplitude?.find((e) => e.group === 'arms')?.scale).toBe(0.5);
        expect(ladder[4].label).toContain('arms 0.5');
    });
});
