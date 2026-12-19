import { describe, expect, it } from 'vitest';
import { createSectionReadout } from './bassInkBounce';

describe('createSectionReadout', () => {
    it('creates a readout with the core gate closed at warm-up', () => {
        expect(createSectionReadout()).toEqual({ level: 0, trend: 0, phase: 0, coreGate: 0 });
    });
});
