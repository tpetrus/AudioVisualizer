// Span and time-list maths for the bass labels. Pure, so the rules are testable without a browser. Times are seconds
// from the start of the track. Not part of the app bundle.

import { roundTime } from '../ground-truth/bassSidecar';
import type { BassNote, SectionKind, SectionSpan, Span } from '../ground-truth/bassSidecarTypes';

export interface Range {
    from: number;
    to: number;
}

// Clips each span to the range, drops the empty ones, sorts, and merges any that overlap or touch. Times are rounded to
// microseconds first, as the writer does: a re-run's range end can differ from the saved one by less than that, and the
// sliver it leaves would otherwise be written as a span with start equal to end, which the validator refuses.
export function normalizeSpans(spans: readonly Span[], range: Range): Span[] {
    const clipped = spans
        .map(([start, end]): Span => [roundTime(Math.max(start, range.from)), roundTime(Math.min(end, range.to))])
        .filter(([start, end]) => start < end)
        .sort((a, b) => a[0] - b[0]);
    const merged: Span[] = [];
    for (const [start, end] of clipped) {
        const last = merged[merged.length - 1];
        if (last && start <= last[1]) last[1] = Math.max(last[1], end);
        else merged.push([start, end]);
    }
    return merged;
}

// Key presses toggle a span: the first opens it, the second closes it, and so on. A span still open at the end of the
// excerpt ends there.
export function spansFromToggles(times: readonly number[], range: Range): Span[] {
    const sorted = times.filter((time) => time <= range.to).sort((a, b) => a - b);
    const spans: Span[] = [];
    for (let i = 0; i < sorted.length; i += 2) spans.push([sorted[i], sorted[i + 1] ?? range.to]);
    return normalizeSpans(spans, range);
}

export interface SectionStart {
    t: number;
    kind: SectionKind;
}

// Each section runs from its key press to the next press, or to the end of the excerpt, clipped to the excerpt.
export function sectionsFromStarts(starts: readonly SectionStart[], range: Range): SectionSpan[] {
    const sorted = starts.filter((start) => start.t <= range.to).sort((a, b) => a.t - b.t);
    const sections: SectionSpan[] = [];
    sorted.forEach((start, i) => {
        const from = Math.max(start.t, range.from);
        const to = Math.min(sorted[i + 1]?.t ?? range.to, range.to);
        if (from < to) sections.push({ start: from, end: to, kind: start.kind });
    });
    return sections;
}

const EVERYWHERE: Range = { from: -Infinity, to: Infinity };

// The parts of the existing spans that lie outside the range, with the new spans (already inside it) added. A span that
// straddles a range edge keeps its outside part.
export function replaceSpansInRange(existing: readonly Span[], fresh: readonly Span[], range: Range): Span[] {
    const outside: Span[] = [];
    for (const [start, end] of existing) {
        if (start < range.from) outside.push([start, Math.min(end, range.from)]);
        if (end > range.to) outside.push([Math.max(start, range.to), end]);
    }
    return normalizeSpans([...outside, ...fresh], EVERYWHERE);
}

export function replaceSectionsInRange(
    existing: readonly SectionSpan[],
    fresh: readonly SectionSpan[],
    range: Range,
): SectionSpan[] {
    const outside: SectionSpan[] = [];
    for (const section of existing) {
        if (section.start < range.from) outside.push({ ...section, end: Math.min(section.end, range.from) });
        if (section.end > range.to) outside.push({ ...section, start: Math.max(section.start, range.to) });
    }
    // Rounded like the spans above, so a sub-microsecond leftover is dropped rather than written empty.
    return [...outside, ...fresh]
        .map((s) => ({ ...s, start: roundTime(s.start), end: roundTime(s.end) }))
        .filter((s) => s.start < s.end)
        .sort((a, b) => a.start - b.start);
}

// Kicks outside the range stay, those inside are replaced by the new ones.
export function replaceKicksInRange(existing: readonly number[], fresh: readonly number[], range: Range): number[] {
    const outside = existing.filter((time) => time < range.from || time > range.to);
    return [...outside, ...fresh].sort((a, b) => a - b);
}

export function replaceNotesInRange(
    existing: readonly BassNote[],
    fresh: readonly BassNote[],
    range: Range,
): BassNote[] {
    const outside = existing.filter((note) => note.t < range.from || note.t > range.to);
    return [...outside, ...fresh].sort((a, b) => a.t - b.t);
}

export const inRange = (time: number, range: Range): boolean => time >= range.from && time <= range.to;
