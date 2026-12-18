import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ClubSet } from './dancingCharacterClub';
import { STROBE_MAX_FLASHES_PER_SECOND, STROBE_REST_SECONDS } from './dancingCharacterConfig';
import { createShowFrame } from './dancingCharacterShowFrame';
import { StrobeGovernor } from './dancingCharacterStrobe';

// The most starts in any closed one-second window.
function mostPerSecond(starts: number[]): number {
    let most = 0;
    for (let a = 0; a < starts.length; a++) {
        let b = a;
        while (b < starts.length && starts[b] - starts[a] <= 1) b++;
        most = Math.max(most, b - a);
    }
    return most;
}

describe('StrobeGovernor', () => {
    it.each([30, 60, 144])('flashes in bursts of at most 1 s with at least 2 s between them at %i fps', (fps) => {
        const governor = new StrobeGovernor();
        const bursts: { from: number; to: number; flashes: number }[] = [];
        let lit = false;
        // Ends in a rest, so the last burst is a whole one.
        for (let i = 0; i < 28 * fps; i++) {
            governor.step(true, true, 0, 1 / fps);
            const time = i / fps;
            if (governor.active) {
                if (bursts.length === 0 || bursts.at(-1)!.to < time - 1.5 / fps) {
                    bursts.push({ from: time, to: time, flashes: 0 });
                }
                bursts.at(-1)!.to = time;
                if (governor.level > 0 && !lit) bursts.at(-1)!.flashes++;
            } else {
                expect(governor.level).toBe(0);
            }
            lit = governor.level > 0;
        }
        expect(bursts.length).toBeGreaterThan(5);
        bursts.forEach((burst, i) => {
            expect(burst.to - burst.from).toBeLessThanOrEqual(1);
            expect(burst.flashes).toBeGreaterThanOrEqual(5);
            if (i > 0) expect(burst.from - bursts[i - 1].to).toBeGreaterThanOrEqual(STROBE_REST_SECONDS - 1e-6);
        });
    });

    it('needs a cue, and stops at once when it is no longer allowed', () => {
        const governor = new StrobeGovernor();
        for (let i = 0; i < 60; i++) governor.step(true, false, 0, 1 / 60);
        expect(governor.active).toBe(false);
        governor.step(true, true, 0, 1 / 60);
        expect(governor.level).toBe(1);
        governor.step(false, true, 0, 1 / 60);
        expect(governor.level).toBe(0);
        expect(governor.active).toBe(false);
    });

    it.each([30, 60, 144])('shares one budget with the limiter of the club at %i fps', (fps) => {
        const club = new ClubSet(new THREE.Scene());
        const governor = new StrobeGovernor();
        const show = createShowFrame();
        const starts: number[] = [];
        let strobes = 0;
        let lit = false;
        let seen = 0;
        for (let i = 0; i < 60 * fps; i++) {
            const time = i / fps;
            // Bass on every frame, so the limiter flashes whenever it may, and a cue that drifts against it.
            governor.step(true, (time * 1.37) % 1 < 0.1, club.flashCount, 1 / fps);
            show.strobe = governor.level;
            show.strobeActive = governor.active;
            club.update((time * 2) % 1, 1, 1, 1 / fps, show);
            if (show.strobe > 0 && !lit) {
                starts.push(time);
                strobes++;
            }
            lit = show.strobe > 0;
            if (club.flashCount > seen) {
                // The limiter holds back for the whole burst.
                expect(show.strobeActive).toBe(false);
                starts.push(time);
            }
            seen = club.flashCount;
        }
        expect(strobes).toBeGreaterThan(40);
        expect(seen).toBeGreaterThan(40);
        expect(mostPerSecond(starts)).toBeLessThanOrEqual(STROBE_MAX_FLASHES_PER_SECOND);
        club.dispose();
    });
});
