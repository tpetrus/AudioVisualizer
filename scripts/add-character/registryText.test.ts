import { describe, expect, it } from 'vitest';
import { camelId, hasCharacter, insertCharacter, registryEntryText, type RegistryEntryInput } from './registryText';

const source = `import a from './assets/MakeHumanDances.glb?url';
import cowboyModelUrl from './assets/characters/cowboy/model.glb?url';

export const CHARACTER_REGISTRY: readonly CharacterEntry[] = [
    {
        id: 'cowboy',
    },
];

export function findCharacter() {}
`;
const entry: RegistryEntryInput = {
    id: 'mr-hero',
    title: "Hero's",
    kind: 'sourced',
    author: 'Ann',
    license: 'CC-BY',
    licenseVersion: '4.0',
    sourceUrl: 'https://x.test/m',
    modifiedNote: 'Converted.',
    tinted: true,
};

describe('registry text', () => {
    it('camel-cases ids', () => {
        expect(camelId('mr-incredible')).toBe('mrIncredible');
        expect(camelId('a-2b')).toBe('a2b');
    });
    it('writes an entry with optional fields and the tint comment', () => {
        const text = registryEntryText({ ...entry, licenseNote: 'L', trademarkNote: 'T', tinted: false });
        expect(text).toContain('title: "Hero\'s",');
        expect(text).toContain('licenseNote: "L",');
        expect(text).toContain('trademarkNote: "T",');
        expect(text).toContain('bodyMaterialNames: [],');
        expect(registryEntryText(entry)).toContain('bodyMaterialNames: BODY_MATERIAL_NAMES,');
        expect(registryEntryText(entry)).not.toContain('licenseNote');
    });
    it('inserts imports after the last character import and the entry before the closing bracket', () => {
        const out = insertCharacter(source, entry);
        const lines = out.split('\n');
        const last = lines.findIndex((l) => l.includes('cowboy/model.glb'));
        expect(lines[last + 1]).toContain("import mrHeroDancesUrl from './assets/characters/mr-hero/dances.glb?url';");
        expect(lines[last + 2]).toContain('mrHeroModelUrl');
        expect(out).toMatch(/id: 'cowboy',\n {4}\},\n {4}\{\n {8}id: "mr-hero",[\s\S]*\n {4}\},\n\];/);
        expect(out).toContain('export function findCharacter');
        expect(hasCharacter(out, 'mr-hero')).toBe(true);
    });
    it('refuses a taken id and a file without anchors', () => {
        expect(() => insertCharacter(source, { ...entry, id: 'cowboy' })).toThrow(/already/);
        expect(() => insertCharacter('export const CHARACTER_REGISTRY = [', entry)).toThrow(/import/);
        expect(() => insertCharacter(source.replace('\n];', ''), entry)).toThrow(/closing/);
    });

    it('keeps hostile text inside its string literal, on one line', () => {
        const author = "Eve';\nexport const pwned = true; //\u2028`x`\\";
        const text = registryEntryText({ ...entry, author, title: 'A\r\nB' });
        const line = text.split('\n').find((l) => l.trimStart().startsWith('author:'))!;
        // The literal parses back to the cleaned text: one line, no backticks, nothing outside the quotes.
        expect(
            JSON.parse(
                line
                    .trim()
                    .replace(/^author: /, '')
                    .replace(/,$/, ''),
            ),
        ).toBe("Eve'; export const pwned = true; // 'x'\\");
        expect(text).not.toMatch(/^export /m);
        expect(text).toContain('title: "A B",');
    });
});
