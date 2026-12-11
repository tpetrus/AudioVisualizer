import { describe, expect, it } from 'vitest';
import { parseArgs } from './args';

const base = ['--input', 'a.glb', '--id', 'my-hero', '--title', 'My Hero'];
const explicit = [
    '--author',
    'Ann',
    '--license',
    'CC-BY',
    '--license-version',
    '4.0',
    '--source-url',
    'https://x.test/m',
];

describe('parseArgs', () => {
    it('parses explicit license flags with defaults', () => {
        const o = parseArgs([...base, ...explicit]);
        expect(o).toMatchObject({ id: 'my-hero', kind: 'sourced', maxMb: 3, dryRun: false, license: 'CC-BY' });
    });
    it('accepts --sketchfab without license flags and the boolean flags', () => {
        const o = parseArgs([
            ...base,
            '--sketchfab',
            'https://sketchfab.com/3d-models/x-abc',
            '--dry-run',
            '--no-tint',
        ]);
        expect(o).toMatchObject({ dryRun: true, noTint: true });
    });
    it('returns help without checking anything else', () => {
        expect(parseArgs(['--help']).help).toBe(true);
    });
    it('lists every problem at once', () => {
        expect(() => parseArgs(['--id', 'Bad Id', '--bogus'])).toThrow(
            /unknown argument --bogus[\s\S]*--input is required[\s\S]*kebab/,
        );
    });
    it('requires license flags without --sketchfab', () => {
        expect(() => parseArgs(base)).toThrow(/--author is required without --sketchfab/);
    });
    it('rejects a bad license, url, extension and missing value', () => {
        expect(() =>
            parseArgs([
                '--input',
                'a.obj',
                '--id',
                'x',
                '--title',
                't',
                '--license',
                'MIT',
                '--source-url',
                'http://a',
                '--max-mb',
            ]),
        ).toThrow(/--license MIT[\s\S]*https[\s\S]*--max-mb needs a value|--input must be/);
    });
    it('requires notes for fan art', () => {
        expect(() => parseArgs([...base, ...explicit, '--kind', 'fan-art'])).toThrow(
            /--trademark-note[\s\S]*--license-note/,
        );
        expect(
            parseArgs([...base, ...explicit, '--kind', 'fan-art', '--trademark-note', 'T', '--license-note', 'L']).kind,
        ).toBe('fan-art');
    });
    it('rejects a conflicting tint choice and a bad size', () => {
        expect(() => parseArgs([...base, ...explicit, '--no-tint', '--skin-material', 'M', '--max-mb', '0'])).toThrow(
            /--max-mb[\s\S]*conflict/,
        );
    });
});
