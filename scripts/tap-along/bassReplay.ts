// The bass-label pass of `npm run tap:beats`, kept apart from the browser run so a saved key log can be replayed through
// exactly the code the live run uses. Pure apart from the file helpers at the end. Not part of the app bundle.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASS_GENRES, type BassGenre, type BassSidecar } from '../ground-truth/bassSidecarTypes';
import { mergeBassPass, renderBassSidecar } from './bassMerge';
import { buildPass, type KeyEvent } from './bassPass';
import { lowBandOnsets, lowPass, LOW_BAND_HZ, snapWindowSeconds } from './lowBand';

export const TAP_EVENTS_DIR = join('.debug-out', 'tap-along');
export type BassMode = 'kick' | 'bass' | 'span';
const BASS_MODES: readonly string[] = ['kick', 'bass', 'span'];

// Everything a pass needs besides the audio and the file it merges into. The key times are the recorder's raw playback
// positions; the tapper's offset is removed when the pass is built, so a replay uses the offset it was recorded with and
// needs no calibration file.
export interface TapEventsRecord {
    version: 1;
    track: string;
    mode: BassMode;
    genre?: BassGenre;
    bpm: number;
    from: number;
    to: number;
    snap: boolean;
    offsetMs: number;
    noiseFloorMs: number;
    events: KeyEvent[];
}

export interface BassRunInput {
    record: TapEventsRecord;
    existing: BassSidecar | undefined;
    // The decoded track, needed for --snap and for bass pitch.
    wav?: { samples: Float32Array; sampleRate: number };
}

// Builds the pass from the key events and merges it into the existing labels. Throws when the merged labels are not
// valid. Used by the live run and by --replay, so they cannot differ.
export function runBassPass({ record, existing, wav }: BassRunInput): { text: string; messages: string[] } {
    const range = { from: record.from, to: record.to };
    const low = wav && record.mode === 'bass' ? lowPass(wav.samples, wav.sampleRate, LOW_BAND_HZ * 2) : undefined;
    const result = buildPass({
        mode: record.mode,
        events: record.events,
        offsetMs: record.offsetMs,
        range,
        snap:
            record.snap && wav
                ? {
                      onsets: lowBandOnsets(wav.samples, wav.sampleRate),
                      windowSeconds: snapWindowSeconds(record.noiseFloorMs),
                  }
                : undefined,
        pitch: low && wav ? { low, sampleRate: wav.sampleRate } : undefined,
    });
    const merged = mergeBassPass({ existing, pass: result.pass, range, genre: record.genre, bpm: record.bpm });
    return { text: renderBassSidecar(merged), messages: result.messages };
}

// `:` is not allowed in a Windows file name.
export function eventsFileName(track: string, mode: BassMode, now: Date): string {
    const stem = track.replace(/\.[^.]*$/, '');
    return `${stem}.${mode}.${now.toISOString().replace(/:/g, '-')}.json`;
}

// Keeps the key presses of a pass that could not be merged, so the tapping is not lost. Returns the file's path.
export function saveTapEvents(record: TapEventsRecord, now = new Date(), outDir = TAP_EVENTS_DIR): string {
    mkdirSync(outDir, { recursive: true });
    const path = join(outDir, eventsFileName(record.track, record.mode, now));
    writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`);
    return path;
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export function parseTapEvents(text: string): TapEventsRecord {
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        throw new Error('The events file is not valid JSON.');
    }
    const r = raw as Partial<Record<keyof TapEventsRecord, unknown>> | null;
    if (typeof r !== 'object' || r === null || r.version !== 1) throw new Error('Not a tap events file (version 1).');
    if (typeof r.track !== 'string' || r.track === '') throw new Error('The events file has no track name.');
    if (typeof r.mode !== 'string' || !BASS_MODES.includes(r.mode))
        throw new Error('The events file has no bass mode.');
    if (r.genre !== undefined && !BASS_GENRES.includes(r.genre as BassGenre)) {
        throw new Error('The events file has an unknown genre.');
    }
    for (const name of ['bpm', 'from', 'to', 'offsetMs', 'noiseFloorMs'] as const) {
        if (!isNumber(r[name])) throw new Error(`The events file needs a number for "${name}".`);
    }
    if (typeof r.snap !== 'boolean') throw new Error('The events file needs "snap" as true or false.');
    const events = r.events;
    if (
        !Array.isArray(events) ||
        !events.every((e: unknown) => {
            const event = e as Partial<KeyEvent> | null;
            return typeof event === 'object' && event !== null && typeof event.key === 'string' && isNumber(event.t);
        })
    ) {
        throw new Error('The events file needs "events" as a list of { key, t }.');
    }
    return r as unknown as TapEventsRecord;
}
