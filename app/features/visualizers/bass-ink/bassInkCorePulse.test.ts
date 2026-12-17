import { describe, expect, it } from 'vitest';
import { bassInkConfig } from './bassInkConfig';
import { createCorePulse } from './bassInkCorePulse';

const c = bassInkConfig.corePulse;
const LOUD = 0.2;

// Steps for `seconds` at `fps` with fixed inputs; returns the last output.
function run(
    p: ReturnType<typeof createCorePulse>,
    seconds: number,
    fps: number,
    onset: number,
    high: number,
    gate: number,
    swell = 0,
    reduced = false,
) {
    let out = 0;
    for (let i = 0; i < Math.round(seconds * fps); i++) out = p.step(1 / fps, onset, high, gate, swell, reduced);
    return out;
}

describe('createCorePulse', () => {
    it('ignores a hit while the gate is closed', () => {
        const p = createCorePulse();
        run(p, 0.1, 60, 0, 0, 0);
        const out = p.step(1 / 60, 0.9, 0, 0, 0, false);
        expect(out).toBe(0);
        expect(p.gateOpen).toBe(false);
    });

    it('reaches 1 within the attack and decays toward the bass follow', () => {
        const p = createCorePulse();
        run(p, 0.1, 60, 0, 0, LOUD, 0.5);
        let peak = 0;
        peak = Math.max(peak, p.step(1 / 60, 0.9, 0, LOUD, 0.5, false));
        for (let i = 0; i < Math.ceil(c.attackSeconds * 60); i++)
            peak = Math.max(peak, p.step(1 / 60, 0.9 * 0.9 ** (i + 1), 0, LOUD, 0.5, false));
        expect(peak).toBeCloseTo(1, 5);
        const after = run(p, 2, 60, 0, 0, LOUD, 0.5);
        expect(after).toBeCloseTo(c.followWeight * 0.5, 3);
    });

    it('peaks at 1 for each of 8 hits per second without falling under the threshold', () => {
        const p = createCorePulse();
        run(p, 0.1, 60, 0, 0, LOUD);
        const fps = 60;
        let onset = 0;
        for (let hit = 0; hit < 8; hit++) {
            let peak = 0;
            for (let i = 0; i < 7; i++) {
                // Each hit raises the strength to 0.8; it decays by 0.9 per frame in between but stays at or over 0.35.
                onset = i === 0 ? 0.8 : Math.max(0.4, onset * 0.97);
                peak = Math.max(peak, p.step(1 / fps, onset, 0, LOUD, 0, false));
            }
            expect(peak).toBeCloseTo(1, 1);
            expect(peak).toBeGreaterThan(0.95);
        }
    });

    it('closes only after the hold under gateOff and reopens only above gateOn', () => {
        const p = createCorePulse();
        p.step(0.016, 0, 0, LOUD, 0, false);
        expect(p.gateOpen).toBe(true);
        // Between the two thresholds nothing changes.
        run(p, 1, 60, 0, 0, (c.gateOn + c.gateOff) / 2);
        expect(p.gateOpen).toBe(true);
        run(p, c.gateHoldSeconds * 0.6, 60, 0, 0, 0);
        expect(p.gateOpen).toBe(true);
        // A sound in the dead band resets the hold.
        run(p, 0.1, 60, 0, 0, (c.gateOn + c.gateOff) / 2);
        run(p, c.gateHoldSeconds * 0.6, 60, 0, 0, 0);
        expect(p.gateOpen).toBe(true);
        run(p, c.gateHoldSeconds * 0.6, 60, 0, 0, 0);
        expect(p.gateOpen).toBe(false);
        run(p, 0.5, 60, 0, 0, (c.gateOn + c.gateOff) / 2);
        expect(p.gateOpen).toBe(false);
        p.step(0.016, 0, 0, c.gateOn + 0.01, 0, false);
        expect(p.gateOpen).toBe(true);
    });

    it('lifts smoothly and monotonically on a sweep, then falls back', () => {
        const p = createCorePulse();
        run(p, 1, 60, 0, 0.2, LOUD);
        let last = p.value;
        let steps = 0;
        let maxJump = 0;
        for (let i = 0; i < 80; i++) {
            const high = Math.min(1, 0.2 + i * 0.008);
            const out = p.step(1 / 60, 0, high, LOUD, 0, false);
            expect(out).toBeGreaterThanOrEqual(last - 1e-12);
            maxJump = Math.max(maxJump, out - last);
            last = out;
            steps++;
        }
        expect(steps).toBe(80);
        expect(last).toBeGreaterThan(0.95);
        expect(last).toBeLessThanOrEqual(1);
        expect(maxJump).toBeLessThan(0.1);
        // The sweep ends: the level stays high, the baseline catches up and the lift falls.
        expect(run(p, 8, 60, 0, 1, LOUD)).toBeLessThan(0.05);
    });

    it('does not read a song starting after silence or a pause as a sweep', () => {
        const p = createCorePulse();
        // Silence, then music whose high level is already up on its first loud frame.
        run(p, 1, 60, 0, 0, 0);
        let peak = 0;
        for (let i = 0; i < 120; i++) peak = Math.max(peak, p.step(1 / 60, 0, 0.5, LOUD, 0, false));
        expect(peak).toBe(0);
        // A pause that closes the gate, then the music back at a higher level: still no sweep.
        run(p, 1, 60, 0, 0, 0);
        expect(p.gateOpen).toBe(false);
        peak = 0;
        for (let i = 0; i < 120; i++) peak = Math.max(peak, p.step(1 / 60, 0, 0.8, LOUD, 0, false));
        expect(peak).toBe(0);
    });

    it('falls to 0 in silence, bass follow included', () => {
        const p = createCorePulse();
        run(p, 0.2, 60, 0, 0, LOUD, 1);
        expect(p.value).toBeGreaterThan(0.3);
        expect(run(p, 3, 60, 0, 0, 0, 1)).toBeLessThan(1e-4);
    });

    it('never exceeds 1 or produces NaN for any input', () => {
        const p = createCorePulse();
        const odd = [NaN, Infinity, -Infinity, -5, 5, 0, 0.5];
        for (const a of odd)
            for (const b of odd)
                for (const g of odd) {
                    const out = p.step(a === 0.5 ? 0.016 : a, b, a, g, b, a > 0);
                    expect(Number.isNaN(out)).toBe(false);
                    expect(out).toBeGreaterThanOrEqual(0);
                    expect(out).toBeLessThanOrEqual(1);
                }
    });

    it('attacks slower and peaks lower under reduced motion', () => {
        const normal = createCorePulse();
        const reduced = createCorePulse();
        run(normal, 0.1, 60, 0, 0, LOUD);
        run(reduced, 0.1, 60, 0, 0, LOUD);
        const n = normal.step(1 / 60, 0.9, 0, LOUD, 0, false);
        const r = reduced.step(1 / 60, 0.9, 0, LOUD, 0, true);
        expect(r).toBeLessThan(n);
        let peak = r;
        for (let i = 0; i < 20; i++) peak = Math.max(peak, reduced.step(1 / 60, 0, 0, LOUD, 0, true));
        expect(peak).toBeCloseTo(c.reducedAmplitude, 2);
    });

    it('is close at 30 and 60 fps', () => {
        const at = (fps: number) => {
            const p = createCorePulse();
            run(p, 0.5, fps, 0, 0.2, LOUD, 0.3);
            p.step(1 / fps, 0.9, 0.2, LOUD, 0.3, false);
            return run(p, 0.3, fps, 0, 0.2, LOUD, 0.3);
        };
        expect(Math.abs(at(30) - at(60))).toBeLessThan(0.03);
    });

    it('clears all state on reset', () => {
        const p = createCorePulse();
        run(p, 0.1, 60, 0, 0.2, LOUD, 1);
        p.step(1 / 60, 0.9, 0.2, LOUD, 1, false);
        p.reset();
        expect(p.value).toBe(0);
        expect(p.gateOpen).toBe(false);
        expect(p.step(1 / 60, 0, 0, 0, 0, false)).toBe(0);
    });

    it('follows bass-only input at followWeight', () => {
        const p = createCorePulse();
        expect(run(p, 1, 60, 0, 0, LOUD, 0.8)).toBeCloseTo(c.followWeight * 0.8, 6);
    });

    it('drops an attack in flight when the gate closes and handles a zero dt', () => {
        const p = createCorePulse(bassInkConfig.corePulse);
        run(p, 0.1, 60, 0, 0, LOUD);
        p.step(0.01, 0.9, 0, LOUD, 0, false);
        run(p, c.gateHoldSeconds + 0.1, 60, 0.9, 0, 0);
        expect(p.step(0, 0, 0, 0, 0, false)).toBeLessThan(0.5);
    });

    it('supports zero time constants', () => {
        const p = createCorePulse({ ...c, attackSeconds: 0, sweepBaselineSeconds: 0, sweepSmoothSeconds: 0 });
        run(p, 0.1, 60, 0, 0, LOUD);
        expect(p.step(1 / 60, 0.9, 0, LOUD, 0, false)).toBe(1);
    });
});
