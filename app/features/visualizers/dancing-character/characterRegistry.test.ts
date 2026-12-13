import { describe, expect, it } from 'vitest';
import {
    CHARACTER_REGISTRY,
    DEFAULT_CHARACTER_ID,
    findCharacter,
    validateCharacterEntry,
    type CharacterEntry,
} from './characterRegistry';
import { BODY_MATERIAL_NAMES } from './dancingCharacterConfig';

describe('CHARACTER_REGISTRY', () => {
    it('lists the Cowboy first and it is the default', () => {
        expect(CHARACTER_REGISTRY[0].id).toBe('cowboy');
        expect(DEFAULT_CHARACTER_ID).toBe('cowboy');
        expect(findCharacter(DEFAULT_CHARACTER_ID)).toBe(CHARACTER_REGISTRY[0]);
    });

    it('has unique ids', () => {
        const ids = CHARACTER_REGISTRY.map((entry) => entry.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('gives every entry what the attribution and the loader need', () => {
        expect(CHARACTER_REGISTRY.flatMap(validateCharacterEntry)).toEqual([]);
    });

    it('labels the fan-art downloads as fan art with their own license terms', () => {
        for (const id of ['mr-incredible', 'wario']) {
            expect(findCharacter(id)).toMatchObject({ kind: 'fan-art', licenseNote: expect.stringMatching(/fan art/) });
        }
    });

    it('credits the default Cowboy under CC BY and leaves his single texture untinted', () => {
        const cowboy = CHARACTER_REGISTRY[0];
        expect(cowboy).toMatchObject({ kind: 'sourced', license: 'CC-BY', licenseVersion: '4.0' });
        expect(cowboy.author).not.toBe('');
        expect(cowboy.bodyMaterialNames).toEqual([]);
    });

    it('tints the Detective through his Skin material', () => {
        expect(findCharacter('detective')?.bodyMaterialNames).toEqual(BODY_MATERIAL_NAMES);
    });

    it('finds an entry in an injected list, or nothing', () => {
        const entry = { ...CHARACTER_REGISTRY[0], id: 'other' };
        expect(findCharacter('other', [entry])).toBe(entry);
        expect(findCharacter('other')).toBeUndefined();
    });
});

describe('validateCharacterEntry', () => {
    const base: CharacterEntry = {
        id: 'robot',
        title: 'Robot',
        kind: 'sourced',
        author: 'Ada Maker',
        license: 'CC-BY',
        licenseVersion: '4.0',
        sourceUrl: 'https://example.test/robot',
        modifiedNote: 'Converted to glTF.',
        urls: { model: 'm.glb', dances: 'd.glb' },
        bodyMaterialNames: [],
    };
    const ai = {
        generator: 'Meshy',
        plan: 'Pro',
        termsUrl: 'https://example.test/terms',
        termsDate: '2026-12-01',
        termsSha256: 'ab'.repeat(32),
        prompt: 'A friendly original robot.',
    };
    const owned: CharacterEntry = {
        ...base,
        kind: 'ai-generated',
        license: 'ai-generated-owned',
        licenseVersion: '',
        ai,
    };
    const fanArt: CharacterEntry = {
        ...base,
        kind: 'fan-art',
        trademarkNote: 'Robot is a trademark of Example Inc.',
        licenseNote: 'Not for commercial use.',
    };

    it('accepts complete sourced, fan-art, owned AI and CC BY AI entries, and a single-atlas character', () => {
        expect(validateCharacterEntry(base)).toEqual([]);
        expect(validateCharacterEntry(fanArt)).toEqual([]);
        expect(validateCharacterEntry(owned)).toEqual([]);
        expect(validateCharacterEntry({ ...owned, license: 'CC-BY', licenseVersion: '4.0' })).toEqual([]);
    });

    it('lets only a CC0 entry or an owned AI character leave the author empty', () => {
        expect(validateCharacterEntry({ ...base, license: 'CC0', licenseVersion: '1.0', author: '' })).toEqual([]);
        expect(validateCharacterEntry({ ...owned, author: '' })).toEqual([]);
        expect(validateCharacterEntry({ ...base, author: ' ' })).toEqual(['robot: has no author']);
        // A CC BY export from an AI tool still owes the tool's credit.
        expect(validateCharacterEntry({ ...owned, license: 'CC-BY', licenseVersion: '4.0', author: '' })).toEqual([
            `${owned.id}: has no author`,
        ]);
    });

    it.each<[string, Partial<CharacterEntry>, string]>([
        ['license', { license: '' as CharacterEntry['license'] }, 'robot: has no known license'],
        ['license version', { licenseVersion: '' }, 'robot: has no license version'],
        ['source URL', { sourceUrl: '' }, 'robot: has no https source URL'],
        ['http source URL', { sourceUrl: 'http://example.test' }, 'robot: has no https source URL'],
        ['title', { title: '' }, 'robot: has no title'],
        ['modified note', { modifiedNote: '' }, 'robot: has no modified note'],
        ['model file', { urls: { model: '', dances: 'd.glb' } }, 'robot: has no model or dances file'],
        ['dances file', { urls: { model: 'm.glb', dances: '' } }, 'robot: has no model or dances file'],
    ])('reports a missing %s', (_, change, problem) => {
        expect(validateCharacterEntry({ ...base, ...change })).toEqual([problem]);
    });

    it('names an entry without an id', () => {
        expect(validateCharacterEntry({ ...base, id: '' })).toEqual(['(no id): has no id']);
    });

    it('asks fan art for a trademark note and its source license terms', () => {
        expect(validateCharacterEntry({ ...fanArt, trademarkNote: undefined, licenseNote: '' })).toEqual([
            'robot: is fan art without a trademark note',
            "robot: is fan art without a note on the source's own license terms",
        ]);
    });

    it('asks an AI-generated entry for its provenance', () => {
        expect(validateCharacterEntry({ ...owned, ai: undefined })).toEqual([
            'robot: is ai-generated without its provenance',
        ]);
    });

    it.each<[keyof typeof ai, string, string]>([
        ['generator', '', 'robot: has no AI generator'],
        ['plan', '', 'robot: has no AI plan'],
        ['termsUrl', 'example.test/terms', 'robot: has no https terms URL'],
        ['termsDate', '1 Dec 2026', 'robot: has no terms date (YYYY-MM-DD)'],
        ['termsSha256', 'abc', 'robot: has no sha256 of the saved terms'],
        ['prompt', '', 'robot: has no prompt record'],
    ])('reports an AI entry with a bad %s', (field, value, problem) => {
        expect(validateCharacterEntry({ ...owned, ai: { ...ai, [field]: value } })).toEqual([problem]);
    });

    it('keeps the AI license and provenance to AI-generated entries', () => {
        expect(validateCharacterEntry({ ...base, license: 'ai-generated-owned' })).toEqual([
            'robot: uses the ai-generated-owned license but is not ai-generated',
        ]);
        expect(validateCharacterEntry({ ...base, ai })).toEqual(['robot: has AI provenance but is not ai-generated']);
        expect(validateCharacterEntry({ ...owned, license: 'CC0', licenseVersion: '1.0' })).toEqual([
            'robot: is ai-generated but licensed neither ai-generated-owned nor CC-BY',
        ]);
    });

    it('accepts one excluded dance with a reason', () => {
        const excludedDances = [{ id: 'salsa' as const, reason: 'The rig has no toes to turn on.' }];
        expect(validateCharacterEntry({ ...base, excludedDances })).toEqual([]);
    });

    it('reports unknown, repeated, unexplained or too many excluded dances', () => {
        const problems = validateCharacterEntry({
            ...base,
            excludedDances: [
                { id: 'polka' as never, reason: 'No.' },
                { id: 'salsa', reason: '' },
                { id: 'salsa', reason: 'Again.' },
                { id: 'twist', reason: 'Arms clip.' },
            ],
        });
        expect(problems).toEqual([
            'robot: excludes an unknown dance polka',
            'robot: excludes salsa without a reason',
            'robot: excludes salsa twice',
            'robot: keeps fewer than 75% of the dances',
        ]);
    });
});
