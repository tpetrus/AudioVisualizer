import { describe, expect, it } from 'vitest';
import { describeLabReactions, LabScript } from '~/test/labReactions';
import { labTestSignals } from '~/test/labThree';
import { defaultValues } from '~/components/ControlPanel/controls';
import { SIGNAL_NEVER, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { DETAIL, type MutableReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import { alleyChoirControls } from './alleyChoirControls';
import {
    ALLEY_CHOIR_SIZE,
    alleyChoirBeatPulse,
    createAlleyChoirValues,
    mapAlleyChoirSignals,
    type AlleyChoirValues,
} from './alleyChoirSignals';

const PARAMS = defaultValues(alleyChoirControls);
const DT = 1 / 60;
const KITTEN = 4;

type Reactions = Partial<MutableReactionSignals>;
// What one moment plays: the hub fields the choir may read, the reactions, and the flash.
type Moment = Partial<HubSignals> & { reactions?: Reactions };

// Writes a moment's reactions into a fresh scripted host.
function scripted({ reactions = {} }: Moment, { params = PARAMS as Record<string, number>, age = SIGNAL_NEVER }) {
    const script = new LabScript(true, alleyChoirControls);
    // The script starts in a warm-up; these specs look at the choir at full size unless a moment says otherwise.
    Object.assign(script.reactions, { phaseScale: 1 }, reactions);
    script.reactions.shape.transitionAge = age;
    script.frame.params = params;
    return script.frame;
}

// Runs `seconds` of frames; `at` gives the signals of each moment.
function run(
    seconds: number,
    at: (time: number) => Moment,
    { dt = DT, out = createAlleyChoirValues(), params = PARAMS as Record<string, number>, age = SIGNAL_NEVER } = {},
): AlleyChoirValues {
    const frames = Math.round(seconds / dt);
    for (let i = 1; i <= frames; i++) {
        const time = i * dt;
        const moment = at(time);
        const signals = labTestSignals({ time, beatPosition: 2 * time, ...moment });
        mapAlleyChoirSignals(signals, dt, scripted(moment, { params, age }), out);
    }
    return out;
}

function one(moment: Moment, out = createAlleyChoirValues(), params: Record<string, number> = PARAMS) {
    return mapAlleyChoirSignals(labTestSignals(moment), DT, scripted(moment, { params }), out);
}

// A kick `age` seconds after it started, the frame it starts on being age 0.
function kick(age: number, count = 1, strength = 1): Moment {
    return { reactions: { kickFired: age === 0, kickCount: count, kickStrength: strength, kickAge: age } };
}

const detail = (level: number) => {
    const values = new Float32Array(4);
    values[DETAIL.hats] = level;
    return values;
};

// What each voice listens to.
const VOICES: readonly Moment[] = [
    { reactions: { swell: 0.8 } },
    { reactions: { glow: 0.8 } },
    { snareStrength: 0.8 },
    { lead: 0.8 },
    { reactions: { detail: detail(0.8) } },
];

// What each cat shows, named by its place: open0 is the fat tom's mouth, open4 the kitten's.
const SHOWN = ['open', 'chest', 'tilt', 'swing', 'lean', 'hop', 'stretch', 'flick', 'howl', 'lids', 'look'] as const;
const everyCat = (part: (typeof SHOWN)[number]) => [0, 1, 2, 3, 4].map((i) => `${part}${i}`);

describeLabReactions('Alley Choir', {
    controls: alleyChoirControls,
    create() {
        const values = createAlleyChoirValues();
        return {
            step: (signals, dt, frame) => void mapAlleyChoirSignals(signals, dt, frame, values),
            read: () => {
                const shown: Record<string, number> = { halo: values.halo, glint: values.glint };
                for (const [i, cat] of values.cats.entries()) {
                    for (const part of SHOWN) shown[`${part}${i}`] = cat[part];
                }
                return shown;
            },
        };
    },
    moves: {
        swell: { output: 'open0', range: 1.2, direction: 1 },
        kick: { output: 'hop0', range: 0.22, direction: 1 },
        high: { output: `open${KITTEN}`, range: 1.2, direction: 1 },
        phase: { output: 'swing0', range: 2, direction: 1 },
        cue: { output: 'howl0', range: 1, direction: 1 },
    },
    sceneLight: ['halo'],
    glints: ['glint'],
    wobbles: everyCat('flick'),
});

function expectFinite(values: AlleyChoirValues) {
    expect(Number.isFinite(values.halo)).toBe(true);
    for (const cat of values.cats) {
        for (const value of Object.values(cat)) {
            if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
        }
    }
}

describe('alleyChoirBeatPulse', () => {
    it('is 0 on the beat, peaks just after it and never jumps', () => {
        expect(alleyChoirBeatPulse(3)).toBe(0);
        expect(alleyChoirBeatPulse(3.14)).toBeCloseTo(1);
        expect(alleyChoirBeatPulse(3.9999)).toBeLessThan(0.001);
        expect(alleyChoirBeatPulse(Number.NaN)).toBe(0);
    });
});

describe('mapAlleyChoirSignals', () => {
    it.each(VOICES.map((voice, index) => [index, voice] as const))(
        'opens the mouth and swells the chest of cat %d on its own voice, and only that one',
        (index, voice) => {
            const quiet = run(0.5, () => ({}));
            const loud = run(0.5, () => voice);
            for (let i = 0; i < ALLEY_CHOIR_SIZE; i++) {
                if (i === index) {
                    expect(loud.cats[i].open).toBeGreaterThan(quiet.cats[i].open + 0.2);
                    expect(loud.cats[i].chest).toBeGreaterThan(quiet.cats[i].chest + 0.2);
                    expect(loud.cats[i].tilt).toBeGreaterThan(0.2);
                    expect(loud.cats[i].happy).toBe(true);
                } else {
                    expect(loud.cats[i].open).toBeCloseTo(quiet.cats[i].open);
                    expect(loud.cats[i].happy).toBe(false);
                }
                expect(loud.cats[i].open).toBeLessThanOrEqual(1.3);
            }
        },
    );

    it('gives the tom the smoother swell in the full-spectrum mode', () => {
        const script = new LabScript(false, alleyChoirControls);
        script.reactions.shellSwell = 1;
        const out = mapAlleyChoirSignals(
            labTestSignals({ beatPosition: 0.14 }),
            DT,
            script.frame,
            createAlleyChoirValues(),
        );
        expect(out.cats[0].open).toBeGreaterThan(0.5);
    });

    it('hums with a small beat-timed mouth in silence', () => {
        const out = createAlleyChoirValues();
        const openings = [0, 0.25, 0.5, 0.75].map((beatPosition) => one({ beatPosition }, out).cats[0].open);
        expect(Math.max(...openings) - Math.min(...openings)).toBeGreaterThan(0.1);
        for (const open of openings) {
            expect(open).toBeGreaterThan(0.05);
            expect(open).toBeLessThan(0.3);
        }
    });

    it('lets the two bass cats sing again on every beat of a steady level', () => {
        const steady = { reactions: { swell: 0.7, glow: 0.7 }, lead: 0.7 };
        const out = run(1, () => ({ ...steady, beatPosition: 0 }));
        const onBeat = [out.cats[0].open, out.cats[1].open];
        one({ ...steady, beatPosition: 8.14 }, out);
        expect(out.cats[0].open).toBeGreaterThan(onBeat[0] + 0.2);
        expect(out.cats[1].open).toBeGreaterThan(onBeat[1] + 0.2);
    });

    it('swings the tails once every four beats, scaled by the sway slider', () => {
        const at = (beatPosition: number, sway = 1) =>
            one({ beatPosition }, createAlleyChoirValues(), { ...PARAMS, sway }).cats[0].swing;
        expect(at(1)).toBeCloseTo(1);
        expect(at(3)).toBeCloseTo(-1);
        expect(at(5)).toBeCloseTo(at(1));
        expect(at(1, 2)).toBeCloseTo(2);
        expect(at(1, 0)).toBe(0);
    });

    it('scales the mouth and chest with their sliders', () => {
        const params = { mouth: 2, chest: 0, sway: 1 };
        const base = one({ lead: 1 });
        const tuned = one({ lead: 1 }, createAlleyChoirValues(), params);
        expect(tuned.cats[3].open).toBeCloseTo(2 * base.cats[3].open);
        expect(tuned.cats[3].chest).toBe(0);
    });

    it('hops after a kick, staggered, and lands again', () => {
        const out = one({});
        one(kick(0), out);
        let highest = 0;
        let stretched = 0;
        let squashed = 0;
        for (let i = 1; i < 30; i++) {
            one(kick(i * DT), out);
            highest = Math.max(highest, out.cats[0].hop);
            stretched = Math.max(stretched, out.cats[0].stretch);
            squashed = Math.min(squashed, out.cats[0].stretch);
            if (i === 1) expect(out.cats[2].hop).toBe(0);
        }
        expect(highest).toBeGreaterThan(0.15);
        expect(stretched).toBeGreaterThan(0.5);
        expect(squashed).toBeLessThan(-0.5);
        expect(out.cats[0].hop).toBe(0);
    });

    it('grows a hop with a kick that is still rising, and finishes it when the source goes', () => {
        const out = one({});
        one(kick(0, 1, 0.1), out);
        one(kick(DT, 1, 1), out);
        expect(out.cats[0].hopSize).toBe(1);
        let previous = out.cats[0].hop;
        for (let i = 0; i < 30; i++) {
            one({ reactions: { kickCount: 1, kickStrength: 0, kickAge: SIGNAL_NEVER } }, out);
            expect(Math.abs(out.cats[0].hop - previous)).toBeLessThan(0.08);
            previous = out.cats[0].hop;
        }
        expect(out.cats[0].hop).toBe(0);
    });

    it('does not restart a hop in mid-air or brighten anything with fast kicks', () => {
        const out = createAlleyChoirValues();
        let previous = 0;
        for (let frame = 0; frame < 180; frame++) {
            const moment = kick((frame % 10) * DT, 1 + Math.floor(frame / 10));
            one({ ...moment, snareStrength: 1, beatPosition: frame / 30 }, out);
            expect(Math.abs(out.cats[0].hop - previous)).toBeLessThan(0.08);
            previous = out.cats[0].hop;
            expect(out.halo).toBe(0);
        }
    });

    it('moves the halo only with flash, and glints the stars with the glint level', () => {
        expect(one({ flash: 0.6 }).halo).toBeCloseTo(0.6);
        const script = new LabScript(true, alleyChoirControls);
        script.frame.glint = 0.4;
        const out = mapAlleyChoirSignals(labTestSignals(), DT, script.frame, createAlleyChoirValues());
        expect(out.glint).toBe(0.4);
        expect(out.halo).toBe(0);
    });

    it('calms the swings and hums in a warm-up and swells the chests on the core pulse', () => {
        const calm = one({ beatPosition: 1, reactions: { phaseScale: 0.5 } });
        const peak = one({ beatPosition: 1 });
        expect(calm.cats[0].swing).toBeCloseTo(0.75 * peak.cats[0].swing);
        const pulse = one({ beatPosition: 1, reactions: { corePulse: 1 } });
        expect(pulse.cats[0].chest).toBeGreaterThan(peak.cats[0].chest + 0.2);
    });

    it('flicks the ears once per hit, staggered', () => {
        const hat = { reactions: { detail: detail(0.9) } };
        const out = one({});
        const flicks: number[] = [];
        let started = 0;
        for (let i = 0; i < 40; i++) {
            one(hat, out);
            flicks.push(out.cats[2].flick);
            if (out.cats[2].flick > 0 && (flicks.at(-2) ?? 0) === 0) started++;
        }
        expect(Math.max(...flicks)).toBeGreaterThan(0.9);
        expect(started).toBe(1);
        one({}, out);
        one(hat, out);
        one(hat, out);
        expect(out.cats[2].flick).toBeGreaterThan(0);
        expect(out.cats[0].flick).toBe(0);
    });

    it('keeps flicking on the half beats while the highs stay up', () => {
        const out = createAlleyChoirValues();
        let started = 0;
        let previous = 0;
        for (let frame = 0; frame < 120; frame++) {
            one({ reactions: { high: 0.8 }, beatPosition: frame / 30 }, out);
            if (out.cats[2].flick > 0 && previous === 0) started++;
            previous = out.cats[2].flick;
        }
        expect(started).toBeGreaterThanOrEqual(7);
    });

    it('keeps the eyes shut while the level hovers between the two thresholds', () => {
        const out = run(0.5, () => ({ lead: 0.5 }));
        run(2, () => ({ lead: 0.16 }), { out });
        expect(out.cats[3].happy).toBe(true);
        run(2, () => ({ lead: 0 }), { out });
        expect(out.cats[3].happy).toBe(false);
    });

    it('blinks and looks around while quiet', () => {
        const out = createAlleyChoirValues();
        let lowest = 1;
        let left = 0;
        let right = 0;
        for (let frame = 0; frame < 1800; frame++) {
            one({ time: frame * DT }, out);
            lowest = Math.min(lowest, out.cats[0].lids);
            left = Math.min(left, out.cats[0].look);
            right = Math.max(right, out.cats[0].look);
        }
        expect(lowest).toBeLessThan(0.2);
        expect(left).toBeLessThan(-0.5);
        expect(right).toBeGreaterThan(0.5);
    });

    it('agrees at 30 and 60 frames per second', () => {
        const at = (time: number) => ({ lead: time < 0.5 ? 0.9 : 0.1, reactions: { swell: 0.6 } });
        const fast = run(1, at, { dt: 1 / 60 });
        const slow = run(1, at, { dt: 1 / 30 });
        for (let i = 0; i < ALLEY_CHOIR_SIZE; i++) {
            expect(slow.cats[i].open).toBeCloseTo(fast.cats[i].open, 1);
            expect(slow.cats[i].swing).toBeCloseTo(fast.cats[i].swing);
        }
    });

    it('stays finite and moving through 30 seconds of steady bass, silence included', () => {
        for (const level of [0.9, 0]) {
            const steady = { reactions: { swell: level, glow: level } };
            const out = run(29, () => steady);
            const before = out.cats[0].swing;
            const open = out.cats[0].open;
            run(0.3, () => ({ ...steady, beatPosition: 58.6 }), { out });
            expectFinite(out);
            expect(out.cats[0].swing).not.toBeCloseTo(before);
            expect(out.cats[0].open).not.toBeCloseTo(open);
        }
    });

    it('does not jump when the lock changes or the bar phase jumps, and survives a huge beat position', () => {
        const half = { reactions: { swell: 0.5 } };
        const out = run(1, () => ({ ...half, locked: false, beatPosition: 1e5 }));
        const open = out.cats[0].open;
        const swing = out.cats[0].swing;
        one({ ...half, locked: true, barPhase: 0.7, beatPhase: 0.6, time: 1, beatPosition: 1e5 }, out);
        expect(out.cats[0].open).toBeCloseTo(open);
        expect(out.cats[0].swing).toBeCloseTo(swing);
        expectFinite(out);
    });

    it('stays finite for broken input and a dt of 0', () => {
        const out = createAlleyChoirValues();
        const script = new LabScript(true, alleyChoirControls);
        Object.assign(script.reactions, { swell: Number.NaN, glow: Infinity, phaseScale: Number.NaN });
        script.frame.glint = Number.NaN;
        const bad = labTestSignals({
            snareStrength: Number.NaN,
            lead: Infinity,
            beatPosition: Number.NaN,
            time: Infinity,
            flash: Number.NaN,
        });
        for (const dt of [0, Number.NaN, DT, 100]) {
            script.reactions.shape.transitionAge = Number.NaN;
            mapAlleyChoirSignals(bad, dt, script.frame, out);
            expectFinite(out);
        }
    });

    it('does not snap the kitten shut when another shape change starts during its howl', () => {
        // The second change starts 3 seconds after the first, the closest the set director allows.
        const out = createAlleyChoirValues();
        let before = 0;
        const script = new LabScript(true, alleyChoirControls);
        for (let frame = 0; frame < 6 * 60; frame++) {
            const time = frame * DT;
            script.reactions.shape.transitionAge = time < 3 ? time : time - 3;
            mapAlleyChoirSignals(labTestSignals({ time, beatPosition: 2 * time }), DT, script.frame, out);
            expect(Math.abs(out.cats[KITTEN].howl - before)).toBeLessThan(0.08);
            before = out.cats[KITTEN].howl;
        }
        expect(before).toBe(1);
    });

    it('throws every head back in one howl that the kitten holds longest, then settles', () => {
        const howling = run(0.5, () => ({}), { age: 1 });
        for (const cat of howling.cats) {
            expect(cat.howl).toBe(1);
            expect(cat.tilt).toBeCloseTo(1);
            expect(cat.open).toBeCloseTo(1.3);
            expect(cat.happy).toBe(true);
        }
        const late = run(0.5, () => ({}), { age: 3 });
        expect(late.cats[0].howl).toBe(0);
        expect(late.cats[KITTEN].howl).toBe(1);
        const over = run(0.5, () => ({}), { age: 6 });
        expect(over.cats[KITTEN].howl).toBe(0);
        expect(over.cats[KITTEN].happy).toBe(false);
    });

    it('writes into the object it is given', () => {
        const out = createAlleyChoirValues();
        expect(one(VOICES[0], out)).toBe(out);
    });
});
