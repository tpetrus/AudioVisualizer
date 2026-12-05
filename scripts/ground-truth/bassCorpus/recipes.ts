import { createHash } from 'node:crypto';
import type { BassGenre, BassSplit, SectionKind } from '../bassSidecarTypes';
import type { GlueConfig } from './dsp';
import type { SynthParams } from './voices';

// The recipes of the bass corpus as data (decision D26): everything a mix is rendered from, so the same recipe always
// gives the same audio and the same labels, and the SHA-256 of its canonical JSON is the label's `recipeHash`. The
// `tuning` and `heldout` splits differ in seed and in synth and mastering parameters (K1). Not part of the app bundle.

export type BassVoiceKind = '808' | 'sub';

// One bass note of a bar's pattern. `step` indexes SCALE_SEMITONES from the bar's root.
export interface BassHitSpec {
    voice: BassVoiceKind;
    beat: number;
    lengthBeats: number;
    step: number;
}

// The hits of one bar of four beats, by position in beats.
export interface BarPattern {
    kicks: number[];
    snares: number[];
    hats: number[];
    bass: BassHitSpec[];
}

// A minor pentatonic scale plus the octave, in semitones.
export const SCALE_SEMITONES = [0, 3, 5, 7, 10, 12] as const;

export interface DeckSpec {
    // The bass root in Hz of each bar, cycling through the list.
    rootsHz: number[];
    // The hi-hat positions this deck plays instead of the pattern's, when it has its own.
    hats?: number[];
}

export interface SectionSpec {
    kind: SectionKind;
    bars: number;
}

// A DJ crossfade between the decks, from the start of `startBar` for `bars` bars. The first one moves from deck A to B,
// the next back to A, and so on.
export interface CrossfadeSpec {
    startBar: number;
    bars: number;
}

export interface MasterParams {
    glue: GlueConfig;
    ceiling: number;
    limiterReleaseS: number;
    // How deep and how long the kick ducks the non-kick layers, as a gain drop (0..1) and a time constant in seconds.
    duckDepth: number;
    duckReleaseS: number;
}

// Linear gain of each layer before the processing, 0..1.
export interface LayerLevels {
    kick: number;
    bass: number;
    snare: number;
    hats: number;
    pad: number;
    lead: number;
    riser: number;
}

export interface CorpusRecipe {
    name: string;
    genre: BassGenre;
    split: Exclude<BassSplit, 'real'>;
    seed: number;
    // The tempo label, in beats per minute.
    bpm: number;
    sections: SectionSpec[];
    // Bars at the start of the first groove with no bass, so the kick plays alone.
    bassEntersBar: number;
    crossfades: CrossfadeSpec[];
    pattern: BarPattern;
    decks: [DeckSpec, DeckSpec];
    synth: SynthParams;
    levels: LayerLevels;
    master: MasterParams;
    // Gain in dB added to the non-bass layers before the mastering: 0 for the base mix, 6 for its loud variant.
    loudBoostDb: number;
}

// Sorted keys and no whitespace, so the same recipe always gives the same text.
function canonical(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
    if (typeof value === 'object' && value !== null) {
        const record = value as Record<string, unknown>;
        const keys = Object.keys(record)
            .filter((key) => record[key] !== undefined)
            .sort();
        return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`;
    }
    return JSON.stringify(value);
}

export const recipeHash = (recipe: CorpusRecipe): string =>
    createHash('sha256').update(canonical(recipe)).digest('hex');

const bassHit = (voice: BassVoiceKind, beat: number, lengthBeats: number, step: number): BassHitSpec => ({
    voice,
    beat,
    lengthBeats,
    step,
});

const sixteenths = (count: number): number[] => Array.from({ length: count }, (_, i) => i / 4);

// What each genre's bar looks like (decision D6): four on the floor with offbeat sub notes; broken two-step kicks with
// long sub notes; half-time with a snare on the third beat and 808 hits; trap with 808 glides on top of the kicks and a
// hi-hat roll at the end of the bar.
export const GENRE_PATTERNS: Record<BassGenre, BarPattern> = {
    'house-techno': {
        kicks: [0, 1, 2, 3],
        snares: [1, 3],
        hats: [0.5, 1.5, 2.5, 3.5],
        bass: [
            bassHit('sub', 0.5, 0.45, 0),
            bassHit('sub', 1.5, 0.45, 0),
            bassHit('sub', 2.5, 0.45, 2),
            bassHit('sub', 3.5, 0.45, 0),
        ],
    },
    'drum-and-bass': {
        kicks: [0, 2.5],
        snares: [1, 3],
        hats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
        bass: [bassHit('sub', 0.75, 1.25, 0), bassHit('sub', 2.75, 1.1, 3)],
    },
    'dubstep-bass': {
        kicks: [0, 2.75],
        snares: [2],
        hats: [0.5, 1, 1.5, 2.5, 3, 3.5],
        bass: [bassHit('808', 0.5, 1.25, 0), bassHit('sub', 1.75, 1.5, 2), bassHit('808', 3.25, 0.75, 0)],
    },
    'hiphop-trap': {
        kicks: [0, 1.75, 2.5],
        snares: [2],
        hats: [...sixteenths(14), 3.5, 3.625, 3.75, 3.875],
        bass: [bassHit('808', 0, 1.7, 0), bassHit('808', 1.75, 0.6, 2), bassHit('808', 2.5, 1.5, 0)],
    },
};

const DEFAULT_LEVELS: LayerLevels = { kick: 1, bass: 1, snare: 0.8, hats: 0.5, pad: 0.45, lead: 0.5, riser: 0.7 };

const TUNING_SYNTH: SynthParams = {
    kickStartHz: 120,
    kickEndHz: 48,
    kickSweepS: 0.03,
    kickDecayS: 0.09,
    kickDrive: 1.5,
    glideSemitones: 7,
    glideS: 0.06,
    decay808S: 0.55,
    drive808: 2,
    detuneCents: 0,
    subAttackS: 0.008,
    subReleaseS: 0.04,
};

// Different kick pitch and decay, a deeper and longer 808 glide with a different tuning, a slower sub.
const HELDOUT_SYNTH: SynthParams = {
    kickStartHz: 95,
    kickEndHz: 56,
    kickSweepS: 0.045,
    kickDecayS: 0.13,
    kickDrive: 3,
    glideSemitones: 12,
    glideS: 0.11,
    decay808S: 0.8,
    drive808: 3.5,
    detuneCents: 35,
    subAttackS: 0.015,
    subReleaseS: 0.07,
};

const TUNING_MASTER: MasterParams = {
    glue: { thresholdDb: -14, ratio: 2, attackS: 0.01, releaseS: 0.12, makeupDb: 2 },
    ceiling: 0.95,
    limiterReleaseS: 0.08,
    duckDepth: 0.55,
    duckReleaseS: 0.12,
};

// Harder glue, a lower ceiling and a deeper, longer duck.
const HELDOUT_MASTER: MasterParams = {
    glue: { thresholdDb: -10, ratio: 3.5, attackS: 0.004, releaseS: 0.2, makeupDb: 4 },
    ceiling: 0.89,
    limiterReleaseS: 0.04,
    duckDepth: 0.7,
    duckReleaseS: 0.18,
};

interface GenreSetup {
    short: string;
    bpm: { tuning: number; heldout: number };
    // Bars of groove, breakdown, build and drop for the full mixes, and for the short held-out one.
    full: { tuning: [number, number, number, number]; heldout: [number, number, number, number] };
    shortBars: [number, number, number, number];
    decks: { tuning: [number[], number[]]; heldout: [number[], number[]] };
    seeds: { tuning: number; heldout: number };
}

// Roots in Hz: E1 41.2, D1 36.71, G1 49, A1 55, C2 65.41, F1 43.65, B0 30.87, F#1 46.25.
const SETUPS: Record<BassGenre, GenreSetup> = {
    'house-techno': {
        short: 'house',
        bpm: { tuning: 126, heldout: 124 },
        full: { tuning: [14, 8, 6, 14], heldout: [12, 8, 8, 14] },
        shortBars: [6, 4, 4, 5],
        decks: {
            tuning: [
                [41.2, 41.2, 36.71, 49],
                [55, 55, 49, 43.65],
            ],
            heldout: [
                [46.25, 46.25, 41.2, 55],
                [36.71, 36.71, 32.7, 43.65],
            ],
        },
        seeds: { tuning: 1101, heldout: 2203 },
    },
    'drum-and-bass': {
        short: 'dnb',
        bpm: { tuning: 174, heldout: 172 },
        full: { tuning: [20, 10, 8, 22], heldout: [24, 8, 8, 20] },
        shortBars: [8, 6, 6, 7],
        decks: {
            tuning: [
                [43.65, 43.65, 41.2, 49],
                [36.71, 36.71, 32.7, 41.2],
            ],
            heldout: [
                [49, 55, 49, 41.2],
                [30.87, 30.87, 36.71, 32.7],
            ],
        },
        seeds: { tuning: 1307, heldout: 2411 },
    },
    'dubstep-bass': {
        short: 'dubstep',
        bpm: { tuning: 140, heldout: 142 },
        full: { tuning: [12, 8, 6, 14], heldout: [10, 8, 8, 14] },
        shortBars: [5, 4, 4, 6],
        decks: {
            tuning: [
                [36.71, 36.71, 43.65, 41.2],
                [49, 49, 55, 43.65],
            ],
            heldout: [
                [32.7, 32.7, 38.89, 36.71],
                [41.2, 46.25, 41.2, 55],
            ],
        },
        seeds: { tuning: 1511, heldout: 2617 },
    },
    'hiphop-trap': {
        short: 'trap',
        bpm: { tuning: 140, heldout: 70 },
        full: { tuning: [12, 6, 6, 16], heldout: [6, 4, 4, 8] },
        shortBars: [3, 2, 2, 3],
        decks: {
            tuning: [
                [41.2, 41.2, 49, 36.71],
                [55, 49, 43.65, 43.65],
            ],
            heldout: [
                [36.71, 43.65, 36.71, 32.7],
                [46.25, 41.2, 46.25, 55],
            ],
        },
        seeds: { tuning: 1709, heldout: 2819 },
    },
};

function crossfadesFor(bars: [number, number, number, number], length: number): CrossfadeSpec[] {
    const [groove, breakdown, build, drop] = bars;
    // One crossfade out of the end of the groove into the other deck, and one back inside the drop.
    const first = { startBar: Math.max(2, groove - length), bars: length };
    const second = { startBar: groove + breakdown + build + Math.floor(drop / 2), bars: length };
    return [first, second];
}

function recipe(
    genre: BassGenre,
    split: 'tuning' | 'heldout',
    bars: [number, number, number, number],
    suffix: string,
    crossfadeBars: number,
): CorpusRecipe {
    const setup = SETUPS[genre];
    const [deckA, deckB] = setup.decks[split];
    const heldout = split === 'heldout';
    const pattern = GENRE_PATTERNS[genre];
    return {
        name: `bass-${setup.short}-${split}${suffix}`,
        genre,
        split,
        seed: setup.seeds[split] + (suffix === '-short' ? 7 : 0),
        bpm: setup.bpm[split],
        sections: [
            { kind: 'groove', bars: bars[0] },
            { kind: 'breakdown', bars: bars[1] },
            { kind: 'build', bars: bars[2] },
            { kind: 'drop', bars: bars[3] },
        ],
        bassEntersBar: suffix === '-short' ? 1 : 4,
        crossfades: crossfadesFor(bars, crossfadeBars),
        pattern,
        decks: [
            { rootsHz: deckA },
            // The second deck plays its own hi-hat figure: sixteenths where deck A has eighths and the other way round.
            { rootsHz: deckB, hats: pattern.hats.length > 8 ? [0.5, 1.5, 2.5, 3.5] : sixteenths(16) },
        ],
        synth: heldout ? HELDOUT_SYNTH : TUNING_SYNTH,
        levels: DEFAULT_LEVELS,
        master: heldout ? HELDOUT_MASTER : TUNING_MASTER,
        loudBoostDb: 0,
    };
}

// The same mix with the non-bass layers 6 dB louder: the loud mixes a bass isolator must still hold up on.
export const withLoudBoost = (base: CorpusRecipe): CorpusRecipe => ({
    ...base,
    name: `${base.name}-loud`,
    loudBoostDb: 6,
});

function allRecipes(): CorpusRecipe[] {
    const recipes: CorpusRecipe[] = [];
    for (const genre of Object.keys(SETUPS) as BassGenre[]) {
        const setup = SETUPS[genre];
        const tuning = recipe(genre, 'tuning', setup.full.tuning, '', 4);
        const heldout = recipe(genre, 'heldout', setup.full.heldout, '', 4);
        const short = recipe(genre, 'heldout', setup.shortBars, '-short', 2);
        recipes.push(tuning, withLoudBoost(tuning), heldout, withLoudBoost(heldout), short);
    }
    return recipes;
}

// Every recipe of the corpus: per genre a tuning mix, a held-out mix, a +6 dB variant of each and a short held-out mix
// (the subset a CI spec can afford).
export const CORPUS_RECIPES: readonly CorpusRecipe[] = allRecipes();

// The short held-out recipes are the ones that fit in a CI run.
export const isShortRecipe = (recipe: CorpusRecipe): boolean => recipe.name.endsWith('-short');
