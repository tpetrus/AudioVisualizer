import type { CharacterEntry } from './characterRegistry';

// The license part of the credit. An AI tool's output owned under a paid plan has no Creative Commons license to name,
// so it says how it was made instead; a CC BY export from such a tool names the tool after its license.
function licenseText(character: CharacterEntry): string {
    const generator = character.ai?.generator;
    if (character.license === 'ai-generated-owned') {
        return generator ? `an original character made with ${generator}.` : 'an original character.';
    }
    const license = `license ${character.license} ${character.licenseVersion}.`;
    return generator ? `${license} Original character made with ${generator}.` : license;
}

// The credit a Creative Commons license asks for: what the work is, who made it, under which license, that it was
// changed, and where the original is. Plain text; the only link goes to the source.
export function CharacterAttribution({ character }: { character: CharacterEntry }) {
    const credit = character.author ? `${character.title} by ${character.author}` : character.title;
    return (
        <p className="fixed bottom-2 left-2 max-w-md rounded-ui bg-surface-0/80 px-3 py-2 text-xs text-text">
            {credit}, {licenseText(character)} {character.modifiedNote}
            {character.licenseNote ? ` ${character.licenseNote}` : ''}
            {character.trademarkNote ? ` ${character.trademarkNote}` : ''}{' '}
            <a href={character.sourceUrl} className="underline" target="_blank" rel="noreferrer">
                Source
            </a>
        </p>
    );
}
