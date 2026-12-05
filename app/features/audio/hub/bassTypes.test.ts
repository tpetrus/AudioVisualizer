import { describe, expect, it } from 'vitest';
import { BASS_READERS, BASS_SOURCE_KINDS, createBassFrame } from './bassTypes';

describe('createBassFrame', () => {
    it('returns a frame at rest, a new object each time', () => {
        const frame = createBassFrame();
        expect(frame).toEqual({
            kickOnset: 0,
            kickStrength: 0,
            bassEnv: 0,
            presence: 0,
            lowEnd: 0,
            gateInput: 0,
        });
        expect(createBassFrame()).not.toBe(frame);
    });
});

describe('the contract lists', () => {
    it('name the kinds and the readers of the plan', () => {
        expect(BASS_SOURCE_KINDS).toEqual(['legacy', 'tracker']);
        expect(BASS_READERS).toHaveLength(6);
    });
});
