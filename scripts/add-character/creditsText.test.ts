import { describe, expect, it } from 'vitest';
import { creditsSection, insertCredits, type CreditsInput } from './creditsText';

const input: CreditsInput = {
    id: 'mr-hero',
    title: 'Mr Hero',
    kind: 'sourced',
    author: 'Ann',
    sourceUrl: 'https://sketchfab.com/3d-models/x-abc',
    sourceTitle: 'Hero',
    fileName: 'hero.glb',
    fileBytes: 10,
    fileSha256: 'aa',
    snapshotDate: '2026-12-11',
    publishedAt: '2022-04-24',
    license: 'CC-BY',
    licenseVersion: '4.0',
    blenderVersion: '5.3.0',
    skinMaterial: 'Body',
    tuningLabel: "Mr Incredible's",
    modelBytes: 20,
    modelSha256: 'bb',
    dancesBytes: 30,
    dancesSha256: 'cc',
};

describe('credits text', () => {
    it('writes the source, license, modifications and results', () => {
        const text = creditsSection({ ...input, decimate: 0.5 });
        expect(text).toContain('## Characters/mr-hero (Mr Hero)');
        expect(text).toContain('`characters/mr-hero/model.glb`, `dances.glb`, `bone-map.json`, `tuning.json`');
        expect(text).toContain('"Hero" by Ann, https://sketchfab.com/3d-models/x-abc');
        expect(text).toContain('Published 2022-04-24.');
        expect(text).toContain('CC-BY 4.0, as declared by the uploader (Sketchfab does not verify it).');
        expect(text).toContain('(Blender 5.3.0)');
        expect(text).toContain('`Body` becomes the tinted `Skin`');
        expect(text).toContain('mesh decimated to 0.5');
        expect(text).toContain('`model.glb` 20 bytes sha256 `bb`');
    });
    it('records a smaller texture size only when one was used', () => {
        expect(creditsSection(input)).toContain('textures kept at 1024 px at most');
        expect(creditsSection({ ...input, texturePx: 512 })).toContain('textures kept at 512 px at most');
    });
    it('omits tuning, trademark and optional parts, and adds notes when given', () => {
        const text = creditsSection({
            ...input,
            sourceUrl: 'https://other.test/m',
            sourceTitle: undefined,
            author: '',
            publishedAt: undefined,
            skinMaterial: undefined,
            tuningLabel: 'none',
            licenseNote: 'Fan art.',
            trademarkNote: 'Owned by X.',
        });
        expect(text).not.toContain('tuning.json');
        expect(text).toContain('no tuning');
        expect(text).toContain('an unnamed author');
        expect(text).toContain('other.test does not verify it). Fan art.');
        expect(text).toContain('- Trademark: Owned by X. The entry is removed on request.');
    });
    it('inserts before the next heading and refuses duplicates', () => {
        const source = '## Characters/a (A)\n\n# Enhanced graphics assets\n';
        const out = insertCredits(source, 'SECTION\n', 'b');
        expect(out).toBe('## Characters/a (A)\n\nSECTION\n\n# Enhanced graphics assets\n');
        expect(() => insertCredits(source, 's', 'a')).toThrow(/already/);
        expect(() => insertCredits('nothing', 's', 'b')).toThrow(/Enhanced/);
    });
});
