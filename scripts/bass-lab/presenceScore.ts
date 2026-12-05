// The pure half of the presence report (`scripts/bass-lab/presence.ts`): scoring a presence series against the bass-absent
// spans of a tapped `.bass.json`. Dev only. Bass-present time is everything after the warm-up that is not inside an absent
// span. The weight is the one consumers use, presenceWeight(presence) = min(1, presence / BASS_PRESENCE_FULL).

import { presenceWeight } from '../../app/features/rhythm/bass/bassPresence';
import type { Span } from '../ground-truth/bassSidecarTypes';

// Seconds at the start left out of both shares: the long reference has not settled yet.
export const PRESENCE_WARMUP_S = 3;
// A present tick counts as served at this weight or more, an absent one as quiet under the second.
export const PRESENT_WEIGHT_MIN = 0.8;
export const ABSENT_WEIGHT_MAX = 0.2;

export interface PresenceScore {
    // Seconds of bass-present and bass-absent time scored.
    presentSeconds: number;
    absentSeconds: number;
    // Share of present time at weight >= PRESENT_WEIGHT_MIN, and of absent time at weight < ABSENT_WEIGHT_MAX; null when
    // there is no such time.
    presentServed: number | null;
    absentQuiet: number | null;
}

export function isAbsent(spans: readonly Span[], time: number): boolean {
    return spans.some(([start, end]) => time >= start && time < end);
}

// `presence[i]` is the presence at time i / hz.
export function scorePresence(
    presence: ArrayLike<number>,
    hz: number,
    absentSpans: readonly Span[],
    warmupS = PRESENCE_WARMUP_S,
): PresenceScore {
    let present = 0;
    let presentServed = 0;
    let absent = 0;
    let absentQuiet = 0;
    for (let i = 0; i < presence.length; i++) {
        const time = i / hz;
        if (time < warmupS) continue;
        const weight = presenceWeight(presence[i]);
        if (isAbsent(absentSpans, time)) {
            absent++;
            if (weight < ABSENT_WEIGHT_MAX) absentQuiet++;
        } else {
            present++;
            if (weight >= PRESENT_WEIGHT_MIN) presentServed++;
        }
    }
    return {
        presentSeconds: present / hz,
        absentSeconds: absent / hz,
        presentServed: present === 0 ? null : presentServed / present,
        absentQuiet: absent === 0 ? null : absentQuiet / absent,
    };
}

// The mean presence over each window of `windowS` seconds with the share of it that is bass-present, for finding stretches
// where the presence disagrees with the labels.
export interface PresenceWindow {
    start: number;
    meanPresence: number;
    presentShare: number;
}

export function presenceWindows(
    presence: ArrayLike<number>,
    hz: number,
    absentSpans: readonly Span[],
    windowS: number,
): PresenceWindow[] {
    const size = Math.max(1, Math.round(windowS * hz));
    const out: PresenceWindow[] = [];
    for (let from = 0; from + size <= presence.length; from += size) {
        let sum = 0;
        let present = 0;
        for (let i = from; i < from + size; i++) {
            sum += presence[i];
            if (!isAbsent(absentSpans, i / hz)) present++;
        }
        out.push({ start: from / hz, meanPresence: sum / size, presentShare: present / size });
    }
    return out;
}
