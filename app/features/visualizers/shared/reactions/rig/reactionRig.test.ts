import { beforeEach, describe, expect, it } from 'vitest';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { FakeBassSource } from '~/test/fakeBassSource';
import { asTracker, FakeRhythmTracker } from '~/test/fakeEngines';
import { asWebAudio, FakeAnalyserNode, FakeAudioContext } from '~/test/fakeWebAudio';
import { ReactionRig, type ReactionRigInput } from './reactionRig';
import { createReactionSignals, DETAIL, type ReactionSignals } from './reactionSignals';
import { rigConfig } from './rigConfig';
import { SpectrumLevels } from './spectrumLevels';

const DT = 1 / 60;

// What the rig gives frame by frame is pinned by the golden in the bass-ink folder, which steps it through the scene.
// These specs cover what only its other hosts use: the reset, the spectrum it owns, bad input and the read order.
class Bench {
    readonly hub = new FakeAudioHub();
    readonly layers = new FakeAudioHubLayers(this.hub);
    readonly bass = new FakeBassSource();
    readonly tracker = new FakeRhythmTracker();
    analyser: FakeAnalyserNode | undefined = new FakeAnalyserNode(new FakeAudioContext());
    readonly rig: ReactionRig;
    input: Partial<ReactionRigInput> = {};
    private frame = 0;

    constructor(spectrum?: SpectrumLevels) {
        this.rig = new ReactionRig({
            hub: this.hub,
            layers: this.layers,
            bassSource: this.bass.reader('bass-ink'),
            rhythm: asTracker(this.tracker),
            spectrum,
        });
    }

    step(focused: boolean): ReactionSignals {
        return this.rig.step({
            analyser: this.analyser && asWebAudio<AnalyserNode>(this.analyser),
            rawDeltaSeconds: DT,
            focused,
            reducedMotion: false,
            layersWanted: false,
            ...this.input,
        });
    }

    // A kick every half second over a moving bass, hats on the off-beats and a spectrum that changes with them.
    play(frames: number, focused: boolean): ReactionSignals {
        let signals = this.rig.signals;
        for (let i = 0; i < frames; i++) {
            const beat = (this.frame++ % 30) / 30;
            const hit = Math.exp(-beat * 6);
            const hat = Math.exp(-((beat + 0.5) % 1) * 8);
            this.bass.set({ kickStrength: hit, bassEnv: 0.6, presence: 0.8, gateInput: 0.02 + 0.2 * hit });
            this.layers.set({ kick: hit, hats: hat, high: 0.5 * hat, mid: 0.4, lead: 0.3, bassline: 0.6 });
            this.tracker.state.bandOnsets.set([hit, 0.4, hat]);
            this.tracker.state.beatPhase = beat;
            this.tracker.state.bpm = 120;
            this.tracker.state.tempoConfidence = 0.9;
            if (beat === 0) this.tracker.state.beatCount++;
            this.analyser?.setByteFrequencyData(
                Array.from({ length: 1024 }, (_, bin) => 90 + 100 * (bin < 20 ? hit : hat)),
            );
            signals = this.step(focused);
        }
        return signals;
    }
}

// Every number in the signals, by path.
function numbers(value: unknown, path = ''): [string, number][] {
    if (typeof value === 'number') return [[path, value]];
    if (typeof value !== 'object' || value === null) return [];
    if (value instanceof Float32Array) return Array.from(value, (v, i) => [`${path}[${i}]`, v] as [string, number]);
    const keys = new Set([...Object.keys(value), ...(path === 'energy' ? ['fast', 'slow', 'ratio'] : [])]);
    return [...keys].flatMap((key) =>
        numbers((value as Record<string, unknown>)[key], path === '' ? key : `${path}.${key}`),
    );
}

let bench: Bench;
beforeEach(() => {
    bench = new Bench();
});

describe('ReactionRig', () => {
    it('catches the hub up when it is built, before the first frame reads its bass', () => {
        expect(bench.hub.update).toHaveBeenCalledTimes(1);
    });

    it('returns one object and keeps its buffers, however the mode and the source change', () => {
        const first = bench.play(1, true);
        const { bands, detail, spectrum, energy, section, shape } = first;
        for (const focused of [true, false, true]) {
            const next = bench.play(20, focused);
            expect(next).toBe(first);
        }
        bench.analyser = undefined;
        bench.rig.resetSource();
        const last = bench.step(false);
        expect(last).toBe(bench.rig.signals);
        expect([last.bands, last.detail, last.spectrum, last.energy, last.section, last.shape]).toEqual([
            bands,
            detail,
            spectrum,
            energy,
            section,
            shape,
        ]);
        expect(last.section).toBe(section);
        expect(last.spectrum).toBe(spectrum);
    });

    it('reads the bass, then the layers, the spectrum, the phase and last the hub', () => {
        const analyser = bench.analyser!;
        const order: string[] = [];
        bench.bass.read.mockImplementation(() => void order.push('bass'));
        bench.layers.update.mockImplementation(() => void order.push('layers'));
        bench.tracker.updatePhase.mockImplementation(() => void order.push('phase'));
        bench.hub.update.mockImplementation(() => void order.push('hub'));
        analyser.getByteFrequencyData.mockImplementation(() => void order.push('spectrum'));
        bench.step(true);
        expect(order).toEqual(['bass', 'layers', 'spectrum', 'phase', 'hub']);

        // The layers are opt-in: the full-spectrum mode reads them only for a host that asks.
        order.length = 0;
        bench.step(false);
        expect(order).toEqual(['bass', 'spectrum', 'phase', 'hub']);
        order.length = 0;
        bench.input = { layersWanted: true };
        bench.step(false);
        expect(order).toEqual(['bass', 'layers', 'spectrum', 'phase', 'hub']);
    });

    it('reports each focused kick once, with a strength that follows the hit and an age that runs from it', () => {
        bench.bass.set({ kickStrength: 0 });
        bench.step(true);
        expect(bench.rig.signals.kickAge).toBe(SIGNAL_NEVER);
        bench.bass.set({ kickStrength: 0.4 });
        expect(bench.step(true).kickFired).toBe(true);
        expect(bench.rig.signals.kickStrength).toBeCloseTo(0.4, 6);
        bench.bass.set({ kickStrength: 0.9 });
        const next = bench.step(true);
        expect(next.kickFired).toBe(false);
        expect(next.kickCount).toBe(1);
        expect(next.kickStrength).toBeCloseTo(0.9, 6);
        expect(next.kickAge).toBeCloseTo(DT, 5);
    });

    it('gives the detail only when focused and without reduced motion', () => {
        bench.play(8, true);
        const { detail } = bench.rig.signals;
        expect(detail[DETAIL.mid]).toBeCloseTo(0.4, 6);
        expect(detail[DETAIL.lead]).toBeCloseTo(0.3, 6);
        bench.input = { reducedMotion: true };
        bench.play(1, true);
        expect(Array.from(detail)).toEqual([0, 0, 0, 0]);
        bench.input = {};
        bench.play(1, true);
        expect(detail[DETAIL.mid]).toBeGreaterThan(0);
        bench.play(1, false);
        expect(Array.from(detail)).toEqual([0, 0, 0, 0]);
    });

    describe('the spectrum', () => {
        it('moves in the full-spectrum mode and settles to 0 when focused', () => {
            bench.play(120, false);
            const { spectrum } = bench.rig.signals;
            expect(Math.max(...Array.from(spectrum))).toBeGreaterThan(0.1);
            bench.play(180, true);
            expect(Math.max(...Array.from(spectrum))).toBeLessThan(1e-3);
        });

        it('is left to a host that brought its own while focused, and faded for it without a source', () => {
            const own = new SpectrumLevels();
            bench = new Bench(own);
            expect(bench.rig.signals.spectrum).toBe(own.levels);
            own.write(new Float32Array(own.columns).fill(0.5), DT, false);
            bench.play(5, true);
            expect(own.levels[0]).toBe(0.5);
            bench.analyser = undefined;
            bench.play(5, true);
            expect(own.levels[0]).toBeLessThan(0.5);
        });
    });

    it.each([true, false])('stays finite on bad input (focused %s)', (focused) => {
        bench.play(30, focused);
        bench.bass.set({
            kickStrength: Number.NaN,
            bassEnv: Number.NaN,
            presence: Number.NaN,
            gateInput: Number.POSITIVE_INFINITY,
        });
        bench.layers.set({ hats: Number.NaN, high: Number.NaN, mid: Number.POSITIVE_INFINITY, lead: Number.NaN });
        bench.tracker.state.bandOnsets.fill(Number.NaN);
        bench.input = { rawDeltaSeconds: Number.NaN };
        bench.step(focused);
        bench.input = { rawDeltaSeconds: -1 };
        bench.step(focused);
        bench.input = {};
        bench.step(focused);
        for (const [path, value] of numbers(bench.play(5, focused))) {
            expect(Number.isFinite(value), path).toBe(true);
        }
    });

    it('steps at most the clamp on a stall, so nothing jumps', () => {
        bench.play(10, false);
        const before = bench.rig.now;
        bench.input = { rawDeltaSeconds: 5 };
        bench.step(false);
        expect(bench.rig.now - before).toBeCloseTo(rigConfig.maxFrameDeltaSeconds, 9);
    });

    describe('resetSource', () => {
        it.each([true, false])('puts every level at rest at once and keeps the director (focused %s)', (focused) => {
            const played = bench.play(900, focused);
            expect(played.swell + played.mid + played.section.level).toBeGreaterThan(0);
            expect(played.kickCount).toBeGreaterThan(0);
            const { cue } = played.shape;
            const { kickCount, breath, phaseScale } = played;
            const transitions = cue.transitionCount;

            bench.rig.resetSource();
            const rest = createReactionSignals();
            const after = new Map(numbers(bench.rig.signals));
            const kept = /^(kickCount|breath|phaseScale|shape\.)/;
            for (const [path, value] of numbers(rest)) {
                if (!kept.test(path)) expect(after.get(path), path).toBe(value);
            }
            expect(bench.rig.signals.kickFired).toBe(false);
            expect(bench.rig.signals.coreGate).toBe(false);
            expect(bench.rig.signals.kickCount).toBe(kickCount);
            expect(bench.rig.signals.breath).toBe(breath);
            expect(bench.rig.signals.phaseScale).toBe(phaseScale);
            expect(bench.rig.signals.shape.cue).toBe(cue);
            expect(cue.transitionCount).toBe(transitions);
        });

        it.each([true, false])('gives the next source what a new rig would give it (focused %s)', (focused) => {
            bench.play(900, focused);
            bench.rig.resetSource();
            const fresh = new Bench();
            // Both hear the same music from the same place in the beat; only the old rig has a past.
            bench.tracker.state.beatCount = 0;
            bench.analyser = new FakeAnalyserNode(new FakeAudioContext());
            (bench as unknown as { frame: number }).frame = 0;
            for (let i = 0; i < 90; i++) {
                const old = bench.play(1, focused);
                const next = fresh.play(1, focused);
                for (const key of ['swell', 'shellSwell', 'glow', 'mid', 'high', 'corePulse'] as const) {
                    expect(old[key], `${key} at ${i}`).toBeCloseTo(next[key], 9);
                }
                expect(Array.from(old.spectrum)).toEqual(Array.from(next.spectrum));
                expect(old.energy.ratio).toBeCloseTo(next.energy.ratio, 9);
                expect(old.section.level).toBeCloseTo(next.section.level, 9);
                expect(old.bands.combined).toBeCloseTo(next.bands.combined, 9);
            }
        });

        it('does not hand a build over to the next source as a drop', () => {
            bench.play(900, true);
            // The kick leaves while the music goes on: a breakdown, which the director reads as a build.
            for (let i = 0; i < 1200 && bench.rig.director.cue.phase !== 'build'; i++) {
                bench.bass.set({ kickStrength: 0, gateInput: 0 });
                bench.layers.set({ kick: 0 });
                bench.tracker.state.bandOnsets.fill(0);
                bench.tracker.state.novelty = 1;
                bench.analyser?.setByteFrequencyData(new Array<number>(1024).fill(70));
                bench.step(true);
            }
            const { cue } = bench.rig.signals.shape;
            expect(cue.phase).toBe('build');
            const transitions = cue.transitionCount;

            bench.rig.resetSource();
            bench.analyser = new FakeAnalyserNode(new FakeAudioContext());
            bench.tracker.state.novelty = 0;
            bench.play(120, true);
            expect(cue.phase).toBe('groove');
            expect(cue.tension).toBe(0);
            expect(cue.transitionCount).toBe(transitions);
            expect(bench.rig.signals.section.phase).toBe(0);
        });

        it('makes no kick of its own', () => {
            for (const focused of [true, false]) {
                bench.play(300, focused);
                bench.rig.resetSource();
                bench.bass.set({ kickStrength: 0, gateInput: 0 });
                bench.analyser = undefined;
                const before = bench.rig.signals.kickCount;
                for (let i = 0; i < 10; i++) expect(bench.step(focused).kickFired).toBe(false);
                expect(bench.rig.signals.kickCount).toBe(before);
                bench.analyser = new FakeAnalyserNode(new FakeAudioContext());
            }
        });
    });
});
