import { describe, expect, it } from 'vitest';
import { applyOverride, defaultConfig } from './config';
import { Follower, LowBandFront, PeakFollower, RiseDetector } from './dsp';
import {
    eventRates,
    gainRow,
    gateByPresence,
    hopSamplesFor,
    meanRow,
    parseStageSpecs,
    runStageSet,
    type Row,
} from './labRun';
import { StageSet } from './stages';

const SAMPLE_RATE = 44100;

// A 120 bpm four-on-the-floor kick (a 60 Hz sine with a 30 ms decay) with a sine bass note of `notes` hertz per beat
// laid under it from the second bar on; returns the audio and the kick times.
function mix(seconds: number, notes: number[], sampleRate = SAMPLE_RATE): { audio: Float32Array; kicks: number[] } {
    const audio = new Float32Array(Math.floor(seconds * sampleRate));
    const kicks: number[] = [];
    for (let t = 0.5; t < seconds - 0.3; t += 0.5) kicks.push(t);
    for (const start of kicks) {
        for (let n = 0; n < 0.25 * sampleRate; n++) {
            const age = n / sampleRate;
            const at = Math.floor(start * sampleRate) + n;
            if (at < audio.length)
                audio[at] +=
                    0.8 * Math.sin(2 * Math.PI * (55 + 60 * Math.exp(-age / 0.02)) * age) * Math.exp(-age / 0.04);
        }
    }
    if (notes.length > 0) {
        kicks.forEach((start, index) => {
            const hz = notes[index % notes.length];
            // The note sits on the off-beat, 0.25 s after the kick, for 0.2 s.
            for (let n = 0; n < 0.2 * sampleRate; n++) {
                const at = Math.floor((start + 0.25) * sampleRate) + n;
                if (at < audio.length)
                    audio[at] += 0.5 * Math.sin((2 * Math.PI * hz * n) / sampleRate) * Math.min(1, n / 200);
            }
        });
    }
    return { audio, kicks };
}

const near = (events: readonly number[], truth: readonly number[], tolerance: number): number =>
    truth.filter((t) => events.some((e) => Math.abs(e - t) <= tolerance)).length;

describe('dsp', () => {
    it('decimates the low band to about 2 kHz and keeps a 60 Hz tone but not a 1 kHz one', () => {
        for (const sampleRate of [44100, 48000]) {
            const front = new LowBandFront(sampleRate, 300, 2000);
            expect(front.lowRate).toBeGreaterThan(1900);
            expect(front.lowRate).toBeLessThan(2100);
            const hop = hopSamplesFor(sampleRate);
            const energyOf = (hz: number): number => {
                front.reset();
                const out = new Float32Array(Math.ceil(hop / front.factor) + 2);
                const input = new Float32Array(hop);
                let sum = 0;
                let total = 0;
                for (let block = 0; block < 60; block++) {
                    for (let i = 0; i < hop; i++)
                        input[i] = Math.sin((2 * Math.PI * hz * (block * hop + i)) / sampleRate);
                    const count = front.process(input, 0, hop, out);
                    if (block >= 20) {
                        for (let i = 0; i < count; i++) {
                            sum += out[i] * out[i];
                            total++;
                        }
                    }
                }
                return Math.sqrt(sum / total);
            };
            expect(energyOf(60)).toBeGreaterThan(0.6);
            expect(energyOf(1000)).toBeLessThan(0.02);
        }
    });

    it('follows a step up fast and down slowly, and a peak decays', () => {
        const follower = new Follower(0.001, 0.1, 1000);
        for (let i = 0; i < 20; i++) follower.step(1);
        expect(follower.value).toBeGreaterThan(0.9);
        follower.step(0);
        expect(follower.value).toBeGreaterThan(0.9);
        const peak = new PeakFollower(1, 100);
        peak.step(1);
        for (let i = 0; i < 100; i++) peak.step(0);
        expect(peak.value).toBeCloseTo(Math.exp(-1), 2);
    });

    it('fires on a rise once, then only after it rearms and the refractory time passes', () => {
        const rise = new RiseDetector(1.5, 0.1, 0.1);
        expect(rise.step(1, 0.1, 1, 0)).toBe(true);
        expect(rise.step(1, 0.1, 1, 0.01)).toBe(false);
        expect(rise.step(0.1, 0.1, 1, 0.2)).toBe(false);
        expect(rise.step(1, 0.1, 1, 0.3)).toBe(true);
        rise.reset();
        expect(rise.step(0.05, 0.01, 1, 5)).toBe(false);
    });
});

describe('stages', () => {
    const { audio, kicks } = mix(12, [], SAMPLE_RATE);
    for (const name of ['crossover', 'hpss', 'template'] as const) {
        it(`${name} finds most kicks of a steady kick track, within 50 ms, and fires at most about once each`, () => {
            const set = new StageSet([name], SAMPLE_RATE, hopSamplesFor(SAMPLE_RATE), defaultConfig());
            const run = runStageSet(set, audio);
            // The first seconds teach the followers; judge after that.
            const late = kicks.filter((t) => t > 3);
            expect(near(run.kickTimes, late, 0.05)).toBeGreaterThanOrEqual(Math.floor(late.length * 0.8));
            expect(run.kickTimes.length).toBeLessThanOrEqual(kicks.length * 1.3);
            expect(set.latencyS[name]).toBeGreaterThan(0);
        });
    }

    it('the f0 stage reports a bass note pitch and a note onset at each change, masked right after the kick', () => {
        const track = mix(12, [41.2, 55, 49], 48000);
        const config = defaultConfig();
        const set = new StageSet(['crossover', 'f0'], 48000, hopSamplesFor(48000), config);
        const run = runStageSet(set, track.audio);
        const pitches = Array.from(run.pitch).filter((p) => p > 0);
        expect(pitches.length).toBeGreaterThan(50);
        // At least some frames settle on one of the three notes (within a semitone).
        const onNote = pitches.filter((p) => [41.2, 55, 49].some((n) => Math.abs(12 * Math.log2(p / n)) < 1));
        expect(onNote.length).toBeGreaterThan(pitches.length * 0.2);
        expect(run.noteTimes.length).toBeGreaterThan(5);
        expect(set.stageCount).toBe(2);
        // The kicks come from the crossover stage, which comes first in the set.
        expect(run.kickTimes.length).toBeGreaterThan(5);
    });

    it('is silent on silence and resets', () => {
        const set = new StageSet(
            ['crossover', 'hpss', 'template', 'f0'],
            SAMPLE_RATE,
            hopSamplesFor(SAMPLE_RATE),
            defaultConfig(),
        );
        const silent = runStageSet(set, new Float32Array(SAMPLE_RATE * 2));
        expect(silent.kickTimes).toHaveLength(0);
        expect(silent.noteTimes).toHaveLength(0);
        const again = runStageSet(set, audio.subarray(0, SAMPLE_RATE * 4));
        expect(again.kickTimes.length).toBeGreaterThan(0);
    });
});

describe('lab run helpers', () => {
    it('parses stage specs and refuses an unknown stage', () => {
        expect(parseStageSpecs('crossover,hpss+f0')).toEqual([['crossover'], ['hpss', 'f0']]);
        expect(() => parseStageSpecs('nope')).toThrow(/Unknown stage/);
    });

    it('overrides a known constant and refuses others', () => {
        const config = defaultConfig();
        applyOverride(config, 'XO_SPLIT_HZ=90');
        expect(config.XO_SPLIT_HZ).toBe(90);
        expect(() => applyOverride(config, 'NOPE=1')).toThrow();
        expect(() => applyOverride(config, 'XO_SPLIT_HZ=x')).toThrow();
    });

    it('drops events and shrinks the envelope where the presence is low', () => {
        const config = defaultConfig();
        const run = {
            hz: 100,
            kickTimes: [0.5, 1.5],
            kickReports: [0.52, 1.52],
            kickStrengths: [1, 1],
            noteTimes: [0.5, 1.5],
            noteReports: [0.52, 1.52],
            env: new Float32Array(200).fill(1),
            pitch: new Float32Array(200),
            confidence: new Float32Array(200),
            kickFlag: new Uint8Array(200),
            noteFlag: new Uint8Array(200),
            kickStrength: new Float32Array(200),
        };
        const presence = new Float32Array(120);
        presence.fill(1, 0, 60);
        const gated = gateByPresence(run, presence, config);
        expect(gated.kickTimes).toEqual([0.5]);
        expect(gated.noteTimes).toContain(0.5);
        expect(gated.env[10]).toBeCloseTo(1, 5);
        // The notes go by the presence averaged over a second, so the envelope has only fallen a second after the drop.
        // The average is 0.37 of the presence then, a weight of 0.74 at BASS_PRESENCE_FULL 0.5.
        expect(gated.env[199]).toBeLessThan(0.8);
        expect(gateByPresence(run, new Float32Array(0), config).kickTimes).toHaveLength(2);
    });

    it('averages rows without their nulls, takes gains, and counts event rates per beat', () => {
        const a = { kickF: 0.5, kickLeak: 0.2, noteF: null } as unknown as Row;
        const b = { kickF: 1, kickLeak: 0.4, noteF: null } as unknown as Row;
        const mean = meanRow([a, b]);
        expect(mean.kickF).toBeCloseTo(0.75);
        expect(mean.noteF).toBeNull();
        const gain = gainRow(mean, a);
        expect(gain.kickF).toBeCloseTo(0.25);
        expect(gain.kickLeak).toBeCloseTo(0.3 / 0.2);
        // 120 bpm: a window of 4 s is 8 beats; 8 events 0.5 s apart is 1 per beat and two events 0.1 s apart is a double.
        const times = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
        expect(eventRates(times, 120, 4, 4)[0].perBeat).toBeCloseTo(1);
        expect(eventRates([0, 0.1], 120, 4, 4)[0].doubleShare).toBe(1);
    });
});
