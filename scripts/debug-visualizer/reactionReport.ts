// Pure comparison of what a visualizer did with the music across several recordings of one track (contract C6): the
// bass swell, the section state, the kicks and the rest of the reaction columns. Columns are matched by name with either
// the `bass-ink.` or the `lab.` prefix, so a lab concept can be held against bass-ink. It gives numbers only, no
// verdict. No DOM and no node APIs. Not part of the app bundle.

import type { TelemetryTable } from '../../app/features/audio/devTelemetrySummary';

export type ReactionKind = 'level' | 'state' | 'counter';

export interface ReactionRunStats {
    mean: number; // time-weighted; NaN when the run has no finite value in the common range
    max: number;
    activeShare: number; // share of time above 0.05 (levels) or not 0 (states)
    changes: number; // value changes (states only, 0 otherwise)
}

export interface ReactionMatch {
    run: number; // 1-based, always compared with run 1
    matchedShare: number; // matched pairs over the larger of the two event counts; NaN when neither has events
    medianOffsetMs: number; // median absolute offset of the matched pairs; NaN with none
}

export interface ReactionColumn {
    name: string; // without the prefix
    kind: ReactionKind;
    stats: ReactionRunStats[]; // levels and states
    events: number[][]; // counters: each run's event times on track time
    binSpread: { median: number; p95: number }; // levels
    meanSpread: number; // levels and states: largest minus smallest run mean
    countSpread: number; // counters
    matches: ReactionMatch[]; // counters
}

export interface ReactionComparison {
    runs: number;
    // The track time every recording covers; undefined when they share none.
    range: { start: number; end: number } | undefined;
    // Names of the reaction columns every recording has.
    shared: string[];
    columns: ReactionColumn[]; // one per shared name; empty without a range
    // Reaction columns that only some of the recordings have.
    skipped: string[];
}

const PREFIXES = ['bass-ink.', 'lab.'] as const;
const REACTION_COLUMNS: readonly (readonly [ReactionKind, readonly string[]])[] = [
    [
        'level',
        [
            'swell',
            'glow',
            'rawSwell',
            'gateIn',
            'gateRaw',
            'corePulse',
            'mid',
            'high',
            'flash',
            'fast',
            'slow',
            'ratio',
            'secLevel',
            'secTrend',
            'tension',
        ],
    ],
    ['state', ['coreGate', 'secPhase', 'phase', 'focused']],
    ['counter', ['kicks', 'transitions']],
];
const ACTIVE_LEVEL = 0.05;
const BIN_SECONDS = 0.25;
const MATCH_SECONDS = 0.15;
// Event times listed per run; kicks run into the hundreds, so the rest are only counted.
const LISTED_EVENTS = 12;

// One run's column: rows with a finite time, in time order. Values may still be non-finite.
interface Series {
    t: number[];
    value: number[];
}

// A table that has any bass-ink column is read as bass-ink for all of them, so the two probes are never mixed.
function prefixOf(table: TelemetryTable): string {
    return table.columns.some((name) => name.startsWith(PREFIXES[0])) ? PREFIXES[0] : PREFIXES[1];
}

function seriesOf(table: TelemetryTable, column: number): Series {
    const t = table.columns.indexOf('t');
    const rows = table.rows.filter((row) => Number.isFinite(row[t])).sort((a, b) => a[t] - b[t]);
    return { t: rows.map((row) => row[t]), value: rows.map((row) => row[column]) };
}

function commonRange(tables: readonly TelemetryTable[]): ReactionComparison['range'] {
    let start = -Infinity;
    let end = Infinity;
    for (const table of tables) {
        const { t } = seriesOf(table, table.columns.indexOf('t'));
        if (t.length === 0) return undefined;
        start = Math.max(start, t[0]);
        end = Math.min(end, t[t.length - 1]);
    }
    return start <= end ? { start, end } : undefined;
}

function medianOf(sorted: readonly number[]): number {
    if (sorted.length === 0) return NaN;
    const mid = sorted.length >> 1;
    return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function difference(values: readonly number[]): number {
    return values.every(Number.isFinite) ? Math.max(...values) - Math.min(...values) : NaN;
}

// Each row's value holds until the next row, so runs recorded at different frame rates weigh the same music the same.
function measure(series: Series, start: number, end: number, kind: ReactionKind) {
    const binCount = Math.max(1, Math.ceil((end - start) / BIN_SECONDS - 1e-9));
    const sums = new Array<number>(binCount).fill(0);
    const weights = new Array<number>(binCount).fill(0);
    let sum = 0;
    let weight = 0;
    let active = 0;
    let max = -Infinity;
    let changes = 0;
    let previous = NaN;
    let held = NaN; // the value in force at `start`
    const isActive = (value: number) => (kind === 'state' ? value !== 0 : value > ACTIVE_LEVEL);
    const { t, value } = series;
    for (let i = 0; i < t.length && t[i] <= end; i++) {
        const v = value[i];
        if (t[i] <= start) held = v;
        if (!Number.isFinite(v)) continue;
        if (t[i] >= start) {
            max = Math.max(max, v);
            if (Number.isFinite(previous) && v !== previous) changes++;
        }
        previous = v;
        const from = Math.max(t[i], start);
        const to = Math.min(i + 1 < t.length ? t[i + 1] : t[i], end);
        if (to <= from) continue;
        max = Math.max(max, v);
        sum += v * (to - from);
        weight += to - from;
        if (isActive(v)) active += to - from;
        for (let bin = Math.floor((from - start) / BIN_SECONDS); bin < binCount; bin++) {
            const low = start + bin * BIN_SECONDS;
            if (low >= to) break;
            const overlap = Math.min(to, low + BIN_SECONDS) - Math.max(from, low);
            if (overlap <= 0) continue;
            sums[bin] += v * overlap;
            weights[bin] += overlap;
        }
    }
    let bins = sums.map((total, bin) => (weights[bin] > 0 ? total / weights[bin] : NaN));
    let mean = weight > 0 ? sum / weight : NaN;
    let activeShare = weight > 0 ? active / weight : NaN;
    // A range of one instant (a single-row recording) has no duration to weigh, so the value at it stands for it.
    if (end === start && Number.isFinite(held)) {
        bins = [held];
        mean = held;
        max = Math.max(max, held);
        activeShare = isActive(held) ? 1 : 0;
    }
    return { stats: { mean, max: Number.isFinite(max) ? max : NaN, activeShare, changes }, bins };
}

// The times a cumulative counter stepped up, one entry per step. The first value is only the baseline, and a fall is a
// reset that sets a new one.
function eventsOf(series: Series, start: number, end: number): number[] {
    const events: number[] = [];
    let previous = NaN;
    series.value.forEach((value, i) => {
        if (!Number.isFinite(value)) return;
        const t = series.t[i];
        if (t >= start && t <= end) {
            for (let n = 0; n < Math.round(value - previous); n++) events.push(t);
        }
        previous = value;
    });
    return events;
}

// One-to-one pairing of two event lists, the closest pairs first.
function matchEvents(run: number, first: readonly number[], other: readonly number[]): ReactionMatch {
    const pairs: { a: number; b: number; gap: number }[] = [];
    let from = 0;
    first.forEach((time, a) => {
        while (from < other.length && other[from] < time - MATCH_SECONDS - 1e-9) from++;
        for (let b = from; b < other.length && other[b] <= time + MATCH_SECONDS + 1e-9; b++) {
            pairs.push({ a, b, gap: Math.abs(other[b] - time) });
        }
    });
    pairs.sort((x, y) => x.gap - y.gap);
    const usedFirst = new Set<number>();
    const usedOther = new Set<number>();
    const gaps: number[] = [];
    for (const { a, b, gap } of pairs) {
        if (usedFirst.has(a) || usedOther.has(b)) continue;
        usedFirst.add(a);
        usedOther.add(b);
        gaps.push(gap * 1000);
    }
    const larger = Math.max(first.length, other.length);
    return { run, matchedShare: larger > 0 ? gaps.length / larger : NaN, medianOffsetMs: medianOf(gaps) };
}

function compareColumn(
    name: string,
    kind: ReactionKind,
    series: readonly Series[],
    start: number,
    end: number,
): ReactionColumn {
    const column: ReactionColumn = {
        name,
        kind,
        stats: [],
        events: [],
        binSpread: { median: NaN, p95: NaN },
        meanSpread: NaN,
        countSpread: NaN,
        matches: [],
    };
    if (kind === 'counter') {
        column.events = series.map((s) => eventsOf(s, start, end));
        column.countSpread = difference(column.events.map((events) => events.length));
        column.matches = column.events.slice(1).map((other, i) => matchEvents(i + 2, column.events[0], other));
        return column;
    }
    const measured = series.map((s) => measure(s, start, end, kind));
    column.stats = measured.map((m) => m.stats);
    column.meanSpread = difference(column.stats.map((s) => s.mean));
    if (kind === 'level') {
        const spreads = measured[0].bins
            .map((_, bin) => difference(measured.map((m) => m.bins[bin])))
            .filter(Number.isFinite)
            .sort((a, b) => a - b);
        column.binSpread = {
            median: medianOf(spreads),
            // Nearest rank, as in the tempo spreads.
            p95: spreads.length > 0 ? spreads[Math.ceil(0.95 * spreads.length) - 1] : NaN,
        };
    }
    return column;
}

export function compareReactions(tables: readonly TelemetryTable[]): ReactionComparison {
    const prefixes = tables.map(prefixOf);
    const shared: { name: string; kind: ReactionKind; indices: number[] }[] = [];
    const skipped: string[] = [];
    for (const [kind, names] of REACTION_COLUMNS) {
        for (const name of names) {
            const indices = tables.map((table, run) => table.columns.indexOf(prefixes[run] + name));
            if (indices.every((index) => index >= 0)) shared.push({ name, kind, indices });
            else if (indices.some((index) => index >= 0)) skipped.push(name);
        }
    }
    const range = tables.every((table) => table.columns.includes('t')) ? commonRange(tables) : undefined;
    const columns = range
        ? shared.map(({ name, kind, indices }) => {
              const series = tables.map((table, run) => seriesOf(table, indices[run]));
              return compareColumn(name, kind, series, range.start, range.end);
          })
        : [];
    return { runs: tables.length, range, shared: shared.map(({ name }) => name), columns, skipped };
}

function shown(value: number): string {
    return Number.isFinite(value) ? String(Number(value.toPrecision(3))) : '-';
}

function percent(share: number): string {
    return Number.isFinite(share) ? `${Math.round(share * 100)}%` : '-';
}

function listed(events: readonly number[]): string {
    if (events.length === 0) return '';
    const times = events.slice(0, LISTED_EVENTS).map((t) => t.toFixed(2));
    const more = events.length > LISTED_EVENTS ? ` (+${events.length - LISTED_EVENTS} more)` : '';
    return ` at ${times.join(' ')}${more}`;
}

function columnLines(column: ReactionColumn): string[] {
    const lines = [`${column.name} (${column.kind})`];
    if (column.kind === 'counter') {
        column.events.forEach((events, run) => {
            lines.push(`  run ${run + 1}: ${events.length} events${listed(events)}`);
        });
        lines.push(`  spread: event counts differ by ${shown(column.countSpread)}`);
        for (const match of column.matches) {
            const offset = shown(match.medianOffsetMs);
            lines.push(
                `  run ${match.run} against run 1: ${percent(match.matchedShare)} matched within ` +
                    `${MATCH_SECONDS * 1000} ms, median offset ${offset === '-' ? offset : `${offset} ms`}`,
            );
        }
        return lines;
    }
    column.stats.forEach((stats, run) => {
        const changes = column.kind === 'state' ? `, ${stats.changes} changes` : '';
        lines.push(
            `  run ${run + 1}: mean ${shown(stats.mean)}, max ${shown(stats.max)}, ` +
                `active ${percent(stats.activeShare)}${changes}`,
        );
    });
    const bins =
        column.kind === 'level'
            ? `per ${BIN_SECONDS} s median ${shown(column.binSpread.median)}, p95 ${shown(column.binSpread.p95)}; `
            : '';
    lines.push(`  spread: ${bins}means differ by ${shown(column.meanSpread)}`);
    return lines;
}

export function formatReactionReport(comparison: ReactionComparison): string[] {
    const { range, shared, columns, skipped } = comparison;
    const skippedLines = skipped.length > 0 ? [`skipped (not in every recording): ${skipped.join(', ')}`] : [];
    if (shared.length === 0) return ['Reactions: no reaction column is shared by all the recordings.'];
    if (!range) return ['Reactions: the recordings share no track time, so there is nothing to compare.'];
    return [
        `Reactions: ${comparison.runs} runs over t ${shown(range.start)} to ${shown(range.end)} s of track time`,
        ...columns.flatMap(columnLines),
        ...skippedLines,
    ];
}

// The verdict has to stay the last line of the repeat report, so anything added to it goes just before.
export function insertBeforeVerdict(lines: readonly string[], extra: readonly string[]): string[] {
    let at = lines.length - 1;
    while (at >= 0 && !lines[at].startsWith('REPEAT VERDICT:')) at--;
    if (at < 0) at = lines.length;
    return [...lines.slice(0, at), ...extra, ...lines.slice(at)];
}
