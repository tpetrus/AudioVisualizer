// Builds the tapped `.bass.json` from one pass of taps and merges it into an existing file. Pure. The byte-stable writer
// and the validator are S2's (scripts/ground-truth/bassSidecar.ts). Not part of the app bundle.

import { parseBassSidecar, writeBassSidecar } from '../ground-truth/bassSidecar';
import {
    BASS_SIDECAR_VERSION,
    type BassGenre,
    type BassNote,
    type BassSidecar,
    type SectionSpan,
    type Span,
} from '../ground-truth/bassSidecarTypes';
import {
    replaceKicksInRange,
    replaceNotesInRange,
    replaceSectionsInRange,
    replaceSpansInRange,
    type Range,
} from './bassSpans';

// `<track without extension>.bass.json`.
export function bassSidecarName(track: string): string {
    const name = track.replace(/^.*[\\/]/, '');
    const dot = name.lastIndexOf('.');
    return `${dot > 0 ? name.slice(0, dot) : name}.bass.json`;
}

// What one pass tapped. Only the field family of its mode is replaced; the rest of an existing file stays.
export type BassPass =
    | { mode: 'kick'; kicks: number[] }
    | { mode: 'bass'; notes: BassNote[] }
    | { mode: 'span'; kickAbsentSpans: Span[]; bassAbsentSpans: Span[]; sectionSpans: SectionSpan[] };

export interface MergeInput {
    existing: BassSidecar | undefined;
    pass: BassPass;
    range: Range;
    genre: BassGenre | undefined;
    bpm: number | undefined;
}

// The first usable tempo, in the order the caller lists them: --bpm, the track's .bpm, the .beats.json tempo, the one
// already in the .bass.json.
export function pickBpm(...candidates: (number | undefined)[]): number | undefined {
    return candidates.find((value) => value !== undefined && Number.isFinite(value) && value > 0);
}

export function mergeBassPass(input: MergeInput): BassSidecar {
    const { existing, pass, range } = input;
    if (existing && existing.source !== 'tapped') {
        throw new Error(`The existing .bass.json is a ${existing.source} label; tapping would corrupt it.`);
    }
    const genre = input.genre ?? existing?.genre;
    if (genre === undefined) throw new Error('--genre is required: there is no .bass.json to take it from.');
    const bpm = pickBpm(input.bpm, existing?.bpm);
    if (bpm === undefined) throw new Error('No tempo: pass --bpm, or put a .bpm or .beats.json beside the track.');
    const merged: BassSidecar = {
        version: BASS_SIDECAR_VERSION,
        source: 'tapped',
        split: 'real',
        genre,
        bpm,
        kicks: existing?.kicks ?? [],
        notes: existing?.notes ?? [],
        kickAbsentSpans: existing?.kickAbsentSpans ?? [],
        bassAbsentSpans: existing?.bassAbsentSpans ?? [],
        sectionSpans: existing?.sectionSpans ?? [],
    };
    if (pass.mode === 'kick') {
        merged.kicks = replaceKicksInRange(merged.kicks, pass.kicks, range);
    } else if (pass.mode === 'bass') {
        merged.notes = replaceNotesInRange(merged.notes, pass.notes, range);
    } else {
        merged.kickAbsentSpans = replaceSpansInRange(merged.kickAbsentSpans, pass.kickAbsentSpans, range);
        merged.bassAbsentSpans = replaceSpansInRange(merged.bassAbsentSpans, pass.bassAbsentSpans, range);
        merged.sectionSpans = replaceSectionsInRange(merged.sectionSpans, pass.sectionSpans, range);
    }
    return merged;
}

// The file text, written by the byte-stable writer and read back through the validator before it is returned, so
// nothing invalid reaches the disk.
export function renderBassSidecar(sidecar: BassSidecar): string {
    const text = writeBassSidecar(sidecar);
    try {
        parseBassSidecar(text);
    } catch (error) {
        throw new Error(
            `The labels are not a valid .bass.json: ${error instanceof Error ? error.message : String(error)}`,
        );
    }
    return text;
}
