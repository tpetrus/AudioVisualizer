import { describe, expect, it } from 'vitest';
import { FORMATION_COUNT } from './reactionTypes';

describe('the shared reaction constants', () => {
    it('match the formation set size', () => {
        expect(FORMATION_COUNT).toBe(4);
    });
});
