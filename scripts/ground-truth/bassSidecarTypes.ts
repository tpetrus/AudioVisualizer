// Contract C2 of docs/plans/bass-isolation-r3/contracts.md: the `.bass.json` label file. Frozen by the orchestrator:
// a change is an escalation. The byte-stable writer and the reader live beside it (slice S2); this file is only the
// shape. Not part of the app bundle.

export const BASS_SIDECAR_VERSION = 1;

export const BASS_LABEL_SOURCES = ['generated', 'stems', 'tapped', 'silver'] as const;
export type BassLabelSource = (typeof BASS_LABEL_SOURCES)[number];

export const BASS_SPLITS = ['tuning', 'heldout', 'real'] as const;
export type BassSplit = (typeof BASS_SPLITS)[number];

// Decision D6.
export const BASS_GENRES = ['house-techno', 'drum-and-bass', 'dubstep-bass', 'hiphop-trap'] as const;
export type BassGenre = (typeof BASS_GENRES)[number];

export const SECTION_KINDS = ['groove', 'breakdown', 'build', 'drop'] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

// [start, end] in seconds from the start of the audio, start < end.
export type Span = [number, number];

export interface BassNote {
    // Onset of the note, seconds.
    t: number;
    // Fundamental in Hz.
    hz: number;
}

export interface SectionSpan {
    start: number;
    end: number;
    kind: SectionKind;
}

// Sidecar `<audio file name without extension>.bass.json` next to the audio. All times are seconds from the start of
// the audio, ascending, rounded to microseconds by the writer. Generated labels are exact; tapped and silver ones are
// what the tapper or the model reported.
export interface BassSidecar {
    version: typeof BASS_SIDECAR_VERSION;
    source: BassLabelSource;
    // SHA-256 (hex) of the recipe a generated mix was rendered from; generated only.
    recipeHash?: string;
    // The separation model of a silver label (stretch S11); silver only.
    model?: { name: string; version: string };
    // A silver label that failed its agreement gate: kept in the repository, skipped by the scorecard.
    excluded?: boolean;
    // A silver label's agreement with the tapped excerpt of the same set; silver only.
    agreement?: { kickF70: number; absentIoU: number };
    split: BassSplit;
    genre: BassGenre;
    bpm: number;
    // Kick onsets, seconds.
    kicks: number[];
    // Bassline note onsets with pitch. May be empty on tapped labels (bass-note taps are optional, D25).
    notes: BassNote[];
    // The bass stem's RMS envelope on a fixed hop, linear, 0..1 relative to the stem's own peak. Generated and silver.
    envelope?: { hopS: number; values: number[] };
    // Spans where no kick sounds, and where no bassline sounds (the kick may still play there).
    kickAbsentSpans: Span[];
    bassAbsentSpans: Span[];
    sectionSpans: SectionSpan[];
}
