import {
    BASS_GENRES,
    BASS_LABEL_SOURCES,
    BASS_SIDECAR_VERSION,
    BASS_SPLITS,
    SECTION_KINDS,
    type BassSidecar,
    type Span,
} from './bassSidecarTypes';

// The byte-stable writer and the validating reader of the `.bass.json` label file (contract C2). The shape lives in
// bassSidecarTypes.ts. Pure: the callers do the file I/O. Not part of the app bundle.

const TIME_DECIMALS = 1e6;

// Times are rounded to microseconds so the committed files do not depend on floating point noise.
export const roundTime = (time: number): number => Math.round(time * TIME_DECIMALS) / TIME_DECIMALS;

const roundSpan = ([start, end]: Span): Span => [roundTime(start), roundTime(end)];

// The sidecar as text: keys in the order of the interface, times rounded to microseconds, two-space indentation, a
// trailing newline, optional keys that are absent left out. The same sidecar always gives the same bytes.
export function writeBassSidecar(sidecar: BassSidecar): string {
    const ordered: Record<string, unknown> = { version: sidecar.version, source: sidecar.source };
    if (sidecar.recipeHash !== undefined) ordered.recipeHash = sidecar.recipeHash;
    if (sidecar.model !== undefined) ordered.model = { name: sidecar.model.name, version: sidecar.model.version };
    if (sidecar.excluded !== undefined) ordered.excluded = sidecar.excluded;
    if (sidecar.agreement !== undefined) {
        ordered.agreement = { kickF70: sidecar.agreement.kickF70, absentIoU: sidecar.agreement.absentIoU };
    }
    ordered.split = sidecar.split;
    ordered.genre = sidecar.genre;
    ordered.bpm = sidecar.bpm;
    ordered.kicks = sidecar.kicks.map(roundTime);
    ordered.notes = sidecar.notes.map((note) => ({ t: roundTime(note.t), hz: note.hz }));
    if (sidecar.envelope !== undefined) {
        ordered.envelope = { hopS: roundTime(sidecar.envelope.hopS), values: sidecar.envelope.values };
    }
    ordered.kickAbsentSpans = sidecar.kickAbsentSpans.map(roundSpan);
    ordered.bassAbsentSpans = sidecar.bassAbsentSpans.map(roundSpan);
    ordered.sectionSpans = sidecar.sectionSpans.map((span) => ({
        start: roundTime(span.start),
        end: roundTime(span.end),
        kind: span.kind,
    }));
    return `${JSON.stringify(ordered, null, 2)}\n`;
}

const TOP_KEYS = new Set([
    'version',
    'source',
    'recipeHash',
    'model',
    'excluded',
    'agreement',
    'split',
    'genre',
    'bpm',
    'kicks',
    'notes',
    'envelope',
    'kickAbsentSpans',
    'bassAbsentSpans',
    'sectionSpans',
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function oneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
    if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
        throw new Error(`${what} must be one of ${allowed.join(', ')}, got ${JSON.stringify(value)}`);
    }
    return value as T;
}

// Times must be finite, not negative and not going backwards.
function ascendingTimes(value: unknown, what: string): void {
    if (!Array.isArray(value)) throw new Error(`${what} must be an array`);
    let previous = -Infinity;
    for (const time of value) {
        if (!isNumber(time) || time < 0) throw new Error(`${what} must hold times of 0 or more`);
        if (time < previous) throw new Error(`${what} must be in ascending order`);
        previous = time;
    }
}

// Spans must have start < end and must not overlap or go backwards.
function checkSpans(value: unknown, what: string): void {
    if (!Array.isArray(value)) throw new Error(`${what} must be an array`);
    let previousEnd = -Infinity;
    for (const span of value) {
        if (!Array.isArray(span) || span.length !== 2 || !isNumber(span[0]) || !isNumber(span[1])) {
            throw new Error(`${what} must hold [start, end] pairs`);
        }
        if (span[0] >= span[1]) throw new Error(`${what} has a span with start >= end`);
        if (span[0] < previousEnd) throw new Error(`${what} must be in ascending order without overlap`);
        previousEnd = span[1];
    }
}

// Parses and validates a `.bass.json`, throwing a message that names the first problem. Unknown keys are rejected so a
// misspelled one does not pass silently.
export function parseBassSidecar(text: string): BassSidecar {
    let data: unknown;
    try {
        data = JSON.parse(text);
    } catch {
        throw new Error('not valid JSON');
    }
    if (!isRecord(data)) throw new Error('must be a JSON object');
    for (const key of Object.keys(data)) if (!TOP_KEYS.has(key)) throw new Error(`unknown key "${key}"`);
    if (data.version !== BASS_SIDECAR_VERSION) throw new Error(`version must be ${BASS_SIDECAR_VERSION}`);
    const source = oneOf(data.source, BASS_LABEL_SOURCES, 'source');
    oneOf(data.split, BASS_SPLITS, 'split');
    oneOf(data.genre, BASS_GENRES, 'genre');
    if (!isNumber(data.bpm) || data.bpm <= 0) throw new Error('bpm must be a number above 0');
    if (
        data.recipeHash !== undefined &&
        !(typeof data.recipeHash === 'string' && /^[0-9a-f]{64}$/.test(data.recipeHash))
    ) {
        throw new Error('recipeHash must be a SHA-256 hex string');
    }
    if (source === 'generated' && data.recipeHash === undefined) throw new Error('a generated label needs recipeHash');
    if (data.excluded !== undefined && typeof data.excluded !== 'boolean') {
        throw new Error('excluded must be a boolean');
    }
    const model = data.model;
    if (
        model !== undefined &&
        (!isRecord(model) || typeof model.name !== 'string' || typeof model.version !== 'string')
    ) {
        throw new Error('model must hold a name and a version');
    }
    const agreement = data.agreement;
    if (
        agreement !== undefined &&
        (!isRecord(agreement) || !isNumber(agreement.kickF70) || !isNumber(agreement.absentIoU))
    ) {
        throw new Error('agreement must hold kickF70 and absentIoU');
    }
    ascendingTimes(data.kicks, 'kicks');
    if (!Array.isArray(data.notes)) throw new Error('notes must be an array');
    for (const note of data.notes) {
        if (!isRecord(note) || !isNumber(note.t) || !isNumber(note.hz) || note.hz <= 0) {
            throw new Error('notes must hold { t, hz } with hz above 0');
        }
    }
    ascendingTimes(
        (data.notes as { t: number }[]).map((note) => note.t),
        'notes',
    );
    const envelope = data.envelope;
    if (
        envelope !== undefined &&
        (!isRecord(envelope) ||
            !isNumber(envelope.hopS) ||
            envelope.hopS <= 0 ||
            !Array.isArray(envelope.values) ||
            !envelope.values.every((value) => isNumber(value) && value >= 0 && value <= 1))
    ) {
        throw new Error('envelope must hold hopS above 0 and values in 0..1');
    }
    checkSpans(data.kickAbsentSpans, 'kickAbsentSpans');
    checkSpans(data.bassAbsentSpans, 'bassAbsentSpans');
    if (!Array.isArray(data.sectionSpans)) throw new Error('sectionSpans must be an array');
    let previousEnd = -Infinity;
    for (const section of data.sectionSpans) {
        if (!isRecord(section) || !isNumber(section.start) || !isNumber(section.end)) {
            throw new Error('sectionSpans must hold { start, end, kind }');
        }
        oneOf(section.kind, SECTION_KINDS, 'section kind');
        if (section.start >= section.end) throw new Error('sectionSpans has a span with start >= end');
        if (section.start < previousEnd) throw new Error('sectionSpans must be in ascending order without overlap');
        previousEnd = section.end;
    }
    return data as unknown as BassSidecar;
}
