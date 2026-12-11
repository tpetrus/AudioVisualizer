// Text edits of characterRegistry.ts: two imports after the last character import, and an entry before the closing "];"
// of CHARACTER_REGISTRY. Prettier runs afterwards, so these only need to be valid and in the right place.

export interface RegistryEntryInput {
    id: string;
    title: string;
    kind: 'sourced' | 'fan-art';
    author: string;
    license: string;
    licenseVersion: string;
    licenseNote?: string;
    sourceUrl: string;
    modifiedNote: string;
    trademarkNote?: string;
    tinted: boolean;
}

export const camelId = (id: string): string => id.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

const quote = (text: string): string => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

export function registryEntryText(entry: RegistryEntryInput): string {
    const name = camelId(entry.id);
    const lines = [
        '    {',
        `        id: ${quote(entry.id)},`,
        `        title: ${quote(entry.title)},`,
        `        kind: ${quote(entry.kind)},`,
        `        author: ${quote(entry.author)},`,
        `        license: ${quote(entry.license)},`,
        `        licenseVersion: ${quote(entry.licenseVersion)},`,
        ...(entry.licenseNote ? [`        licenseNote: ${quote(entry.licenseNote)},`] : []),
        `        sourceUrl: ${quote(entry.sourceUrl)},`,
        `        modifiedNote: ${quote(entry.modifiedNote)},`,
        ...(entry.trademarkNote ? [`        trademarkNote: ${quote(entry.trademarkNote)},`] : []),
        `        urls: { model: ${name}ModelUrl, dances: ${name}DancesUrl },`,
        entry.tinted
            ? '        // The material named Skin in the model is the one the tint colors; the rest keep their colors.'
            : '        // One texture atlas paints the whole figure, so the Skin tint would repaint the clothes too; it is not tinted.',
        `        bodyMaterialNames: ${entry.tinted ? 'BODY_MATERIAL_NAMES' : '[]'},`,
        '    },',
    ];
    return lines.join('\n');
}

export function registryImportLines(id: string): string[] {
    const name = camelId(id);
    return [
        `import ${name}DancesUrl from './assets/characters/${id}/dances.glb?url';`,
        `import ${name}ModelUrl from './assets/characters/${id}/model.glb?url';`,
    ];
}

export function hasCharacter(source: string, id: string): boolean {
    return source.includes(`id: '${id}'`) || source.includes(`/characters/${id}/`);
}

// Throws when the id is taken or the file does not have the expected anchors.
export function insertCharacter(source: string, entry: RegistryEntryInput): string {
    if (hasCharacter(source, entry.id)) throw new Error(`characterRegistry.ts already has a character ${entry.id}`);
    const importPattern = /^import \w+ from '\.\/assets\/characters\/[^']+\?url';\r?$/gm;
    let lastImportEnd = -1;
    for (const match of source.matchAll(importPattern)) lastImportEnd = match.index + match[0].length;
    if (lastImportEnd < 0) throw new Error('characterRegistry.ts has no characters import to insert after');
    const start = source.indexOf('export const CHARACTER_REGISTRY');
    const close = start < 0 ? -1 : source.indexOf('\n];', start);
    if (close < 0) throw new Error('characterRegistry.ts has no closing "];" for CHARACTER_REGISTRY');
    const withImports =
        source.slice(0, lastImportEnd) + '\n' + registryImportLines(entry.id).join('\n') + source.slice(lastImportEnd);
    const shifted = close + registryImportLines(entry.id).join('\n').length + 1;
    return `${withImports.slice(0, shifted + 1)}${registryEntryText(entry)}\n${withImports.slice(shifted + 1)}`;
}
