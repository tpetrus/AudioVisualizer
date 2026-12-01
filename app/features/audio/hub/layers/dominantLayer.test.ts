import { describe, expect, it } from 'vitest';
import { DominantLayer } from './dominantLayer';
import { DOMINANT_HOLD_SECONDS } from './layerConfig';
import { NO_DOMINANT_LAYER } from './types';

const DT = 1 / 60;
const [DRUMS, BASSLINE, LEAD] = [0, 1, 2];

// Steps `seconds` of frames with constant layer values and returns the answer after the last.
function hold(dominant: DominantLayer, seconds: number, drums: number, bassline: number, lead: number): number {
    let answer = dominant.value;
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        answer = dominant.step(drums, bassline, lead, DT);
    }
    return answer;
}

describe('DominantLayer', () => {
    it('reads -1 at rest', () => {
        const dominant = new DominantLayer();
        expect(hold(dominant, 3, 0, 0, 0)).toBe(NO_DOMINANT_LAYER);
    });

    it('names the layer that stands out only after it has held for the hold time', () => {
        const dominant = new DominantLayer();
        expect(hold(dominant, DOMINANT_HOLD_SECONDS * 0.6, 0, 0.9, 0)).toBe(NO_DOMINANT_LAYER);
        expect(hold(dominant, DOMINANT_HOLD_SECONDS, 0, 0.9, 0)).toBe(BASSLINE);
    });

    it('does not switch to a layer that leads by less than the margin', () => {
        const dominant = new DominantLayer();
        hold(dominant, 2, 0.5, 0, 0);
        expect(dominant.value).toBe(DRUMS);
        expect(hold(dominant, 4, 0.5, 0, 0.55)).toBe(DRUMS);
        expect(hold(dominant, 2, 0.5, 0, 0.9)).toBe(LEAD);
    });

    it('does not switch for a flash shorter than the hold time', () => {
        const dominant = new DominantLayer();
        hold(dominant, 2, 0.8, 0, 0);
        hold(dominant, DOMINANT_HOLD_SECONDS * 0.4, 0, 0, 1);
        hold(dominant, 2, 0.8, 0, 0);
        expect(dominant.value).toBe(DRUMS);
    });

    it('moves straight to the best layer when the current one has dropped below the floor', () => {
        const dominant = new DominantLayer();
        hold(dominant, 2, 0.8, 0, 0);
        const seen = new Set<number>();
        for (let i = 0; i < 180; i++) seen.add(dominant.step(0, 0.5, 0, DT));
        expect(dominant.value).toBe(BASSLINE);
        expect(seen.has(NO_DOMINANT_LAYER)).toBe(false);
    });

    it('goes back to -1 when every score is under the floor for the hold time', () => {
        const dominant = new DominantLayer();
        hold(dominant, 2, 0.8, 0, 0);
        expect(hold(dominant, 4, 0, 0, 0)).toBe(NO_DOMINANT_LAYER);
    });

    it('never switches twice within the hold time', () => {
        const dominant = new DominantLayer();
        const times: number[] = [];
        let last: number = NO_DOMINANT_LAYER;
        for (let i = 0; i < 60 * 30; i++) {
            // The leader changes every 0.2 s, faster than the hold.
            const phase = Math.floor(i / 12) % 3;
            const answer = dominant.step(phase === 0 ? 1 : 0, phase === 1 ? 1 : 0, phase === 2 ? 1 : 0, DT);
            if (answer !== last) times.push(i * DT);
            last = answer;
        }
        for (let i = 1; i < times.length; i++) {
            expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(DOMINANT_HOLD_SECONDS - 1e-9);
        }
    });

    it('ignores bad input and clamps dt', () => {
        const dominant = new DominantLayer();
        expect(dominant.step(NaN, -1, Infinity, NaN)).toBe(NO_DOMINANT_LAYER);
        hold(dominant, 2, 0.8, 0, 0);
        const before = dominant.value;
        expect(dominant.step(0.8, 0, 0, 1000)).toBe(before);
    });

    it('reset puts it back to -1 with no history', () => {
        const dominant = new DominantLayer();
        hold(dominant, 2, 0.8, 0, 0);
        dominant.reset();
        expect(dominant.value).toBe(NO_DOMINANT_LAYER);
        expect(hold(dominant, DOMINANT_HOLD_SECONDS * 0.6, 0.8, 0, 0)).toBe(NO_DOMINANT_LAYER);
    });
});
