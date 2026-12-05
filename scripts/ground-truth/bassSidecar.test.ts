import { describe, expect, it } from 'vitest';
import { parseBassSidecar, roundTime, writeBassSidecar } from './bassSidecar';
import type { BassSidecar } from './bassSidecarTypes';

const HASH = 'a'.repeat(64);

function sidecar(overrides: Partial<BassSidecar> = {}): BassSidecar {
    return {
        version: 1,
        source: 'generated',
        recipeHash: HASH,
        split: 'tuning',
        genre: 'house-techno',
        bpm: 126,
        kicks: [0.5, 0.9762],
        notes: [{ t: 1.2, hz: 46.25 }],
        envelope: { hopS: 0.01, values: [0, 0.5, 1] },
        kickAbsentSpans: [[3, 5]],
        bassAbsentSpans: [[0, 1]],
        sectionSpans: [
            { start: 0, end: 4, kind: 'groove' },
            { start: 4, end: 8, kind: 'drop' },
        ],
        ...overrides,
    };
}

const parse = (mutate: (data: Record<string, unknown>) => void): (() => unknown) => {
    const data = JSON.parse(writeBassSidecar(sidecar())) as Record<string, unknown>;
    mutate(data);
    return () => parseBassSidecar(JSON.stringify(data));
};

describe('writeBassSidecar', () => {
    it('writes keys in interface order with two-space indentation and a trailing newline', () => {
        const text = writeBassSidecar(sidecar());
        expect(text.endsWith('}\n')).toBe(true);
        expect(text.startsWith('{\n  "version": 1,\n  "source": "generated",\n  "recipeHash"')).toBe(true);
        expect(Object.keys(JSON.parse(text))).toEqual([
            'version',
            'source',
            'recipeHash',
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
    });

    it('is stable: the same sidecar, however its keys were ordered, gives the same bytes', () => {
        const shuffled = {
            sectionSpans: sidecar().sectionSpans,
            genre: 'house-techno',
            bpm: 126,
            version: 1,
            split: 'tuning',
            notes: sidecar().notes,
            kicks: sidecar().kicks,
            source: 'generated',
            bassAbsentSpans: sidecar().bassAbsentSpans,
            recipeHash: HASH,
            kickAbsentSpans: sidecar().kickAbsentSpans,
            envelope: sidecar().envelope,
        } as BassSidecar;
        expect(writeBassSidecar(shuffled)).toBe(writeBassSidecar(sidecar()));
        expect(writeBassSidecar(sidecar())).toBe(writeBassSidecar(sidecar()));
    });

    it('rounds times to microseconds and leaves absent optional keys out', () => {
        const text = writeBassSidecar(
            sidecar({ kicks: [0.1 + 0.2, 1 / 3], recipeHash: undefined, envelope: undefined, source: 'tapped' }),
        );
        const data = JSON.parse(text);
        expect(data.kicks).toEqual([0.3, 0.333333]);
        expect(data).not.toHaveProperty('recipeHash');
        expect(data).not.toHaveProperty('envelope');
        expect(roundTime(1.0000004)).toBe(1);
    });

    it('writes the silver fields in order', () => {
        const text = writeBassSidecar(
            sidecar({
                source: 'silver',
                model: { name: 'demucs', version: '4' },
                excluded: true,
                agreement: { kickF70: 0.9, absentIoU: 0.8 },
            }),
        );
        expect(Object.keys(JSON.parse(text)).slice(0, 7)).toEqual([
            'version',
            'source',
            'recipeHash',
            'model',
            'excluded',
            'agreement',
            'split',
        ]);
        expect(parseBassSidecar(text).excluded).toBe(true);
    });
});

describe('parseBassSidecar', () => {
    it('round-trips what the writer wrote', () => {
        expect(parseBassSidecar(writeBassSidecar(sidecar()))).toEqual(sidecar());
    });

    it('accepts an empty tapped label with no envelope', () => {
        const tapped = sidecar({
            source: 'tapped',
            recipeHash: undefined,
            split: 'real',
            envelope: undefined,
            notes: [],
            kickAbsentSpans: [],
            bassAbsentSpans: [],
            sectionSpans: [],
        });
        expect(parseBassSidecar(writeBassSidecar(tapped)).source).toBe('tapped');
    });

    it('rejects text that is not a sidecar object', () => {
        expect(() => parseBassSidecar('nope')).toThrow('not valid JSON');
        expect(() => parseBassSidecar('[]')).toThrow('must be a JSON object');
    });

    it('rejects an unknown key, version, genre, split and source', () => {
        expect(parse((d) => (d.extra = 1))).toThrow('unknown key "extra"');
        expect(parse((d) => (d.version = 2))).toThrow('version must be 1');
        expect(parse((d) => (d.genre = 'polka'))).toThrow('genre must be one of');
        expect(parse((d) => (d.split = 'train'))).toThrow('split must be one of');
        expect(parse((d) => (d.source = 'guessed'))).toThrow('source must be one of');
    });

    it('rejects a bad tempo, hash, excluded flag, model and agreement', () => {
        expect(parse((d) => (d.bpm = 0))).toThrow('bpm');
        expect(parse((d) => (d.recipeHash = 'xyz'))).toThrow('recipeHash');
        expect(parse((d) => delete d.recipeHash)).toThrow('needs recipeHash');
        expect(parse((d) => (d.excluded = 'yes'))).toThrow('excluded');
        expect(parse((d) => (d.model = { name: 1 }))).toThrow('model');
        expect(parse((d) => (d.agreement = { kickF70: 1 }))).toThrow('agreement');
    });

    it('rejects unsorted or negative times', () => {
        expect(parse((d) => (d.kicks = [2, 1]))).toThrow('kicks must be in ascending order');
        expect(parse((d) => (d.kicks = [-1, 1]))).toThrow('kicks must hold times of 0 or more');
        expect(parse((d) => (d.kicks = 'x'))).toThrow('kicks must be an array');
        expect(
            parse(
                (d) =>
                    (d.notes = [
                        { t: 2, hz: 50 },
                        { t: 1, hz: 50 },
                    ]),
            ),
        ).toThrow('notes must be in ascending order');
        expect(parse((d) => (d.notes = [{ t: 1, hz: 0 }]))).toThrow('notes must hold');
        expect(parse((d) => (d.notes = 'x'))).toThrow('notes must be an array');
    });

    it('rejects an envelope that is not 0..1 on a positive hop', () => {
        expect(parse((d) => (d.envelope = { hopS: 0.01, values: [2] }))).toThrow('envelope');
        expect(parse((d) => (d.envelope = { hopS: 0, values: [] }))).toThrow('envelope');
    });

    it('rejects spans with start >= end, overlap or the wrong shape', () => {
        expect(parse((d) => (d.kickAbsentSpans = [[5, 5]]))).toThrow('start >= end');
        expect(parse((d) => (d.bassAbsentSpans = [[6, 2]]))).toThrow('start >= end');
        expect(
            parse(
                (d) =>
                    (d.kickAbsentSpans = [
                        [1, 4],
                        [3, 6],
                    ]),
            ),
        ).toThrow('without overlap');
        expect(parse((d) => (d.kickAbsentSpans = [[1]]))).toThrow('[start, end] pairs');
        expect(parse((d) => (d.kickAbsentSpans = 'x'))).toThrow('must be an array');
    });

    it('rejects bad section spans', () => {
        expect(parse((d) => (d.sectionSpans = 'x'))).toThrow('sectionSpans must be an array');
        expect(parse((d) => (d.sectionSpans = [{ start: 'a', end: 2, kind: 'drop' }]))).toThrow(
            'sectionSpans must hold',
        );
        expect(parse((d) => (d.sectionSpans = [{ start: 0, end: 2, kind: 'chorus' }]))).toThrow('section kind');
        expect(parse((d) => (d.sectionSpans = [{ start: 3, end: 2, kind: 'drop' }]))).toThrow('start >= end');
        expect(
            parse(
                (d) =>
                    (d.sectionSpans = [
                        { start: 0, end: 4, kind: 'groove' },
                        { start: 3, end: 6, kind: 'drop' },
                    ]),
            ),
        ).toThrow('without overlap');
    });
});
