// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getStrobePreference, setStrobePreference, shouldAskAboutStrobe, STROBE_KEY } from './strobePreference';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

function blockStorage(method: 'getItem' | 'setItem') {
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('blocked');
    });
}

describe('the strobe preference', () => {
    it('is off and unanswered on a first visit, and asking leaves nothing behind', () => {
        expect(getStrobePreference()).toBe(false);
        expect(shouldAskAboutStrobe()).toBe(true);
        expect(localStorage.length).toBe(0);
    });

    it.each([true, false])('remembers %s and does not ask again', (on) => {
        setStrobePreference(on);
        expect(getStrobePreference()).toBe(on);
        expect(shouldAskAboutStrobe()).toBe(false);
    });

    it('reads any text but true as off', () => {
        localStorage.setItem(STROBE_KEY, '1');
        expect(getStrobePreference()).toBe(false);
    });

    it('is off and never asks when storage cannot be read', () => {
        blockStorage('getItem');
        expect(getStrobePreference()).toBe(false);
        expect(shouldAskAboutStrobe()).toBe(false);
    });

    it('never asks and never throws when storage cannot be written', () => {
        blockStorage('setItem');
        expect(shouldAskAboutStrobe()).toBe(false);
        expect(() => setStrobePreference(true)).not.toThrow();
    });
});
