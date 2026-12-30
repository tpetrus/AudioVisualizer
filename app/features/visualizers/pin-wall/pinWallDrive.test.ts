import { describe, expect, it } from 'vitest';
import { calmTick, fixtureTrack, loudTick, meanBetween, offset, play, SILENT_TICK, TICK } from '~/test/pinWallSet';
import { SECTION_PHASE } from '~/features/rhythm/sectionEnergy';
import { REDUCED_MOTION_DAMPING } from './pinWallConfig';
import {
    createDropState,
    createPinWallDriveFrame,
    createPinWallDriveInput,
    createPinWallDriveState,
    momentPush,
    momentSwell,
    pinWallDriveConfig,
    pinWallMomentConfig,
    resetPinWallDrive,
    stepDrop,
    stepPinWallDrive,
} from './pinWallDrive';

// A beat at 128 BPM, the tempo of every synthetic set here unless it says otherwise.
const BEAT = 60 / 128;

describe('intensity', () => {
    it('settles under 0.35 in the calm section and over 0.75 in the peaks of the reference tracks (AC1)', () => {
        const one = play(fixtureTrack('fredagain1').seconds, fixtureTrack('fredagain1').at);
        expect(meanBetween(one.intensity, 20, 41)).toBeGreaterThan(0.75);
        expect(meanBetween(one.intensity, 46, 52)).toBeLessThan(0.35);
        expect(meanBetween(one.intensity, 61, 82)).toBeGreaterThan(0.75);
        const two = play(fixtureTrack('fredagain2').seconds, fixtureTrack('fredagain2').at);
        expect(meanBetween(two.intensity, 45, 52)).toBeGreaterThan(0.75);
        expect(meanBetween(two.intensity, 57, 64)).toBeLessThan(0.35);
        expect(meanBetween(two.intensity, 88, 99)).toBeGreaterThan(0.75);
    });

    it('settles within 0.15 of itself for the same set 6 dB louder or quieter (AC1)', () => {
        const sixDb = 6 / 70;
        const set = (by: number) => (t: number) => offset(t < 30 ? calmTick(t) : loudTick(t), by);
        const runs = [0, -sixDb, sixDb].map((by) => play(60, set(by)).intensity);
        for (const [from, to] of [
            [20, 30],
            [45, 60],
        ]) {
            const base = meanBetween(runs[0], from, to);
            for (const run of runs.slice(1)) {
                expect(Math.abs(meanBetween(run, from, to) - base)).toBeLessThanOrEqual(0.15);
            }
        }
    });

    it('stays high through 20 s of a steady loud section instead of sinking to calm (AC2)', () => {
        const { intensity } = play(40, (t) => (t < 10 ? calmTick(t) : loudTick(t)));
        expect(Math.min(...intensity.slice(Math.round(15 / TICK), Math.round(35 / TICK)))).toBeGreaterThan(0.75);
    });

    it('never moves faster than its slew', () => {
        const { intensity } = play(60, (t) => (Math.floor(t / 7) % 2 ? loudTick(t) : SILENT_TICK));
        for (let k = 1; k < intensity.length; k++) {
            const step = intensity[k] - intensity[k - 1];
            expect(step).toBeLessThanOrEqual(TICK / pinWallDriveConfig.riseSeconds + 1e-9);
            expect(step).toBeGreaterThanOrEqual(-TICK / pinWallDriveConfig.fallSeconds - 1e-9);
        }
    });

    it('climbs through a bass-cut build-up without reaching the peak', () => {
        const track = fixtureTrack('fredagain2');
        const { intensity } = play(43, track.at);
        const early = meanBetween(intensity, 17, 19);
        const late = meanBetween(intensity, 36, 41);
        expect(late).toBeGreaterThan(early + 0.2);
        expect(late).toBeLessThan(0.7);
    });

    it('holds a steady medium level with the Intensity control at 0, and half follows at 0.5', () => {
        const set = (t: number) => (t < 25 ? calmTick(t) : loudTick(t));
        const steady = play(45, set, { follow: 0 }).intensity;
        expect(new Set(steady)).toEqual(new Set([pinWallDriveConfig.steadyIntensity]));
        const full = play(45, set).intensity;
        const half = play(45, set, { follow: 0.5 }).intensity;
        const last = full.length - 1;
        expect(half[last]).toBeCloseTo((full[last] + pinWallDriveConfig.steadyIntensity) / 2, 6);
    });

    it('settles to calm in silence and when the source goes away (AC9)', () => {
        for (const gone of [SILENT_TICK, undefined]) {
            const { intensity, shapeWeight, phase } = play(40, (t) => (t < 30 ? loudTick(t) : gone));
            expect(intensity.at(-1)).toBe(0);
            expect(shapeWeight.at(-1)).toBe(0);
            if (!gone) expect(phase.at(-1)).toBeUndefined();
        }
    });

    it('finds the range of a quieter song after a song change, without a moment of its own (AC9)', () => {
        const quiet = 20 / 70;
        const { intensity, moments } = play(100, (t) =>
            t < 40 ? loudTick(t) : { ...offset(loudTick(t), -quiet), songChangeCount: 1 },
        );
        expect(meanBetween(intensity, 85, 100)).toBeGreaterThan(0.75);
        // Nothing launches around the change; only the peak's own repeats may come later.
        expect(moments.filter(([t]) => t > 40 && t < 46)).toEqual([]);
        expect(moments.every(([t, strength]) => t < 40 || strength === pinWallMomentConfig.repeatStrength)).toBe(true);
    });

    it('stays finite for broken input', () => {
        const bad = { bass: NaN, mid: Infinity, high: -Infinity, presence: NaN, onsets: [NaN], songChangeCount: NaN };
        const { frame } = play(2, () => bad);
        for (const value of Object.values(frame)) expect(Number.isFinite(value ?? 0)).toBe(true);
        const state = createPinWallDriveState();
        const out = createPinWallDriveFrame();
        stepPinWallDrive(state, { ...createPinWallDriveInput(false), levels: loudTick(0) }, NaN, out);
        expect(out.pace).toBe(0);
    });
});

describe('pace (AC5)', () => {
    it('is slowest off the peak and fastest at it, in the order of the set', () => {
        const track = fixtureTrack('fredagain2');
        const { pace } = play(track.seconds, track.at);
        const rate = (from: number, to: number) =>
            (pace[Math.round(to / TICK)] - pace[Math.round(from / TICK)]) / (to - from);
        const coolDown = rate(57, 62);
        const buildUp = rate(70, 80);
        const peak = rate(88, 98);
        expect(buildUp).toBeGreaterThan(coolDown);
        expect(peak).toBeGreaterThan(buildUp * 1.8);
    });

    it('only ever runs forward, and holds still without sound', () => {
        const { pace } = play(30, (t) => (t < 15 ? loudTick(t) : SILENT_TICK));
        for (let k = 1; k < pace.length; k++) expect(pace[k]).toBeGreaterThanOrEqual(pace[k - 1]);
        expect(pace.at(-1)).toBe(pace[Math.round(22 / TICK)]);
        expect(play(10, () => SILENT_TICK).frame.pace).toBe(0);
        expect(play(10, () => undefined).frame.pace).toBe(0);
    });
});

describe('moments', () => {
    it('lands a full moment within a beat of every labeled drop on the reference tracks (AC5)', () => {
        for (const name of ['fredagain1', 'fredagain2'] as const) {
            const track = fixtureTrack(name);
            const { moments } = play(track.seconds, track.at);
            expect(track.drops.length).toBeGreaterThan(0);
            for (const drop of track.drops) {
                // The label is where a listener tapped the drop; on one track the bass itself is back 0.7 s before it.
                const near = moments.filter(([t]) => t > drop - 2 * BEAT && t < drop + BEAT);
                expect(near, `${name} at ${drop}`).toHaveLength(1);
                expect(near[0][1]).toBe(1);
            }
            // And none in the breakdowns: every full moment is a drop, apart from the first track's early bass gap.
            const full = moments.filter(([, strength]) => strength === 1).length;
            expect(full).toBe(track.drops.length + (name === 'fredagain1' ? 1 : 0));
        }
    });

    it('launches within a beat of the bass coming back with a kick after a clear cut (AC5)', () => {
        const cut = (t: number) => ({ ...loudTick(t), bass: 0.2, presence: 0.02, onsets: [0, 0, 0] });
        // Bars start on multiples of four beats; the cut lasts four of them.
        const from = 48 * BEAT;
        const back = 64 * BEAT;
        const { moments } = play(back + 3, (t) => (t >= from && t < back ? cut(t) : loudTick(t)));
        const last = moments.at(-1)!;
        expect(last[1]).toBe(1);
        expect(last[0]).toBeGreaterThanOrEqual(back);
        expect(last[0] - back).toBeLessThanOrEqual(BEAT);
    });

    it('launches on the entry into the peak when there was no cut to hear, from a build-up only (AC5)', () => {
        // A bass-less riser: the highs and the onsets climb, then everything is loud. No bass cut is ever heard.
        const build = (t: number) => {
            const up = Math.min(1, (t - 12) / 10);
            return {
                bass: 0.3 + 0.1 * up,
                mid: 0.32 + 0.2 * up,
                high: 0.15 + 0.3 * up,
                presence: 0.2,
                onsets: [0, (t * 4) % 1 < 0.2 ? 1 : 0, (t * (2 + 6 * up)) % 1 < 0.2 ? 1 : 0],
            };
        };
        const full = (t: number) => ({ ...loudTick(t), onsets: [0, ...Array.from(loudTick(t).onsets).slice(1)] });
        const { moments, phase } = play(40, (t) => (t < 12 ? calmTick(t) : t < 24 ? build(t) : full(t)));
        const entry = phase.indexOf(SECTION_PHASE.peak);
        expect(phase[entry - 1]).toBe(SECTION_PHASE.buildUp);
        expect(moments[0]).toEqual([entry * TICK, 1]);
    });

    it('recurs at a smaller strength through a peak, sooner when the pace is faster (AC5)', () => {
        const gaps = [90, 170].map((bpm) => {
            const { moments } = play(130, (t) => (t < 10 ? calmTick(t) : loudTick(t, bpm)), { bpm });
            const repeats = moments.filter(([, strength]) => strength === pinWallMomentConfig.repeatStrength);
            expect(repeats.length).toBeGreaterThanOrEqual(3);
            return (repeats.at(-1)![0] - repeats[0][0]) / (repeats.length - 1);
        });
        expect(gaps[1]).toBeLessThan(gaps[0]);
        expect(gaps[1]).toBeGreaterThan(15);
        expect(gaps[0]).toBeLessThan(40);
    });

    it('launches nothing when the page opens in the middle of a loud song (AC9)', () => {
        const { moments } = play(pinWallMomentConfig.graceSeconds + 6, loudTick);
        expect(moments).toEqual([]);
    });

    it('launches nothing when the music resumes after a pause of over 3 s or on a new source (AC9)', () => {
        const pause = play(52, (t) => (t < 40 ? loudTick(t) : t < 44 ? SILENT_TICK : loudTick(t)));
        expect(pause.moments.filter(([t]) => t > 40)).toEqual([]);

        const state = createPinWallDriveState();
        const input = createPinWallDriveInput(false);
        const frame = createPinWallDriveFrame();
        for (let k = 0; k < 40 / TICK; k++) {
            const tick = loudTick(k * TICK);
            stepPinWallDrive(state, { ...input, levels: tick, bandOnsets: tick.onsets }, TICK, frame);
        }
        resetPinWallDrive(state);
        for (let k = 0; k < 7 / TICK; k++) {
            const tick = loudTick(k * TICK);
            stepPinWallDrive(state, { ...input, levels: tick, bandOnsets: tick.onsets }, TICK, frame);
        }
        expect(frame.momentAge).toBeGreaterThan(7 - TICK);
    });

    it('keeps its spacing on a track that flaps between loud and cut (AC9)', () => {
        const { moments } = play(150, (t) => (t % 5 < 2.4 ? loudTick(t) : { ...calmTick(t), bass: 0.15 }));
        expect(moments.length).toBeGreaterThan(1);
        for (let i = 1; i < moments.length; i++) {
            expect(moments[i][0] - moments[i - 1][0]).toBeGreaterThanOrEqual(pinWallMomentConfig.spacingSeconds - TICK);
        }
        // Longer apart than one lasts, so two never overlap.
        expect(pinWallMomentConfig.spacingSeconds).toBeGreaterThan(pinWallMomentConfig.lastsSeconds);
    });

    it('damps the moment, the push and the shapes under reduced motion (AC8)', () => {
        const track = fixtureTrack('fredagain1');
        const normal = play(60, track.at);
        const calm = play(60, track.at, { reducedMotion: true });
        expect(calm.moments.map(([t]) => t)).toEqual(normal.moments.map(([t]) => t));
        expect(Math.max(...calm.push)).toBeCloseTo(Math.max(...normal.push) * REDUCED_MOTION_DAMPING, 2);
        expect(Math.max(...calm.shapeWeight)).toBeLessThanOrEqual(REDUCED_MOTION_DAMPING);
        // The wall still follows the intensity.
        expect(calm.intensity).toEqual(normal.intensity);
    });
});

describe('moment envelopes', () => {
    it('rise and fall smoothly between 0 and 1 and end with the moment', () => {
        for (const envelope of [momentPush, momentSwell]) {
            expect(envelope(-1)).toBe(0);
            expect(envelope(NaN)).toBe(0);
            expect(envelope(0)).toBe(0);
            expect(envelope(pinWallMomentConfig.lastsSeconds)).toBeCloseTo(0, 6);
            let peak = 0;
            for (let age = TICK; age < 8; age += TICK) {
                expect(Math.abs(envelope(age) - envelope(age - TICK))).toBeLessThan(0.12);
                peak = Math.max(peak, envelope(age));
            }
            expect(peak).toBeGreaterThan(0.95);
            expect(peak).toBeLessThanOrEqual(1);
        }
    });
});

describe('shapes (AC6)', () => {
    it('show through a peak, faintly late in a build-up, and never in warm-up or cool-down', () => {
        const track = fixtureTrack('fredagain2');
        const { shapeWeight, phase } = play(track.seconds, track.at);
        expect(meanBetween(shapeWeight, 46, 52)).toBeGreaterThan(0.5);
        const late = meanBetween(shapeWeight, 36, 41);
        expect(late).toBeGreaterThan(0.1);
        expect(late).toBeLessThan(0.5);
        // Once the weight has had its ramp to settle.
        let quiet = 0;
        phase.forEach((p, k) => {
            quiet = p === SECTION_PHASE.warmUp || p === SECTION_PHASE.coolDown ? quiet + TICK : 0;
            if (quiet > pinWallDriveConfig.shapeRampSeconds) expect(shapeWeight[k]).toBe(0);
        });
    });

    it('ramp over at least a second and turn one into the next without a jump', () => {
        let last: { index: number; blend: number } | undefined;
        const seen = new Set<number>();
        play(90, (t) => (t < 10 ? calmTick(t) : loudTick(t)), {
            onTick: (_k, frame) => {
                const { shapeIndex: index, shapeBlend: blend } = frame;
                seen.add(index);
                if (last && index === last.index) expect(blend).toBeGreaterThanOrEqual(last.blend);
                else if (last) {
                    // The next shape takes over only once the blend had reached it.
                    expect(last.blend).toBeGreaterThan(0.99);
                    expect(blend).toBe(0);
                    expect(index).toBe((last.index + 1) % 4);
                }
                last = { index, blend };
            },
        });
        expect(seen.size).toBe(4);
        const { shapeWeight } = play(40, (t) => (Math.floor(t / 6) % 2 ? loudTick(t) : calmTick(t)));
        for (let k = 1; k < shapeWeight.length; k++) {
            expect(Math.abs(shapeWeight[k] - shapeWeight[k - 1])).toBeLessThanOrEqual(TICK + 1e-9);
        }
    });
});

describe('stepDrop', () => {
    const feed = (state: ReturnType<typeof createDropState>, bass: number, kick: number, seconds: number) => {
        for (let k = 0; k < seconds / TICK; k++) if (stepDrop(state, bass, kick, TICK)) return k * TICK;
        return -1;
    };

    it('waits for sound before it learns a level', () => {
        const state = createDropState();
        expect(stepDrop(state, 0, 1, TICK)).toBe(false);
        expect(state.heard).toBe(0);
    });

    it('needs the bass back near its level before the cut, and a kick', () => {
        const cutThen = (bass: number, kick: number) => {
            const state = createDropState();
            feed(state, 0.9, 0, 20);
            expect(feed(state, 0.2, 0, 15)).toBe(-1);
            expect(state.cutAge).toBeGreaterThan(0);
            return feed(state, bass, kick, 3);
        };
        expect(cutThen(0.9, 1)).toBeGreaterThan(0);
        expect(cutThen(0.9, 0)).toBe(-1);
        // Far over the sunken average, but nowhere near the bass from before the cut.
        expect(cutThen(0.55, 1)).toBe(-1);
    });

    it('takes a soft cut that holds for 3 s, and ignores a short one', () => {
        const state = createDropState();
        feed(state, 0.9, 0, 20);
        feed(state, 0.7, 0, 1.5);
        expect(state.cutAge).toBe(-1);
        feed(state, 0.9, 0, 5);
        feed(state, 0.6, 0, 3.6);
        expect(state.cutAge).toBeGreaterThanOrEqual(0);
    });

    it('gives a cut up after 40 s', () => {
        const state = createDropState();
        feed(state, 0.9, 0, 20);
        feed(state, 0.2, 0, 3);
        expect(state.cutAge).toBeGreaterThan(0);
        feed(state, 0.2, 0, 45);
        expect(state.cutAge).toBe(-1);
    });
});
