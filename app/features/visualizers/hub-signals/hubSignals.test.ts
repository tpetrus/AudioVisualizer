import { describe, expect, it } from 'vitest';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { createHubSignals, HubSignalReader } from './hubSignals';
import { SIGNAL_MAX_DT, MAX_FLASHES_PER_SECOND, SIGNAL_NEVER } from './hubSignalTypes';

const DT = 1 / 60;

function setup() {
    const hub = new FakeAudioHub();
    const layers = new FakeAudioHubLayers(hub);
    const reader = new HubSignalReader();
    const step = (seconds = DT) => reader.read(hub.snapshot, layers.layers, seconds);
    return { hub, layers, reader, step, s: reader.signals };
}

// Records one onset of `kind` the way the hub reports it: the counter rises and the age restarts.
function hit(hub: FakeAudioHub, kind: 'kick' | 'snare') {
    const onset = hub.snapshot.onsets[kind];
    onset.count++;
    onset.sinceSeconds = 0;
    onset.strength = 1;
}

describe('createHubSignals', () => {
    it('starts at rest with never-happened ages and a full flash budget', () => {
        const s = createHubSignals();

        expect(s).toMatchObject({ sub: 0, kickAge: SIGNAL_NEVER, sectionAge: SIGNAL_NEVER, flash: 0, locked: false });
        expect(s.flashBudget).toBe(MAX_FLASHES_PER_SECOND);
    });
});

describe('HubSignalReader', () => {
    it('copies the gated layers and clamps them to 0..1', () => {
        const { layers, step, s } = setup();
        layers.set({ bassline: 0.4, kick: 0.9, snare: 2, hats: Number.NaN, lead: 0.3, brightness: -1 });

        step();

        expect(s).toMatchObject({ bassline: 0.4, kickStrength: 0.9, snareStrength: 1, hats: 0, lead: 0.3 });
        expect(s.brightness).toBe(0);
    });

    it('follows the ungated sub and bass bands, rising faster than they fall', () => {
        const { hub, step, s } = setup();
        hub.setBands([1, 0, 1, 0, 0, 0]);
        for (let i = 0; i < 6; i++) step();
        const risen = s.sub;
        expect(risen).toBeGreaterThan(0.9);
        expect(s.bass).toBeCloseTo(risen);

        hub.setBands([0, 0, 0, 0, 0, 0]);
        for (let i = 0; i < 6; i++) step();
        expect(s.sub).toBeGreaterThan(0.4);
        expect(s.sub).toBeLessThan(risen);
    });

    it('turns onset ages into finite seconds', () => {
        const { hub, step, s } = setup();
        step();
        expect(s.kickAge).toBe(SIGNAL_NEVER);

        hub.snapshot.onsets.kick.sinceSeconds = 0.25;
        hub.snapshot.onsets.snare.sinceSeconds = 5000;
        step();

        expect(s.kickAge).toBe(0.25);
        expect(s.snareAge).toBe(SIGNAL_NEVER);
    });

    it('clamps the frame delta and treats a non-finite one as no time', () => {
        const { step, s } = setup();
        step(1);
        expect(s.time).toBeCloseTo(SIGNAL_MAX_DT);
        step(Number.NaN);
        step(-1);
        expect(s.time).toBeCloseTo(SIGNAL_MAX_DT);
    });

    describe('beat', () => {
        it('advances beatPosition at 120 BPM while the tempo is unknown and derives the phases from it', () => {
            const { step, s } = setup();
            for (let i = 0; i < 45; i++) step(); // 0.75 s

            expect(s.tempo).toBe(0);
            expect(s.beatPosition).toBeCloseTo(1.5);
            expect(s.beatPhase).toBeCloseTo(0.5);
            expect(s.barPhase).toBeCloseTo(1.5 / 4);
        });

        it('uses the tracker phases and pulls beatPosition toward them while locked, never backwards', () => {
            const { hub, step, s } = setup();
            Object.assign(hub.snapshot.beat, { tempo: 128, locked: true, barPhase: 0.2 });
            let previous = 0;
            let phase = 0;
            for (let i = 0; i < 120; i++) {
                // The tracker's beat runs at the tempo, a third of a beat ahead of where the reader starts.
                phase = (0.33 + ((i + 1) * DT * 128) / 60) % 1;
                hub.snapshot.beat.phase = phase;
                step();
                expect(s.beatPosition).toBeGreaterThanOrEqual(previous);
                previous = s.beatPosition;
            }

            expect(s).toMatchObject({ tempo: 128, locked: true, barPhase: 0.2 });
            expect(s.beatPhase).toBeCloseTo(phase);
            const fraction = s.beatPosition - Math.floor(s.beatPosition);
            const error = Math.abs(fraction - phase);
            expect(Math.min(error, 1 - error)).toBeLessThan(0.02);
        });

        it('is not locked without a phase, and ignores a non-finite tempo', () => {
            const { hub, step, s } = setup();
            Object.assign(hub.snapshot.beat, {
                tempo: Number.NaN,
                locked: true,
                phase: undefined,
                barPhase: Number.NaN,
            });
            step();

            expect(s.locked).toBe(false);
            expect(s.tempo).toBe(0);
            expect(s.barPhase).toBeCloseTo(s.beatPosition / 4);
        });
    });

    describe('section', () => {
        it('takes the counter on the first frame without starting a transition', () => {
            const { hub, step, s } = setup();
            hub.snapshot.section.changeCount = 4;
            step();

            expect(s.sectionCount).toBe(4);
            expect(s.sectionAge).toBe(SIGNAL_NEVER);
            expect(s.flash).toBe(0);
        });

        it('restarts sectionAge on a change and counts it up after', () => {
            const { hub, step, s } = setup();
            step();
            hub.snapshot.section.changeCount = 1;
            step();
            expect(s.sectionCount).toBe(1);
            expect(s.sectionAge).toBe(0);
            expect(s.flash).toBe(1);

            step();
            step();
            expect(s.sectionAge).toBeCloseTo(2 * DT);
        });
    });

    describe('leadHue', () => {
        it('walks slowly at rest, faster with the lead, and shifts with the brightness', () => {
            const rest = setup();
            const lead = setup();
            lead.layers.set({ lead: 1 });
            for (let i = 0; i < 60; i++) {
                rest.step();
                lead.step();
            }
            expect(rest.s.leadHue).toBeGreaterThan(0);
            expect(lead.s.leadHue).toBeGreaterThan(rest.s.leadHue);

            const bright = setup();
            bright.layers.set({ brightness: 1 });
            bright.step();
            expect(bright.s.leadHue).toBeGreaterThan(0.2);
            expect(bright.s.leadHue).toBeLessThan(1);
        });
    });

    describe('flash', () => {
        it('flashes on a strong kick or snare onset, not on a weak one or on the first frame', () => {
            const { hub, layers, step, s } = setup();
            hit(hub, 'kick');
            layers.set({ kick: 1 });
            step();
            expect(s.flash).toBe(0);

            hit(hub, 'kick');
            layers.set({ kick: 0.2 });
            step();
            expect(s.flash).toBe(0);

            hit(hub, 'snare');
            layers.set({ snare: 0.8 });
            step();
            expect(s.flash).toBe(0.8);
            expect(s.flashBudget).toBe(MAX_FLASHES_PER_SECOND - 1);
        });

        it('decays within a quarter second', () => {
            const { hub, layers, step, s } = setup();
            step();
            hit(hub, 'kick');
            layers.set({ kick: 1 });
            step();
            for (let i = 0; i < 15; i++) step();

            expect(s.flash).toBeLessThan(0.05);
        });

        // AC9: one shared cap for every prototype.
        it('never grants more than 3 flashes in any one-second window on a busy 150 BPM track', () => {
            const { hub, layers, step, s } = setup();
            layers.set({ kick: 1, snare: 1 });
            step();
            const grantTimes: number[] = [];
            const beatSeconds = 60 / 150;
            let nextBeat = 0;
            let beat = 0;
            for (let frame = 0; frame < 60 * 20; frame++) {
                const before = s.flashBudget;
                if (s.time >= nextBeat) {
                    // A kick on every beat, a snare on two and four, a song change every 8 bars.
                    hit(hub, 'kick');
                    if (beat % 2 === 1) hit(hub, 'snare');
                    if (beat % 32 === 31) hub.snapshot.section.changeCount++;
                    beat++;
                    nextBeat += beatSeconds;
                }
                step();
                // A grant shows as the budget dropping by more than time freed up.
                if (s.flashBudget < before) grantTimes.push(s.time);
            }

            expect(grantTimes.length).toBeGreaterThan(20);
            for (const time of grantTimes) {
                const inWindow = grantTimes.filter((t) => t > time - 1 && t <= time).length;
                expect(inWindow).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
            }
        });
    });

    it('goes back to rest on reset', () => {
        const { hub, layers, reader, step, s } = setup();
        layers.set({ bassline: 1 });
        step();
        hit(hub, 'kick');
        step();
        reader.reset();

        expect(s).toEqual(createHubSignals());
        // The first frame after a reset takes the counters again rather than flashing.
        layers.set({ kick: 1 });
        hit(hub, 'kick');
        step();
        expect(s.flash).toBe(0);
    });

    it('forgets a source but keeps the clock, the beat travel and the flashes already seen', () => {
        const { hub, layers, reader, step, s } = setup();
        layers.set({ kick: 1, bassline: 1 });
        const flashes = (count: number) => {
            let granted = 0;
            step();
            for (let i = 0; i < count; i++) {
                const before = s.flashBudget;
                hit(hub, 'kick');
                step();
                if (s.flashBudget < before) granted++;
            }
            return granted;
        };
        expect(flashes(MAX_FLASHES_PER_SECOND)).toBe(MAX_FLASHES_PER_SECOND);
        const { time, beatPosition } = s;

        reader.forgetSource();
        expect(s).toEqual({ ...createHubSignals(), time, beatPosition });
        expect(flashes(MAX_FLASHES_PER_SECOND)).toBe(0);
        expect(s.flash).toBe(0);
        for (let i = 0; i < 65; i++) step();
        expect(flashes(1)).toBe(1);
    });

    it('allocates nothing per frame: the signals object is the same one', () => {
        const { step, reader } = setup();
        const signals = reader.signals;
        step();
        step();
        expect(reader.signals).toBe(signals);
    });
});
