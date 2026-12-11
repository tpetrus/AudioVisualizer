import { describe, expect, it } from 'vitest';
import { findProvenanceFlag } from './provenance';

describe('findProvenanceFlag', () => {
    it('flags rips, ports and game names with the quoted text', () => {
        expect(findProvenanceFlag(['Ripped from Fortnite'])).toContain('matched "Ripped"');
        expect(findProvenanceFlag(['a model extracted by me'])).toContain('extracted');
        expect(findProvenanceFlag(['ported to glb'])).toContain('ported');
        expect(findProvenanceFlag(['taken from the game'])).toContain('from the game');
        expect(findProvenanceFlag(['Made for ps4'])).toContain('ps4');
        expect(findProvenanceFlag(['Source Filmmaker model'])).toContain('Source Filmmaker');
    });
    it('passes plain descriptions and skips missing texts', () => {
        expect(findProvenanceFlag([undefined, '', 'A western cowboy with a hat, made in Blender.'])).toBeUndefined();
    });
});
