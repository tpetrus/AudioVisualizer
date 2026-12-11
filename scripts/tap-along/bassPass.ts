// Turns the recorded key presses of one bass-labelling run into the pass the merge applies. Pure. Not part of the app
// bundle.
//
// Keys: kick and bass modes use Space. Span mode uses k (kick-absent span on/off), b (bass-absent span on/off) and 1..4
// (start a groove, breakdown, build or drop section).

import type { SectionKind } from '../ground-truth/bassSidecarTypes';
import type { BassPass } from './bassMerge';
import { inRange, sectionsFromStarts, spansFromToggles, type Range, type SectionStart } from './bassSpans';
import { estimateHz, snapTaps } from './lowBand';
import { applyOffset, cleanTaps } from './taps';

export interface KeyEvent {
    key: string;
    // Playback position in seconds when the key went down, before the tapper's offset is removed.
    t: number;
}

export const SECTION_KEYS: Record<string, SectionKind> = {
    '1': 'groove',
    '2': 'breakdown',
    '3': 'build',
    '4': 'drop',
};

export interface PassInput {
    mode: 'kick' | 'bass' | 'span';
    events: readonly KeyEvent[];
    offsetMs: number;
    range: Range;
    // Kick mode with --snap: the track's low-band onsets and how far a tap may move.
    snap?: { onsets: readonly number[]; windowSeconds: number };
    // Bass mode: the low-passed mono track, to estimate each note's pitch from.
    pitch?: { low: Float32Array; sampleRate: number };
}

export interface PassResult {
    pass: BassPass;
    // Lines to tell the tapper: counts of what was kept, snapped or skipped.
    messages: string[];
}

const timesOf = (events: readonly KeyEvent[], key: string, offsetMs: number): number[] =>
    applyOffset(
        events.filter((event) => event.key === key).map((event) => event.t),
        offsetMs,
    );

export function buildPass(input: PassInput): PassResult {
    const { mode, events, offsetMs, range } = input;
    if (mode === 'span') {
        const sectionStarts: SectionStart[] = Object.entries(SECTION_KEYS).flatMap(([key, kind]) =>
            timesOf(events, key, offsetMs).map((t) => ({ t, kind })),
        );
        const kickAbsentSpans = spansFromToggles(timesOf(events, 'k', offsetMs), range);
        const bassAbsentSpans = spansFromToggles(timesOf(events, 'b', offsetMs), range);
        const sectionSpans = sectionsFromStarts(sectionStarts, range);
        return {
            pass: { mode, kickAbsentSpans, bassAbsentSpans, sectionSpans },
            messages: [
                `${kickAbsentSpans.length} kick-absent spans, ${bassAbsentSpans.length} bass-absent spans, ` +
                    `${sectionSpans.length} sections.`,
            ],
        };
    }
    const spaces = cleanTaps(events.filter((event) => event.key === 'space').map((event) => event.t));
    const times = applyOffset(spaces, offsetMs).filter((time) => inRange(time, range));
    if (mode === 'kick') {
        if (!input.snap) return { pass: { mode, kicks: times }, messages: [`${times.length} kicks.`] };
        const { times: kicks, snapped } = snapTaps(times, input.snap.onsets, input.snap.windowSeconds);
        return {
            pass: { mode, kicks },
            messages: [`${kicks.length} kicks; ${snapped} of ${times.length} taps snapped to a low-band onset.`],
        };
    }
    // Bass notes need a pitch above 0 (contract C2), so a note whose pitch cannot be estimated is skipped.
    const { pitch } = input;
    if (!pitch) return { pass: { mode, notes: [] }, messages: ['No audio to estimate pitch from: no notes written.'] };
    const notes = times.flatMap((t) => {
        const hz = estimateHz(pitch.low, pitch.sampleRate, t);
        return hz === undefined ? [] : [{ t, hz }];
    });
    return {
        pass: { mode, notes },
        messages: [`${notes.length} notes with a pitch; ${times.length - notes.length} skipped (no clear pitch).`],
    };
}
