import { describe, expect, it } from 'vitest';
import { CORE_INERTIA_HZ, createInertia, holdInertia, stepInertia } from './coreInertia';

const DT = 1 / 60;

// Steps the body toward `target` for `seconds` and returns the shown value at every frame.
function follow(target: (t: number) => number, seconds: number, dt = DT) {
    const body = createInertia();
    const shown: number[] = [];
    for (let t = 0; t < seconds; t += dt) shown.push(stepInertia(body, target(t), dt));
    return shown;
}

describe('coreInertia', () => {
    it('starts at rest at 0 and stays there with no pulse', () => {
        expect(follow(() => 0, 1).every((v) => v === 0)).toBe(true);
    });

    it('reaches a step later than the step, carries a little past it and settles on it', () => {
        const shown = follow(() => 0.8, 2);
        // Not at once: a heavy body takes a moment.
        expect(shown[0]).toBeLessThan(0.1);
        const peakFrame = shown.indexOf(Math.max(...shown));
        expect(peakFrame * DT).toBeGreaterThan(0.1);
        expect(peakFrame * DT).toBeLessThan(0.45);
        // A small overshoot, then it settles.
        expect(Math.max(...shown)).toBeGreaterThan(0.8);
        expect(Math.max(...shown)).toBeLessThan(0.8 * 1.2);
        expect(shown.at(-1)).toBeCloseTo(0.8, 3);
    });

    it('peaks about 0.18 s after a short pulse, at about three quarters of its height', () => {
        // A swell-like pulse: up in 0.03 s, down over 0.3 s.
        const pulse = (t: number) => (t < 0.03 ? t / 0.03 : Math.exp(-(t - 0.03) / 0.3));
        const shown = follow(pulse, 1.5);
        const raw = Array.from({ length: shown.length }, (_, i) => pulse(i * DT));
        const lag = (shown.indexOf(Math.max(...shown)) - raw.indexOf(Math.max(...raw))) * DT;
        expect(lag).toBeGreaterThan(0.15);
        expect(lag).toBeLessThan(0.22);
        expect(Math.max(...shown)).toBeGreaterThan(0.7);
        expect(Math.max(...shown)).toBeLessThan(0.82);
        expect(CORE_INERTIA_HZ).toBe(2.2);
    });

    it('moves the same at 30, 60 and 144 fps', () => {
        const at = (fps: number) => follow(() => 1, 0.2, 1 / fps).at(-1)!;
        expect(at(30)).toBeCloseTo(at(60), 2);
        expect(at(144)).toBeCloseTo(at(60), 2);
    });

    it('shows only 0..1, though its state swings past', () => {
        const body = createInertia();
        let shown = 0;
        for (let i = 0; i < 20; i++) shown = Math.max(shown, stepInertia(body, 1, DT));
        expect(shown).toBe(1);
        expect(body.position).toBeGreaterThan(1);
        holdInertia(body, 1);
        for (let i = 0; i < 10; i++) expect(stepInertia(body, -5, DT)).toBeGreaterThanOrEqual(0);
    });

    it('reads a bad target or step as 0 and caps a long frame', () => {
        const body = createInertia();
        expect(stepInertia(body, Number.NaN, DT)).toBe(0);
        expect(stepInertia(body, 1, Number.NaN)).toBe(0);
        expect(stepInertia(body, 1, -1)).toBe(0);
        // A 10 s frame moves only as far as 0.1 s would.
        const capped = createInertia();
        const reference = createInertia();
        stepInertia(capped, 1, 10);
        stepInertia(reference, 1, 0.1);
        expect(capped.position).toBe(reference.position);
        expect(Number.isFinite(capped.velocity)).toBe(true);
    });

    it('holds still where it is put', () => {
        const body = createInertia();
        holdInertia(body, 0.4);
        expect(stepInertia(body, 0.4, DT)).toBeCloseTo(0.4, 9);
        holdInertia(body, Number.NaN);
        expect(body).toEqual({ position: 0, velocity: 0 });
    });
});
