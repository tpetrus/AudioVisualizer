import type { BeatSidecar } from '../../../app/features/rhythm/eval/evalTypes';
import { createRandom } from '../../../app/features/rhythm/testSignals';
import {
    BASS_SIDECAR_VERSION,
    type BassNote,
    type BassSidecar,
    type SectionKind,
    type Span,
} from '../bassSidecarTypes';
import { roundTime } from '../bassSidecar';
import { FIRST_BEAT_SECONDS, GROUND_TRUTH_SAMPLE_RATE } from '../render';
import { applyDuck, crossfadeGains, glueCompress, incomingLowCutHz, limit, outgoingLowCutHz, sweepFilter } from './dsp';
import { recipeHash, SCALE_SEMITONES, type BassHitSpec, type CorpusRecipe } from './recipes';
import { render808, renderHat, renderKick, renderLead, renderPad, renderRiser, renderSnare, renderSub } from './voices';

// The mix stage of the bass corpus (decision D26): schedules the layers of a recipe on its breakdown-build-drop arc,
// renders them per voice into stems, runs them through two beat-matched decks with DJ crossfades, a resonant filter
// sweep and sidechain ducking, masters the sum, and derives the labels from the stems. Pure and deterministic: noise
// comes from seeded generators, the arrangement is data, and the caller does the file I/O. Not part of the app bundle.

export const SAMPLE_RATE = GROUND_TRUTH_SAMPLE_RATE;
// The envelope's hop, 10 ms, which is a whole number of samples at 44.1 kHz.
export const ENVELOPE_HOP_S = 0.01;
const HOP_SAMPLES = Math.round(ENVELOPE_HOP_S * SAMPLE_RATE);
// Seconds of ring-out after the last bar, so the final notes decay naturally.
const TAIL_SECONDS = 1;
// A kick or a bass note is audible, and so labelled, when its stem peaks at or above this after the deck gain, the low
// cut and the ducking (about -28 dBFS and -34 dBFS). Below it the label stays out and the moment counts as absent.
export const KICK_AUDIBLE = 0.04;
export const BASS_AUDIBLE = 0.02;
// An absent span is at least this many beats long: a gap between two kicks of a sparse pattern is not an absence.
const MIN_ABSENT_BEATS = 3;
// How long after its onset a hit's own stem is measured for audibility.
const AUDIBLE_WINDOW_S = 0.15;
// Onsets of the snare and hi-hat go into the .beats.json when the deck that plays them is at least this loud.
const ONSET_MIN_DECK_GAIN = 0.25;

export interface Stems {
    // Each is the sum of its layers after the deck gains, the low cuts and the ducking, before the mastering.
    kick: Float32Array;
    bass: Float32Array;
    rest: Float32Array;
}

export interface BassMix {
    recipe: CorpusRecipe;
    seconds: number;
    stems: Stems;
    // The mastered mix; null when it was not asked for.
    pcm: Float32Array | null;
    bass: BassSidecar;
    beats: BeatSidecar;
}

interface Timeline {
    beatSeconds: number;
    barSeconds: number;
    totalBars: number;
    seconds: number;
    // Section of each bar, with its index inside the section and the section's length.
    bars: { kind: SectionKind; index: number; length: number }[];
    crossfades: { start: number; end: number; from: 0 | 1 }[];
}

function buildTimeline(recipe: CorpusRecipe): Timeline {
    const beatSeconds = 60 / recipe.bpm;
    const barSeconds = 4 * beatSeconds;
    const bars: Timeline['bars'] = [];
    for (const section of recipe.sections) {
        for (let index = 0; index < section.bars; index++)
            bars.push({ kind: section.kind, index, length: section.bars });
    }
    const crossfades = recipe.crossfades.map((crossfade, i) => ({
        start: FIRST_BEAT_SECONDS + crossfade.startBar * barSeconds,
        end: FIRST_BEAT_SECONDS + (crossfade.startBar + crossfade.bars) * barSeconds,
        from: (i % 2) as 0 | 1,
    }));
    return {
        beatSeconds,
        barSeconds,
        totalBars: bars.length,
        seconds: FIRST_BEAT_SECONDS + bars.length * barSeconds + TAIL_SECONDS,
        bars,
        crossfades,
    };
}

// The gain of both decks at `time`: deck A is on at the start, each crossfade hands over to the other deck.
export function deckGains(crossfades: readonly { start: number; end: number }[], time: number): [number, number] {
    let current = 0;
    for (const { start, end } of crossfades) {
        if (time >= end) {
            current = 1 - current;
            continue;
        }
        if (time > start) {
            const { outgoing, incoming } = crossfadeGains(time, start, end);
            return current === 0 ? [outgoing, incoming] : [incoming, outgoing];
        }
        break;
    }
    return current === 0 ? [1, 0] : [0, 1];
}

const midiHz = (root: number, semitones: number): number => Math.round(root * 2 ** (semitones / 12) * 100) / 100;

// The audio of one bass note: the hit's Hz and which voice plays it.
interface ScheduledNote {
    time: number;
    hz: number;
    spec: BassHitSpec;
}

interface Scheduled {
    kicks: number[];
    notes: ScheduledNote[];
    snares: { time: number; level: number }[];
    hats: { time: number; level: number }[];
    pads: { time: number; chord: number[]; level: number }[];
    leads: { time: number; hz: number; level: number }[];
}

// The hits of one deck, bar by bar, for the bars the deck is audible in.
function scheduleDeck(recipe: CorpusRecipe, timeline: Timeline, deck: 0 | 1): Scheduled {
    const scheduled: Scheduled = { kicks: [], notes: [], snares: [], hats: [], pads: [], leads: [] };
    const spec = recipe.decks[deck];
    for (let bar = 0; bar < timeline.totalBars; bar++) {
        const barStart = FIRST_BEAT_SECONDS + bar * timeline.barSeconds;
        const first = deckGains(timeline.crossfades, barStart)[deck];
        const last = deckGains(timeline.crossfades, barStart + timeline.barSeconds - 1e-6)[deck];
        // A bar is rendered when the deck is on at any point of it.
        if (first === 0 && last === 0) continue;
        const { kind, index, length } = timeline.bars[bar];
        const random = createRandom(recipe.seed + deck * 100000 + bar);
        const at = (beat: number): number => barStart + beat * timeline.beatSeconds;
        const playing = kind === 'groove' || kind === 'drop';

        if (playing) for (const beat of recipe.pattern.kicks) scheduled.kicks.push(at(beat));
        if (playing && (kind === 'drop' || index >= recipe.bassEntersBar)) {
            // A bar sometimes moves up a fourth, so the bassline is not one repeated figure.
            const shift = random() < 0.25 ? 5 : 0;
            const root = spec.rootsHz[bar % spec.rootsHz.length];
            for (const hit of recipe.pattern.bass) {
                const hz = midiHz(root, SCALE_SEMITONES[hit.step % SCALE_SEMITONES.length] + shift);
                scheduled.notes.push({ time: at(hit.beat), hz, spec: hit });
            }
        }
        if (playing) {
            for (const beat of recipe.pattern.snares) scheduled.snares.push({ time: at(beat), level: 1 });
            for (const beat of spec.hats ?? recipe.pattern.hats) {
                scheduled.hats.push({ time: at(beat), level: 0.8 + 0.4 * random() });
            }
        } else if (kind === 'build') {
            // The snare roll doubles its density every quarter of the build: a hit every beat up to every 32nd note.
            const perBeat = [1, 2, 4, 8][Math.min(3, Math.floor((index * 4) / length))];
            const level = 0.4 + (0.6 * (index + 1)) / length;
            for (let k = 0; k < 4 * perBeat; k++) scheduled.snares.push({ time: at(k / perBeat), level });
        }
        // The pad holds a chord on the bar's root two octaves up, softer under the groove than in the breakdown.
        const root = spec.rootsHz[bar % spec.rootsHz.length] * 4;
        scheduled.pads.push({
            time: barStart,
            chord: [root, root * 2 ** (3 / 12), root * 2 ** (7 / 12)],
            level: kind === 'groove' ? 0.5 : 1,
        });
        if (kind === 'breakdown' || kind === 'drop') {
            for (let beat = 0; beat < 4; beat++) {
                const step = SCALE_SEMITONES[Math.floor(random() * 5)];
                scheduled.leads.push({
                    time: at(beat),
                    hz: midiHz(220, 12 + step),
                    level: kind === 'drop' ? 1.4 : 1,
                });
            }
        }
    }
    return scheduled;
}

const add = (target: Float32Array, voice: Float32Array, time: number, level: number): void => {
    const start = Math.round(time * SAMPLE_RATE);
    for (let i = 0; i < voice.length && start + i < target.length; i++) target[start + i] += level * voice[i];
};

const peakBetween = (signal: Float32Array, from: number, to: number): number => {
    let peak = 0;
    const end = Math.min(signal.length, Math.round(to * SAMPLE_RATE));
    for (let i = Math.max(0, Math.round(from * SAMPLE_RATE)); i < end; i++) peak = Math.max(peak, Math.abs(signal[i]));
    return peak;
};

// Applies a deck's gain and, around a crossfade it takes part in, its low cut (the EQ swap) to one rendered layer.
function applyDeckMix(signal: Float32Array, timeline: Timeline, deck: 0 | 1): void {
    for (const { start, end, from } of timeline.crossfades) {
        const outgoing = from === deck;
        const hz = outgoing ? outgoingLowCutHz : incomingLowCutHz;
        const first = Math.round(start * SAMPLE_RATE);
        const last = Math.round(end * SAMPLE_RATE);
        // Two cascaded sections cut 24 dB per octave, steep enough that the cut deck's bass is gone, not just thinned.
        for (let pass = 0; pass < 2; pass++) {
            sweepFilter(
                signal,
                'highpass',
                (time) => Math.max(20, hz(time, start, end)),
                0.707,
                SAMPLE_RATE,
                first,
                last,
            );
        }
    }
    // Away from a crossfade the gain is constant, so only the stretches inside one need the curve. The boundaries run
    // 0, start 1, end 1, start 2, end 2, ..., the end of the signal, so the odd-numbered stretches are crossfades.
    const bounds = [0];
    for (const { start, end } of timeline.crossfades) {
        bounds.push(Math.round(start * SAMPLE_RATE), Math.round(end * SAMPLE_RATE));
    }
    bounds.push(signal.length);
    for (let stretch = 0; stretch + 1 < bounds.length; stretch++) {
        const from = Math.min(bounds[stretch], signal.length);
        const to = Math.min(bounds[stretch + 1], signal.length);
        if (stretch % 2 === 1) {
            for (let i = from; i < to; i++) signal[i] *= deckGains(timeline.crossfades, i / SAMPLE_RATE)[deck];
        } else {
            const gain = deckGains(timeline.crossfades, (from + to) / 2 / SAMPLE_RATE)[deck];
            if (gain !== 1) for (let i = from; i < to; i++) signal[i] *= gain;
        }
    }
}

// Runs of frames that are not audible, as spans, keeping those at least `minSeconds` long.
function absentSpans(signal: Float32Array, threshold: number, minSeconds: number, seconds: number): Span[] {
    const frames = Math.floor(signal.length / HOP_SAMPLES);
    const spans: Span[] = [];
    let runStart = -1;
    for (let frame = 0; frame <= frames; frame++) {
        let peak = threshold;
        if (frame < frames) {
            peak = 0;
            for (let i = frame * HOP_SAMPLES; i < (frame + 1) * HOP_SAMPLES; i++)
                peak = Math.max(peak, Math.abs(signal[i]));
        }
        const absent = frame < frames && peak < threshold;
        if (absent && runStart < 0) runStart = frame;
        if (!absent && runStart >= 0) {
            const start = runStart * ENVELOPE_HOP_S;
            // The last run reaches the end of the audio.
            const end = frame === frames ? seconds : frame * ENVELOPE_HOP_S;
            if (end - start >= minSeconds) spans.push([roundTime(start), roundTime(end)]);
            runStart = -1;
        }
    }
    return spans;
}

// RMS of each hop of the bass stem, scaled so the loudest hop is 1, rounded to 4 decimals.
function envelopeOf(bass: Float32Array): number[] {
    const frames = Math.floor(bass.length / HOP_SAMPLES);
    const rms = new Array<number>(frames);
    let peak = 0;
    for (let frame = 0; frame < frames; frame++) {
        let sum = 0;
        for (let i = frame * HOP_SAMPLES; i < (frame + 1) * HOP_SAMPLES; i++) sum += bass[i] * bass[i];
        rms[frame] = Math.sqrt(sum / HOP_SAMPLES);
        peak = Math.max(peak, rms[frame]);
    }
    return rms.map((value) => (peak > 0 ? Math.round((value / peak) * 1e4) / 1e4 : 0));
}

const fromDb = (db: number): number => 10 ** (db / 20);

export interface RenderOptions {
    // Also run the mastering chain and return the mixed audio. Labels do not depend on it.
    master: boolean;
}

// Renders a recipe: the stems, the labels (`.bass.json`) and the beat sidecar, and the mastered audio when asked.
export function renderBassMix(recipe: CorpusRecipe, options: RenderOptions = { master: true }): BassMix {
    const timeline = buildTimeline(recipe);
    const length = Math.round(timeline.seconds * SAMPLE_RATE);
    const kick = new Float32Array(length);
    const bass = new Float32Array(length);
    const drums = new Float32Array(length);
    const tonal = new Float32Array(length);
    const scratch = new Float32Array(length);
    const kickVoice = renderKick(recipe.synth, SAMPLE_RATE);
    const levels = recipe.levels;

    const kickOnsets: number[] = [];
    const notes: BassNote[] = [];
    const snareOnsets: number[] = [];
    const hatOnsets: number[] = [];
    const duckOnsets = new Set<number>();

    for (const deck of [0, 1] as const) {
        const scheduled = scheduleDeck(recipe, timeline, deck);
        if (scheduled.kicks.length + scheduled.notes.length + scheduled.pads.length === 0) continue;

        // Kick: rendered, mixed through the deck, then each hit judged on the audible signal.
        scratch.fill(0);
        for (const time of scheduled.kicks) add(scratch, kickVoice, time, levels.kick);
        applyDeckMix(scratch, timeline, deck);
        for (const time of scheduled.kicks) {
            if (deckGains(timeline.crossfades, time)[deck] > 0) duckOnsets.add(roundTime(time));
            if (peakBetween(scratch, time, time + AUDIBLE_WINDOW_S) >= KICK_AUDIBLE) kickOnsets.push(roundTime(time));
        }
        for (let i = 0; i < length; i++) kick[i] += scratch[i];

        // Bass: each note judged on its own deck's signal, so a cut deck's notes are not credited to the other.
        scratch.fill(0);
        for (const note of scheduled.notes) {
            const seconds = note.spec.lengthBeats * timeline.beatSeconds;
            const voice =
                note.spec.voice === '808'
                    ? render808(note.hz, seconds, recipe.synth, SAMPLE_RATE)
                    : renderSub(note.hz, seconds, recipe.synth, SAMPLE_RATE);
            add(scratch, voice, note.time, levels.bass);
        }
        applyDeckMix(scratch, timeline, deck);
        for (const note of scheduled.notes) {
            if (peakBetween(scratch, note.time, note.time + AUDIBLE_WINDOW_S) >= BASS_AUDIBLE) {
                notes.push({ t: roundTime(note.time), hz: note.hz });
            }
        }
        for (let i = 0; i < length; i++) bass[i] += scratch[i];

        // Snares and hi-hats.
        scratch.fill(0);
        for (const hit of scheduled.snares) {
            add(
                scratch,
                renderSnare(createRandom(recipe.seed + Math.round(hit.time * 1000)), SAMPLE_RATE),
                hit.time,
                levels.snare * hit.level,
            );
        }
        for (const hit of scheduled.hats) {
            add(
                scratch,
                renderHat(createRandom(recipe.seed + 5 + Math.round(hit.time * 1000)), SAMPLE_RATE),
                hit.time,
                levels.hats * hit.level,
            );
        }
        applyDeckMix(scratch, timeline, deck);
        for (let i = 0; i < length; i++) drums[i] += scratch[i];
        for (const hit of scheduled.snares) {
            if (deckGains(timeline.crossfades, hit.time)[deck] >= ONSET_MIN_DECK_GAIN)
                snareOnsets.push(roundTime(hit.time));
        }
        for (const hit of scheduled.hats) {
            if (deckGains(timeline.crossfades, hit.time)[deck] >= ONSET_MIN_DECK_GAIN)
                hatOnsets.push(roundTime(hit.time));
        }

        // Pads and the vocal-like lead.
        scratch.fill(0);
        for (const pad of scheduled.pads) {
            const voice = renderPad(pad.chord, 4, timeline.beatSeconds, createRandom(recipe.seed), SAMPLE_RATE);
            add(scratch, voice, pad.time, levels.pad * pad.level);
        }
        for (const lead of scheduled.leads) {
            const voice = renderLead(lead.hz, 1.1, timeline.beatSeconds, createRandom(recipe.seed), SAMPLE_RATE);
            add(scratch, voice, lead.time, levels.lead * lead.level);
        }
        applyDeckMix(scratch, timeline, deck);
        for (let i = 0; i < length; i++) tonal[i] += scratch[i];
    }

    // A riser under the build, not tied to a deck.
    let sectionStart = FIRST_BEAT_SECONDS;
    const sections: { kind: SectionKind; start: number; end: number }[] = [];
    for (const section of recipe.sections) {
        const end = sectionStart + section.bars * timeline.barSeconds;
        sections.push({ kind: section.kind, start: sectionStart, end });
        sectionStart = end;
    }
    for (const section of sections.filter((entry) => entry.kind === 'build')) {
        const riser = renderRiser(section.end - section.start, createRandom(recipe.seed + 77), SAMPLE_RATE);
        add(drums, riser, section.start, levels.riser);
    }

    // A resonant low-pass sweep opens over the breakdown and the build on the pad and lead, then the drop is unfiltered.
    const breakdown = sections.find((entry) => entry.kind === 'breakdown');
    const build = sections.find((entry) => entry.kind === 'build');
    if (breakdown && build) {
        const from = breakdown.start;
        const to = build.end;
        sweepFilter(
            tonal,
            'lowpass',
            (time) => 500 * (14000 / 500) ** Math.min(1, Math.max(0, (time - from) / (to - from))),
            4,
            SAMPLE_RATE,
            Math.round(from * SAMPLE_RATE),
            Math.round(to * SAMPLE_RATE),
        );
    }

    // Sidechain: the kick ducks the bass and every other layer.
    const duckTimes = [...duckOnsets].sort((a, b) => a - b);
    applyDuck(bass, duckTimes, recipe.master.duckDepth, recipe.master.duckReleaseS, SAMPLE_RATE);
    applyDuck(drums, duckTimes, recipe.master.duckDepth * 0.5, recipe.master.duckReleaseS, SAMPLE_RATE);
    applyDuck(tonal, duckTimes, recipe.master.duckDepth, recipe.master.duckReleaseS, SAMPLE_RATE);

    // The non-bass layers, with the loud variant's boost.
    const boost = fromDb(recipe.loudBoostDb);
    for (let i = 0; i < length; i++) drums[i] = (drums[i] + tonal[i]) * boost;
    const rest = drums;

    let pcm: Float32Array | null = null;
    if (options.master) {
        pcm = tonal;
        for (let i = 0; i < length; i++) pcm[i] = kick[i] + bass[i] + rest[i];
        glueCompress(pcm, recipe.master.glue, SAMPLE_RATE);
        limit(pcm, recipe.master.ceiling, recipe.master.limiterReleaseS, SAMPLE_RATE);
    }

    const minAbsent = MIN_ABSENT_BEATS * timeline.beatSeconds;
    const kickAbsentSpans = absentSpans(kick, KICK_AUDIBLE, minAbsent, timeline.seconds);
    const bassAbsentSpans = absentSpans(bass, BASS_AUDIBLE, minAbsent, timeline.seconds);
    // A hit whose onset falls inside an absent span is not labelled: the span says nothing sounds there, and a hit that
    // only becomes audible after its onset (a deck's lows coming in) is not an onset a detector can be asked to find.
    const outside = (time: number, spans: Span[]): boolean =>
        !spans.some(([start, end]) => time >= start && time < end);
    notes.sort((a, b) => a.t - b.t || a.hz - b.hz);
    kickOnsets.sort((a, b) => a - b);
    const kicks = kickOnsets.filter(
        (time, i) => (i === 0 || time !== kickOnsets[i - 1]) && outside(time, kickAbsentSpans),
    );
    const heardNotes = notes.filter((note) => outside(note.t, bassAbsentSpans));
    const lastBeat = FIRST_BEAT_SECONDS + timeline.totalBars * timeline.barSeconds;
    const beatTimes: number[] = [];
    for (let beat = 0; FIRST_BEAT_SECONDS + beat * timeline.beatSeconds < lastBeat - 1e-6; beat++) {
        beatTimes.push(roundTime(FIRST_BEAT_SECONDS + beat * timeline.beatSeconds));
    }
    const unique = (times: number[]): number[] => [...new Set(times)].sort((a, b) => a - b);

    const bassSidecar: BassSidecar = {
        version: BASS_SIDECAR_VERSION,
        source: 'generated',
        recipeHash: recipeHash(recipe),
        split: recipe.split,
        genre: recipe.genre,
        bpm: recipe.bpm,
        kicks,
        notes: heardNotes,
        envelope: { hopS: ENVELOPE_HOP_S, values: envelopeOf(bass) },
        kickAbsentSpans,
        bassAbsentSpans,
        sectionSpans: sections.map((section, i) => ({
            // The lead-in belongs to the first section and the tail to the last.
            start: i === 0 ? 0 : roundTime(section.start),
            end: i === sections.length - 1 ? roundTime(timeline.seconds) : roundTime(section.end),
            kind: section.kind,
        })),
    };
    const beatSidecar: BeatSidecar = {
        track: `${recipe.name}.wav`,
        tempo: recipe.bpm,
        beats: beatTimes,
        onsets: {
            kick: kicks,
            bass: unique(heardNotes.map((note) => note.t)),
            snare: unique(snareOnsets),
            highs: unique(hatOnsets),
        },
        source: 'synthetic',
        tapOffsetMs: 0,
    };
    return {
        recipe,
        seconds: timeline.seconds,
        stems: { kick, bass, rest },
        pcm,
        bass: bassSidecar,
        beats: beatSidecar,
    };
}
