import type { SectionSpan } from '../ground-truth/bassSidecarTypes';

// Phase codes as app/features/rhythm/sectionEnergy.ts declares them (0 warm-up, 1 build-up, 2 peak, 3 cool-down), kept
// as plain numbers here so the label mapping stays independent of the tracker it scores.
export type PhaseCode = 0 | 1 | 2 | 3;

export interface PhaseSpan {
    start: number;
    end: number;
    phase: PhaseCode;
}

// Decision D10: build is build-up; drop and groove are peak; a breakdown is warm-up until a drop or groove has been
// seen, and cool-down after. Adjacent spans of one phase are merged, so a drop that the labeller split in two reads as
// one section. The spans are returned in time order whatever the input order.
export function mapSections(spans: readonly SectionSpan[]): PhaseSpan[] {
    const ordered = [...spans].sort((a, b) => a.start - b.start);
    const mapped: PhaseSpan[] = [];
    let seenPeak = false;
    for (const span of ordered) {
        let phase: PhaseCode;
        if (span.kind === 'build') phase = 1;
        else if (span.kind === 'breakdown') phase = seenPeak ? 3 : 0;
        else {
            phase = 2;
            seenPeak = true;
        }
        const last = mapped[mapped.length - 1];
        if (last && last.phase === phase && span.start <= last.end + 1e-6) last.end = Math.max(last.end, span.end);
        else mapped.push({ start: span.start, end: span.end, phase });
    }
    return mapped;
}

// The label at `time`, or -1 outside every labelled span.
export function phaseAt(spans: readonly PhaseSpan[], time: number): PhaseCode | -1 {
    for (const span of spans) {
        if (time >= span.start && time < span.end) return span.phase;
    }
    return -1;
}

// Start times of the labelled drops: a drop-kind span whose predecessor is not a drop or groove, the moment the release
// lands. A groove that follows a drop is the same peak and is not a drop of its own.
export function dropStarts(spans: readonly SectionSpan[]): number[] {
    const ordered = [...spans].sort((a, b) => a.start - b.start);
    const starts: number[] = [];
    for (let i = 0; i < ordered.length; i++) {
        if (ordered[i].kind !== 'drop') continue;
        const before = ordered[i - 1];
        if (before && (before.kind === 'drop' || (before.kind === 'groove' && before.end >= ordered[i].start - 1e-6)))
            continue;
        starts.push(ordered[i].start);
    }
    return starts;
}
