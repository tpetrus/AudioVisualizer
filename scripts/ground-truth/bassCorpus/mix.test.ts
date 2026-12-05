import { beforeAll, describe, expect, it } from 'vitest';
import { parseBeatSidecar } from '../../../app/features/rhythm/eval/sidecar';
import { parseBassSidecar, writeBassSidecar } from '../bassSidecar';
import { BASS_AUDIBLE, deckGains, ENVELOPE_HOP_S, KICK_AUDIBLE, renderBassMix, SAMPLE_RATE, type BassMix } from './mix';
import { CORPUS_RECIPES, recipeHash, withLoudBoost, type CorpusRecipe } from './recipes';

const recipeNamed = (name: string): CorpusRecipe => {
    const found = CORPUS_RECIPES.find((recipe) => recipe.name === name);
    if (!found) throw new Error(`no recipe ${name}`);
    return found;
};

const peakIn = (signal: Float32Array, from: number, to: number): number => {
    let peak = 0;
    for (let i = Math.round(from * SAMPLE_RATE); i < Math.min(signal.length, Math.round(to * SAMPLE_RATE)); i++) {
        peak = Math.max(peak, Math.abs(signal[i]));
    }
    return peak;
};

describe('deckGains', () => {
    const crossfades = [
        { start: 10, end: 14 },
        { start: 30, end: 34 },
    ];

    it('plays deck A, hands over to B, and hands back', () => {
        expect(deckGains(crossfades, 5)).toEqual([1, 0]);
        expect(deckGains(crossfades, 10)).toEqual([1, 0]);
        const [a, b] = deckGains(crossfades, 12);
        expect(a ** 2 + b ** 2).toBeCloseTo(1, 10);
        expect(a).toBeLessThan(1);
        expect(deckGains(crossfades, 20)).toEqual([0, 1]);
        const [backA, backB] = deckGains(crossfades, 32);
        expect(backA).toBeGreaterThan(0);
        expect(backB).toBeLessThan(1);
        expect(deckGains(crossfades, 40)).toEqual([1, 0]);
    });
});

describe('a short mix', () => {
    let mix: BassMix;
    let again: BassMix;
    beforeAll(() => {
        const recipe = recipeNamed('bass-house-heldout-short');
        mix = renderBassMix(recipe);
        again = renderBassMix(recipe);
        // Two renders take about a second alone, but far longer when the whole suite shares the CPU, so the hook gets
        // the same 60 s the unit tests get rather than vitest's 10 s hook default.
    }, 60_000);

    it('is deterministic: the audio, the labels and the beat sidecar repeat exactly', () => {
        expect(Buffer.from(again.pcm!.buffer).equals(Buffer.from(mix.pcm!.buffer))).toBe(true);
        expect(writeBassSidecar(again.bass)).toBe(writeBassSidecar(mix.bass));
        expect(again.beats).toEqual(mix.beats);
    });

    it('stays under the limiter ceiling and is not silent', () => {
        let peak = 0;
        for (const sample of mix.pcm!) peak = Math.max(peak, Math.abs(sample));
        expect(peak).toBeLessThanOrEqual(mix.recipe.master.ceiling);
        expect(peak).toBeGreaterThan(0.5);
        expect(mix.pcm!.length).toBe(mix.stems.kick.length);
    });

    it('labels a valid .bass.json whose hash is the recipe hash', () => {
        const parsed = parseBassSidecar(writeBassSidecar(mix.bass));
        expect(parsed.recipeHash).toBe(recipeHash(mix.recipe));
        expect(parsed.source).toBe('generated');
        expect(parsed.genre).toBe('house-techno');
        expect(parsed.split).toBe('heldout');
        expect(parsed.bpm).toBe(mix.recipe.bpm);
    });

    it('labels every kick as audible and none inside a kick-absent span', () => {
        const { kicks, kickAbsentSpans } = mix.bass;
        expect(kicks.length).toBeGreaterThan(10);
        for (const kick of kicks) {
            expect(peakIn(mix.stems.kick, kick, kick + 0.15)).toBeGreaterThanOrEqual(KICK_AUDIBLE);
            for (const [start, end] of kickAbsentSpans) expect(kick >= start && kick < end).toBe(false);
        }
        // The breakdown and the build have no kick.
        const breakdown = mix.bass.sectionSpans.find((span) => span.kind === 'breakdown')!;
        const build = mix.bass.sectionSpans.find((span) => span.kind === 'build')!;
        expect(kickAbsentSpans.some(([start, end]) => start <= breakdown.start + 0.6 && end >= build.end - 0.01)).toBe(
            true,
        );
        for (const [start, end] of kickAbsentSpans)
            expect(peakIn(mix.stems.kick, start, end)).toBeLessThan(KICK_AUDIBLE);
    });

    it('has bass-absent spans with no bass and notes only where the bass sounds', () => {
        const { notes, bassAbsentSpans } = mix.bass;
        expect(notes.length).toBeGreaterThan(10);
        // The kick plays alone at the start of the groove: the first span reaches the first note.
        expect(bassAbsentSpans[0][0]).toBe(0);
        expect(bassAbsentSpans[0][1]).toBeLessThanOrEqual(notes[0].t + 0.01);
        for (const [start, end] of bassAbsentSpans) {
            expect(peakIn(mix.stems.bass, start, end)).toBeLessThan(BASS_AUDIBLE);
        }
        for (const note of notes) {
            expect(note.hz).toBeGreaterThan(25);
            expect(note.hz).toBeLessThan(140);
            for (const [start, end] of bassAbsentSpans) expect(note.t >= start && note.t < end).toBe(false);
        }
        expect(notes.map((note) => note.t)).toEqual([...notes.map((note) => note.t)].sort((a, b) => a - b));
    });

    it('cuts the outgoing deck so the bass thins out inside a crossfade', () => {
        // Deck A fades out over bars 4 to 6 of the short house mix: its lows go before the swap, so the bass is quieter
        // there than in the steady groove before it.
        const beat = 60 / mix.recipe.bpm;
        const start = 0.5 + 4 * 4 * beat;
        const end = 0.5 + 6 * 4 * beat;
        const steady = peakIn(mix.stems.bass, start - 3, start);
        const inside = peakIn(mix.stems.bass, start + (end - start) * 0.5, start + (end - start) * 0.7);
        expect(inside).toBeLessThan(steady / 4);
    });

    it('covers the audio with contiguous sections in arc order', () => {
        const spans = mix.bass.sectionSpans;
        expect(spans.map((span) => span.kind)).toEqual(['groove', 'breakdown', 'build', 'drop']);
        expect(spans[0].start).toBe(0);
        for (let i = 1; i < spans.length; i++) expect(spans[i].start).toBe(spans[i - 1].end);
        expect(spans[3].end).toBeCloseTo(mix.seconds, 5);
        expect(mix.seconds).toBeLessThanOrEqual(40);
    });

    it('has an envelope of the bass stem, scaled to its own peak', () => {
        const { hopS, values } = mix.bass.envelope!;
        expect(hopS).toBe(ENVELOPE_HOP_S);
        expect(values.length).toBe(Math.floor(mix.stems.bass.length / Math.round(hopS * SAMPLE_RATE)));
        expect(Math.max(...values)).toBe(1);
        expect(Math.min(...values)).toBe(0);
        // Rounded to 4 decimals.
        expect(values.every((value) => Math.round(value * 1e4) / 1e4 === value)).toBe(true);
        // Silent where the bass is absent.
        const [start, end] = mix.bass.bassAbsentSpans[0];
        expect(Math.max(...values.slice(0, Math.floor((end - start) / hopS)))).toBeLessThan(0.1);
    });

    it('writes a beat sidecar the alignment evaluation reads', () => {
        const parsed = parseBeatSidecar(JSON.stringify(mix.beats));
        expect(parsed.source).toBe('synthetic');
        expect(parsed.tempo).toBe(mix.recipe.bpm);
        expect(parsed.onsets?.kick).toEqual(mix.bass.kicks);
        expect(parsed.beats[0]).toBe(0.5);
        expect(parsed.onsets?.snare.length).toBeGreaterThan(5);
        expect(parsed.onsets?.highs.length).toBeGreaterThan(5);
    });
});

describe('the other genres and the variants', () => {
    it('the +6 dB variant boosts the non-bass layers and leaves the bass stem and its labels alone', () => {
        const base = recipeNamed('bass-trap-heldout-short');
        const quiet = renderBassMix(base, { master: false });
        const loud = renderBassMix(withLoudBoost(base), { master: false });
        expect(quiet.pcm).toBeNull();
        expect(Buffer.from(loud.stems.bass.buffer).equals(Buffer.from(quiet.stems.bass.buffer))).toBe(true);
        expect(Buffer.from(loud.stems.kick.buffer).equals(Buffer.from(quiet.stems.kick.buffer))).toBe(true);
        const ratio = peakIn(loud.stems.rest, 0, quiet.seconds) / peakIn(quiet.stems.rest, 0, quiet.seconds);
        expect(ratio).toBeCloseTo(10 ** (6 / 20), 3);
        expect({ ...loud.bass, recipeHash: '' }).toEqual({ ...quiet.bass, recipeHash: '' });
        expect(loud.bass.recipeHash).not.toBe(quiet.bass.recipeHash);
    });

    it('the half-time trap mix has 808 notes under its kicks and a bass-absent intro', () => {
        const mix = renderBassMix(recipeNamed('bass-trap-heldout-short'), { master: false });
        expect(mix.bass.genre).toBe('hiphop-trap');
        expect(mix.bass.bpm).toBe(70);
        const noteTimes = new Set(mix.bass.notes.map((note) => note.t));
        expect(mix.bass.kicks.some((kick) => noteTimes.has(kick))).toBe(true);
        expect(mix.bass.bassAbsentSpans.length).toBeGreaterThanOrEqual(2);
    });
});
