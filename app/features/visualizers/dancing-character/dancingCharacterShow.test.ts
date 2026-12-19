import { describe, expect, it } from 'vitest';
import { SECTION_PHASE, type SectionPhase } from '~/features/rhythm/sectionEnergy';
import {
    CLUB_CONE_SWEEP_ANGLE,
    ROOM_MAX_LUMA_STEP,
    SHOW_DROP_SECONDS,
    SHOW_MAX_GAIN_PER_SECOND,
} from './dancingCharacterConfig';
import { SHOW_FORMATION } from './dancingCharacterFormations';
import { ShowChoreography, type ShowInput } from './dancingCharacterShow';
import { createShowFrame, type ShowFrame } from './dancingCharacterShowFrame';

const FRAME = 1 / 60;

// A choreography with the signal and settings in hand. `drop()` is what the intensity signal does on a drop; `run` steps
// it and calls `each` after every frame.
function setup(overrides: Partial<ShowInput> = {}) {
    const show = new ShowChoreography();
    const signal = {
        level: 0.5,
        phase: SECTION_PHASE.warmUp as SectionPhase,
        build: 0,
        dropCount: 0,
        dropAge: Infinity,
    };
    const input: ShowInput = {
        signal,
        intensity: 1,
        strobe: false,
        reducedMotion: false,
        downbeatCount: 0,
        barLocked: false,
        flashCount: 0,
        ...overrides,
    };
    let dropped = false;
    const drop = () => {
        signal.dropCount++;
        signal.dropAge = 0;
        signal.phase = SECTION_PHASE.peak;
        dropped = true;
    };
    const run = (seconds: number, each?: (frame: Readonly<ShowFrame>) => void) => {
        for (let i = 0; i < Math.round(seconds / FRAME); i++) {
            if (!dropped) signal.dropAge += FRAME;
            dropped = false;
            show.step(input, FRAME);
            each?.(show.frame);
        }
        return show.frame;
    };
    const peak = () => {
        signal.phase = SECTION_PHASE.peak;
        signal.level = 1;
    };
    return { show, signal, input, drop, run, peak };
}

describe('calm, build and peak', () => {
    it('sweeps at least three times as fast at a peak as in calm music', () => {
        const { run, peak } = setup();
        const calm = run(5).sweepRate;
        expect(calm).toBe(1);
        peak();
        const high = run(5);
        expect(high.sweepRate).toBeGreaterThanOrEqual(3 * calm);
        expect(high.sweepAngle).toBeGreaterThan(CLUB_CONE_SWEEP_ANGLE * 1.5);
        expect(high.rigGain).toBeCloseTo(1, 2);
        expect(high.laserGain).toBeCloseTo(1, 2);
    });

    it('converges, speeds up and dims step by step through a build-up', () => {
        const { run, signal } = setup();
        run(3);
        signal.phase = SECTION_PHASE.buildUp;
        let last = { ...run(0) };
        for (const build of [0.25, 0.5, 0.75, 1]) {
            signal.build = build;
            const now = { ...run(3) };
            expect(now.converge).toBeGreaterThan(last.converge);
            expect(now.sweepRate).toBeGreaterThan(last.sweepRate);
            expect(now.dim).toBeLessThan(last.dim);
            last = now;
        }
        expect(last.converge).toBeGreaterThan(0.95);
        expect(last.dim).toBeLessThan(0.7);
        expect(last.strobe).toBe(0);
    });

    it('cools down to the calm look again', () => {
        const { run, signal, peak } = setup();
        const calm = { ...run(5) };
        peak();
        run(10);
        signal.phase = SECTION_PHASE.warmUp;
        signal.level = 0.5;
        const after = run(15);
        expect(after.sweepRate).toBeCloseTo(calm.sweepRate, 2);
        expect(after.rigGain).toBe(0);
        expect(after.laserGain).toBe(0);
        expect(after.dim).toBeCloseTo(calm.dim, 3);
        expect(after.formationTo).toBe(SHOW_FORMATION.sweep);
        expect(after.formationFrom).toBe(SHOW_FORMATION.sweep);
    });

    it('looks like no show at all in silence', () => {
        const { run, signal } = setup();
        signal.level = 0;
        expect(run(3)).toEqual(createShowFrame());
    });
});

describe('formations', () => {
    it('change every four bars on the downbeat, and every eight seconds while the bar is unknown', () => {
        const { run, input, peak } = setup({ barLocked: true });
        peak();
        const changes: number[] = [];
        let time = 0;
        let last: number = SHOW_FORMATION.sweep;
        const watch = (frame: Readonly<ShowFrame>) => {
            time += FRAME;
            if (frame.formationTo !== last) changes.push(time);
            last = frame.formationTo;
        };
        for (let bar = 0; bar < 13; bar++) {
            input.downbeatCount++;
            run(2, watch);
        }
        expect(changes.length).toBeGreaterThanOrEqual(3);
        expect(changes[2] - changes[1]).toBeCloseTo(8, 1);
        input.barLocked = false;
        changes.length = 0;
        run(20, watch);
        expect(changes.length).toBe(2);
    });

    it('glide and never skip: the blend runs from 0 to 1 before the next change', () => {
        const { run, peak, drop } = setup();
        peak();
        let blend = 1;
        let to: number = SHOW_FORMATION.sweep;
        const watch = (frame: Readonly<ShowFrame>) => {
            if (frame.formationTo !== to) {
                // The change that ends and the one that starts may share a frame.
                expect(blend).toBeGreaterThan(0.99);
                expect(frame.formationFrom).toBe(to);
            } else if (frame.formationBlend < 1) {
                expect(frame.formationBlend - blend).toBeLessThan(0.15);
            }
            blend = frame.formationBlend;
            to = frame.formationTo;
        };
        run(9, watch);
        drop();
        run(3, watch);
        run(8.2, watch);
        // Lands in the middle of a change.
        drop();
        run(3, watch);
    });

    it('change sooner above Intensity 1', () => {
        const count = (intensity: number) => {
            const { run, peak } = setup({ intensity });
            peak();
            let changes = 0;
            let last = 0;
            run(60, (frame) => {
                if (frame.formationTo !== last) changes++;
                last = frame.formationTo;
            });
            return changes;
        };
        expect(count(1.5)).toBeGreaterThan(count(1));
    });
});

describe('the drop', () => {
    it('plays once for at most six seconds and asks for one flash', () => {
        const { run, drop } = setup();
        run(2);
        drop();
        const ages: number[] = [];
        let bursts = 0;
        run(10, (frame) => {
            ages.push(frame.dropAge);
            bursts += frame.burst;
        });
        expect(ages[0]).toBe(0);
        expect(bursts).toBe(1);
        const playing = ages.filter((age) => age !== Infinity);
        expect(playing.length * FRAME).toBeCloseTo(SHOW_DROP_SECONDS, 1);
        for (let i = 1; i < playing.length; i++) expect(playing[i]).toBeGreaterThan(playing[i - 1]);
    });

    it('opens the beams at once and holds the peak look six seconds whatever the section says', () => {
        const { run, drop, signal } = setup();
        run(2);
        drop();
        signal.phase = SECTION_PHASE.warmUp;
        signal.level = 0.4;
        run(0.5);
        let slowest = Infinity;
        run(5.4, (frame) => (slowest = Math.min(slowest, frame.sweepRate)));
        expect(slowest).toBeGreaterThanOrEqual(3);
    });

    it('lets go when the music stops', () => {
        const { run, drop, signal } = setup();
        run(2);
        drop();
        run(1);
        signal.dropAge = Infinity;
        signal.phase = SECTION_PHASE.warmUp;
        signal.level = 0;
        expect(run(5).rigGain).toBe(0);
    });

    it('is spent, not saved, when it lands while the show may not move', () => {
        for (const blocked of [{ intensity: 0 }, { reducedMotion: true }]) {
            const { run, drop, input } = setup(blocked);
            drop();
            expect(run(0.5).dropAge).toBe(Infinity);
            input.intensity = 1;
            input.reducedMotion = false;
            expect(run(0.5).dropAge).toBe(Infinity);
        }
    });

    it('stops on reset', () => {
        const { run, drop, show } = setup();
        drop();
        run(0.5);
        show.reset();
        expect(show.frame.dropAge).toBe(Infinity);
        expect(show.frame.pushFraction).toBe(0);
        expect(run(0.5).dropAge).toBe(Infinity);
    });
});

describe('brightness', () => {
    it('never moves faster than its limits, through drops, setting changes and frame hitches', () => {
        const { show, input, signal, drop } = setup();
        let last = { ...show.frame };
        for (let i = 0; i < 3000; i++) {
            if (i % 500 === 200) drop();
            if (i % 500 === 400) signal.phase = SECTION_PHASE.warmUp;
            if (i % 700 === 0) input.intensity = i % 1400 === 0 ? 0 : 1.5;
            signal.build = (i % 400) / 400;
            const dt = i % 50 === 0 ? 0.1 : FRAME;
            signal.dropAge += dt;
            show.step(input, dt);
            const limit = Math.min(SHOW_MAX_GAIN_PER_SECOND * dt, ROOM_MAX_LUMA_STEP) + 1e-9;
            const now = { ...show.frame };
            expect(Math.abs(now.dim - last.dim)).toBeLessThanOrEqual(limit);
            expect(now.rigGain - last.rigGain).toBeLessThanOrEqual(limit);
            expect(now.laserGain - last.laserGain).toBeLessThanOrEqual(limit);
            last = now;
        }
    });

    it('is no higher above Intensity 1 than at it', () => {
        const look = (intensity: number) => {
            const { run, peak } = setup({ intensity });
            peak();
            return { ...run(5) };
        };
        const [one, most] = [look(1), look(1.5)];
        expect(most.rigGain).toBe(one.rigGain);
        expect(most.dim).toBe(one.dim);
        expect(most.orbitGain).toBe(one.orbitGain);
        expect(most.sweepRate).toBeGreaterThan(one.sweepRate);
        expect(look(9)).toEqual(most);
        expect(look(0.5).sweepRate).toBeLessThan(one.sweepRate);
    });
});

describe('reduced motion', () => {
    it('stops everything that moves on the next frame, in the middle of a drop with the strobe on', () => {
        const { run, peak, drop, input } = setup({ strobe: true });
        peak();
        run(5);
        drop();
        run(0.3);
        input.reducedMotion = true;
        const frame = run(FRAME);
        expect(frame).toEqual({ ...createShowFrame(), dim: frame.dim });
        expect(frame.dim).toBeGreaterThan(0.6);
        // And it stays that way.
        drop();
        run(5, (later) => expect(later).toEqual({ ...createShowFrame(), dim: later.dim }));
    });
});

describe('the camera', () => {
    it('orbits faster, looks from lower and moves in at a peak, with a push at a drop', () => {
        const { run, peak, drop } = setup();
        peak();
        const high = { ...run(12) };
        expect(high.orbitGain).toBeGreaterThan(2);
        expect(high.elevationOffset).toBeLessThan(-0.05);
        expect(high.pushFraction).toBeGreaterThan(0.03);
        drop();
        let push = 0;
        run(2, (frame) => (push = Math.max(push, frame.pushFraction)));
        expect(push).toBeGreaterThan(high.pushFraction * 2);
    });

    it('moves without a jerk', () => {
        const { run, drop } = setup();
        let last = { ...run(1) };
        drop();
        run(8, (frame) => {
            expect(Math.abs(frame.elevationOffset - last.elevationOffset)).toBeLessThan(0.002);
            expect(Math.abs(frame.pushFraction - last.pushFraction)).toBeLessThan(0.01);
            last = { ...frame };
        });
    });

    it('is back at its start after a reset and eases in from there', () => {
        const { run, peak, show } = setup();
        peak();
        run(12);
        show.resetCamera();
        expect(show.frame).toMatchObject({ orbitGain: 1, elevationOffset: 0, pushFraction: 0 });
        expect(run(FRAME).pushFraction).toBeLessThan(0.002);
        expect(run(8).orbitGain).toBeGreaterThan(2);
    });
});

describe('the strobe', () => {
    const lit = (overrides: Partial<ShowInput>, phase: SectionPhase, drops = true) => {
        const { run, drop, signal } = setup(overrides);
        signal.level = 1;
        signal.phase = phase;
        let frames = 0;
        const count = (frame: Readonly<ShowFrame>) => {
            if (frame.strobe > 0) frames++;
        };
        run(10, count);
        if (drops) {
            drop();
            run(10, count);
        }
        return frames;
    };

    it('is off unless it was asked for', () => {
        expect(lit({}, SECTION_PHASE.peak)).toBe(0);
        expect(lit({ strobe: true }, SECTION_PHASE.peak)).toBeGreaterThan(10);
        expect(lit({ strobe: true, intensity: 0 }, SECTION_PHASE.peak)).toBe(0);
        expect(lit({ strobe: true, reducedMotion: true }, SECTION_PHASE.peak)).toBe(0);
    });

    it('never shows in calm music, a build-up or a cool-down', () => {
        for (const phase of Object.values(SECTION_PHASE)) {
            if (phase !== SECTION_PHASE.peak) expect(lit({ strobe: true }, phase, false)).toBe(0);
        }
    });
});
