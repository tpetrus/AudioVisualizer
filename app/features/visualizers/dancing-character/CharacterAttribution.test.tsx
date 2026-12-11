// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CharacterAttribution } from './CharacterAttribution';
import type { CharacterEntry } from './characterRegistry';

const entry: CharacterEntry = {
    id: 'robot',
    title: 'Robot',
    kind: 'fan-art',
    author: 'Ada Maker',
    license: 'CC-BY',
    licenseVersion: '4.0',
    sourceUrl: 'https://example.test/robot',
    modifiedNote: 'Converted to glTF.',
    licenseNote: 'The source says not for commercial use.',
    trademarkNote: 'Robot is a trademark of Example Inc.',
    urls: { model: 'm.glb', dances: 'd.glb' },
    bodyMaterialNames: ['Skin'],
};

describe('CharacterAttribution', () => {
    it('shows title, author, license with version, the modified note, the trademark note and a source link', () => {
        render(<CharacterAttribution character={entry} />);

        expect(screen.getByText(/Robot by Ada Maker, license CC-BY 4\.0\./)).toBeInTheDocument();
        expect(screen.getByText(/Converted to glTF\./)).toBeInTheDocument();
        expect(screen.getByText(/Robot is a trademark of Example Inc\./)).toBeInTheDocument();
        expect(screen.getByText(/The source says not for commercial use\./)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Source' })).toHaveAttribute('href', 'https://example.test/robot');
    });

    it('leaves out the author and the trademark note when there are none', () => {
        render(
            <CharacterAttribution
                character={{ ...entry, author: '', trademarkNote: undefined, licenseNote: undefined }}
            />,
        );

        expect(screen.getByText(/^Robot, license CC-BY 4\.0\./)).toBeInTheDocument();
        expect(screen.queryByText(/trademark|commercial/)).not.toBeInTheDocument();
    });

    const ai = {
        generator: 'Meshy',
        plan: 'Pro',
        termsUrl: 'https://example.test/terms',
        termsDate: '2026-12-01',
        termsSha256: 'a'.repeat(64),
        prompt: 'A friendly robot.',
    };

    it('names the tool instead of a license for an owned AI-generated character', () => {
        render(
            <CharacterAttribution
                character={{ ...entry, kind: 'ai-generated', license: 'ai-generated-owned', licenseVersion: '', ai }}
            />,
        );

        expect(screen.getByText(/Robot by Ada Maker, an original character made with Meshy\./)).toBeInTheDocument();
        expect(screen.queryByText(/license/)).not.toBeInTheDocument();
    });

    it('says an owned AI character is original even without its provenance', () => {
        render(<CharacterAttribution character={{ ...entry, license: 'ai-generated-owned', licenseVersion: '' }} />);

        expect(screen.getByText(/Robot by Ada Maker, an original character\./)).toBeInTheDocument();
    });

    it('names the tool after the license of a CC BY AI export', () => {
        render(<CharacterAttribution character={{ ...entry, kind: 'ai-generated', ai }} />);

        expect(screen.getByText(/license CC-BY 4\.0\. Original character made with Meshy\./)).toBeInTheDocument();
    });
});
