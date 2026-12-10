import { describe, expect, it } from 'vitest';
import { KickHold } from './bassKickHold';

const DT = 0.01;

// Runs one kick: frames of `levels` (the harmonic level, also the bass level here), the kick on the first. Returns the outputs.
function afterKick(hold: KickHold, levels: number[]): number[] {
    return levels.map((level, i) => hold.step(DT, i === 0, level, level));
}

// A ringing kick in the harmonic level: a late rise, then a fall.
const ringing = [0.1, 0.1, 0.3, 0.6, 0.9, 1, 0.97, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.15, 0.1];

describe('KickHold', () => {
    it('keeps a ringing kick at the level heard between kicks', () => {
        const hold = new KickHold();
        // Between kicks the level is 0.1.
        for (let i = 0; i < 20; i++) hold.step(DT, false, 0.1, 0.1);
        const out = afterKick(hold, ringing);
        expect(Math.max(...out)).toBeLessThanOrEqual(0.1 + 1e-9);
    });

    it('lets a note that starts with the kick through once it holds near its peak', () => {
        const hold = new KickHold();
        const note = [0.1, 0.3, 0.6, 0.9, 1, ...new Array(30).fill(0.99)];
        const out = afterKick(hold, note);
        // Capped while it rises and for envSustainS after its peak, then the note's level.
        expect(out[4]).toBeLessThan(0.2);
        const through = out.findIndex((value) => value > 0.9);
        expect(through * DT).toBeGreaterThan(0.1);
        expect(through * DT).toBeLessThan(0.2);
    });

    it('lets a new note through when the level rises again after falling', () => {
        const hold = new KickHold();
        const levels = [...ringing.slice(0, 12), 0.5, 0.7, 0.9, 0.9];
        const out = afterKick(hold, levels);
        expect(out[13]).toBeCloseTo(0.7, 9);
    });

    it('lets the level through once the hold runs out, and does nothing with the hold off', () => {
        const hold = new KickHold({ envKickHoldS: 0.05 });
        const out = afterKick(hold, ringing);
        expect(out[5]).toBe(1);
        const off = new KickHold({ envKickHoldS: 0 });
        expect(afterKick(off, ringing)).toEqual(ringing);
    });

    it('is the same after a reset as when new', () => {
        const hold = new KickHold();
        const first = afterKick(hold, ringing);
        hold.reset();
        expect(afterKick(hold, ringing)).toEqual(first);
    });
});
