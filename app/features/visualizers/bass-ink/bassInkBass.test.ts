import { describe, expect, it } from 'vitest';
import { LayerKicks } from './bassInkBass';
import { bassInkSceneConfig } from './bassInkSceneConfig';

describe('LayerKicks', () => {
    const { kickArm, kickRearm, kickMinIntervalSeconds } = bassInkSceneConfig.bass;

    it('starts a kick when the layer rises through the arm level, once per hit, with its value', () => {
        const kicks = new LayerKicks();
        kicks.step(0, 0);
        kicks.step(0.8, 0.016);
        expect(kicks.bumpCount).toBe(1);
        expect(kicks.bumpTarget).toBe(0.8);
        expect(kicks.weight).toBe(1);
        // Held high, and wobbling above the re-arm level, it is still the same hit.
        kicks.step(1, 0.032);
        kicks.step(kickRearm + 0.01, 0.3);
        kicks.step(0.9, 0.35);
        expect(kicks.bumpCount).toBe(1);
        // Below the re-arm level, the next rise is a new hit.
        kicks.step(0, 0.4);
        kicks.step(kickArm, 0.45);
        expect(kicks.bumpCount).toBe(2);
    });

    it('starts no two kicks closer than the minimum interval', () => {
        const kicks = new LayerKicks();
        kicks.step(1, 0);
        kicks.step(0, kickMinIntervalSeconds / 4);
        kicks.step(1, kickMinIntervalSeconds / 2);
        expect(kicks.bumpCount).toBe(1);
        kicks.step(0, kickMinIntervalSeconds);
        kicks.step(1, kickMinIntervalSeconds * 1.5);
        expect(kicks.bumpCount).toBe(2);
    });

    it('follows the hit up to its peak for kickFollowSeconds, then holds it', () => {
        const { kickFollowSeconds } = bassInkSceneConfig.bass;
        const kicks = new LayerKicks();
        kicks.step(0, 0);
        kicks.step(0.3, 0.01);
        expect(kicks.following).toBe(true);
        expect(kicks.bumpTarget).toBe(0.3);
        kicks.step(0.9, 0.01 + kickFollowSeconds / 2);
        expect(kicks.bumpTarget).toBe(0.9);
        // Falling does not lower it, and past the window nothing raises it.
        kicks.step(0.5, 0.01 + kickFollowSeconds * 0.9);
        expect(kicks.bumpTarget).toBe(0.9);
        kicks.step(1, 0.01 + kickFollowSeconds * 1.5);
        expect(kicks.following).toBe(false);
        expect(kicks.bumpTarget).toBe(0.9);
        expect(kicks.bumpCount).toBe(1);
    });

    it('ignores a bad level or time, and caps the strength at 1', () => {
        const kicks = new LayerKicks();
        kicks.step(Number.NaN, 0);
        kicks.step(1, Number.NaN);
        expect(kicks.bumpCount).toBe(0);
        kicks.step(5, 1);
        expect(kicks.bumpCount).toBe(1);
        expect(kicks.bumpTarget).toBe(1);
    });
});
