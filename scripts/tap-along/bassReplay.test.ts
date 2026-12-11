import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBassSidecar } from '../ground-truth/bassSidecar';
import { eventsFileName, parseTapEvents, runBassPass, saveTapEvents, type TapEventsRecord } from './bassReplay';

const record: TapEventsRecord = {
    version: 1,
    track: 'song.wav',
    mode: 'kick',
    genre: 'house-techno',
    bpm: 124,
    from: 0,
    to: 30,
    snap: false,
    offsetMs: 20,
    noiseFloorMs: 10,
    events: [
        { key: 'space', t: 1.02 },
        { key: 'space', t: 1.52 },
        { key: 'k', t: 2 },
    ],
};

describe('tap events file', () => {
    it('names the file after the track, mode and a timestamp without colons', () => {
        expect(eventsFileName('a.wav', 'bass', new Date('2026-12-10T01:02:03.004Z'))).toBe(
            'a.bass.2026-12-10T01-02-03.004Z.json',
        );
    });

    it('saves a record that parses back unchanged', () => {
        const dir = mkdtempSync(join(tmpdir(), 'tap-events-'));
        try {
            const path = saveTapEvents(record, new Date('2026-12-10T00:00:00Z'), join(dir, 'nested'));
            expect(path).toContain('song.kick.2026-12-10T00-00-00.000Z.json');
            expect(parseTapEvents(readFileSync(path, 'utf8'))).toEqual(record);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('rejects files that are not tap events', () => {
        expect(() => parseTapEvents('nope')).toThrow(/JSON/);
        expect(() => parseTapEvents('{}')).toThrow(/version 1/);
        expect(() => parseTapEvents(JSON.stringify({ ...record, track: '' }))).toThrow(/track/);
        expect(() => parseTapEvents(JSON.stringify({ ...record, mode: 'beats' }))).toThrow(/mode/);
        expect(() => parseTapEvents(JSON.stringify({ ...record, genre: 'polka' }))).toThrow(/genre/);
        expect(() => parseTapEvents(JSON.stringify({ ...record, bpm: 'x' }))).toThrow(/bpm/);
        expect(() => parseTapEvents(JSON.stringify({ ...record, snap: 1 }))).toThrow(/snap/);
        expect(() => parseTapEvents(JSON.stringify({ ...record, events: [{ key: 1 }] }))).toThrow(/events/);
    });
});

describe('runBassPass', () => {
    it('merges the calibrated kicks into a valid .bass.json', () => {
        const { text } = runBassPass({ record, existing: undefined });
        const label = parseBassSidecar(text);
        expect(label.kicks).toEqual([1, 1.5]);
        expect(label).toMatchObject({ source: 'tapped', genre: 'house-techno', bpm: 124 });
    });

    it('gives the same file for a record that went through JSON, as a replay reads it', () => {
        const live = runBassPass({ record, existing: undefined });
        const replayed = runBassPass({ record: parseTapEvents(JSON.stringify(record)), existing: undefined });
        expect(replayed).toEqual(live);
    });

    it('throws when there is no genre to merge under', () => {
        expect(() => runBassPass({ record: { ...record, genre: undefined }, existing: undefined })).toThrow();
    });
});
