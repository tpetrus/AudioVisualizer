import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CORPUS_RECIPES } from '../ground-truth/bassCorpus/recipes';
import { writeBassSidecar } from '../ground-truth/bassSidecar';
import { writeWav } from '../rhythm-tools/wav';
import { measureBassCorpus } from './bassInputs';
import { parseRunArgs } from './inputs';

const dirs: string[] = [];
afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const folder = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'bass-corpus-'));
    dirs.push(dir);
    return dir;
};

describe('measureBassCorpus', () => {
    it('warns and lists every recipe as missing when the folder does not exist', () => {
        const result = measureBassCorpus(join(tmpdir(), 'no-such-bass-corpus-folder'));
        expect(result.measures).toEqual([]);
        expect(result.warnings[0]).toMatch(/npm run bass:corpus/);
        expect(result.missing).toHaveLength(CORPUS_RECIPES.length);
    });

    it('measures a labeled mix, skips an excluded one and warns about a WAV with no label', () => {
        const dir = folder();
        const label = {
            version: 1 as const,
            source: 'generated' as const,
            recipeHash: 'ab'.repeat(32),
            split: 'tuning' as const,
            genre: 'house-techno' as const,
            bpm: 120,
            kicks: [0.5],
            notes: [],
            kickAbsentSpans: [],
            bassAbsentSpans: [],
            sectionSpans: [],
        };
        const silence = writeWav(new Float32Array(44100), 44100);
        for (const name of ['a', 'b', 'c']) writeFileSync(join(dir, `${name}.wav`), silence);
        writeFileSync(join(dir, 'a.bass.json'), writeBassSidecar(label));
        writeFileSync(join(dir, 'b.bass.json'), writeBassSidecar({ ...label, excluded: true }));
        const seen: string[] = [];
        const result = measureBassCorpus(dir, (name) => seen.push(name));
        expect(result.measures.map((measure) => measure.track)).toEqual(['a.wav']);
        expect(seen).toEqual(['a.wav']);
        expect(result.warnings).toEqual(['c.wav has no .bass.json; not measured']);
    });

    it('names the file of a label that does not parse', () => {
        const dir = folder();
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'x.wav'), writeWav(new Float32Array(441), 44100));
        writeFileSync(join(dir, 'x.bass.json'), '{}');
        expect(() => measureBassCorpus(dir)).toThrow(/x\.bass\.json/);
    });
});

describe('parseRunArgs --bass-dir', () => {
    it('defaults to .bass-corpus and takes a value', () => {
        expect(parseRunArgs([]).bassDir).toBe('.bass-corpus');
        expect(parseRunArgs(['--bass-dir', 'elsewhere']).bassDir).toBe('elsewhere');
        expect(() => parseRunArgs(['--bass-dir'])).toThrow(/needs a value/);
    });
});
