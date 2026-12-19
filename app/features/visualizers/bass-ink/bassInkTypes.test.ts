import { describe, expect, it } from 'vitest';
import { KICK_SLOTS } from './bassInkTypes';

describe('Bass Ink shared constants', () => {
    it('match the shader set size', () => {
        expect(KICK_SLOTS).toBe(8);
    });
});
