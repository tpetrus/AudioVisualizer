// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { animates } from './motion';

describe('animates', () => {
    afterEach(() => {
        delete (window as { matchMedia?: unknown }).matchMedia;
    });

    it('is false without matchMedia, so an animated close takes effect at once', () => {
        expect(animates()).toBe(false);
    });

    it('follows the reduced-motion preference', () => {
        window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
        expect(animates()).toBe(true);
        expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');

        window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
        expect(animates()).toBe(false);
    });
});
