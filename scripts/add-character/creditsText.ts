// The CREDITS.md section of a new character, in the style of the existing "Characters/..." sections, and its insertion.

import { plainText } from './plainText';

export interface CreditsInput {
    id: string;
    title: string;
    kind: 'sourced' | 'fan-art';
    author: string;
    sourceUrl: string;
    sourceTitle?: string;
    fileName: string;
    fileBytes: number;
    fileSha256: string;
    snapshotDate: string;
    publishedAt?: string;
    license: string;
    licenseVersion: string;
    licenseNote?: string;
    trademarkNote?: string;
    blenderVersion: string;
    decimate?: number;
    // Set when the textures were kept below the default 1024 px.
    texturePx?: number;
    skinMaterial?: string;
    tuningLabel: string;
    modelBytes: number;
    modelSha256: string;
    dancesBytes: number;
    dancesSha256: string;
}

const ANCHOR = '# Enhanced graphics assets';

export function creditsSection(input: CreditsInput): string {
    // Every free-text field is one plain line, so nothing from outside can add Markdown structure to the file.
    const c: CreditsInput = {
        ...input,
        title: plainText(input.title),
        author: plainText(input.author),
        sourceTitle: input.sourceTitle === undefined ? undefined : plainText(input.sourceTitle),
        fileName: plainText(input.fileName),
        licenseNote: input.licenseNote === undefined ? undefined : plainText(input.licenseNote, 500),
        trademarkNote: input.trademarkNote === undefined ? undefined : plainText(input.trademarkNote, 500),
        skinMaterial: input.skinMaterial === undefined ? undefined : plainText(input.skinMaterial, 80),
    };
    const host = new URL(c.sourceUrl).host.replace(/^www\./, '');
    const hostName = host === 'sketchfab.com' ? 'Sketchfab' : host;
    const names = ['model.glb', 'dances.glb', 'bone-map.json', ...(c.tuningLabel === 'none' ? [] : ['tuning.json'])];
    const files = names.map((name, i) => (i === 0 ? `\`characters/${c.id}/${name}\`` : `\`${name}\``));
    const lines = [
        `## Characters/${c.id} (${c.title})`,
        '',
        `- Files: ${files.join(', ')}.`,
        `- Source: ${c.sourceTitle ? `"${c.sourceTitle}" by ` : ''}${c.author || 'an unnamed author'}, ${c.sourceUrl}, the downloaded file \`${c.fileName}\` (${c.fileBytes} bytes), snapshot ${c.snapshotDate}, sha256 \`${c.fileSha256}\`.${c.publishedAt ? ` Published ${c.publishedAt}.` : ''}`,
        `- License: ${c.license} ${c.licenseVersion}, as declared by the uploader (${hostName} does not verify it).${c.licenseNote ? ` ${c.licenseNote}` : ''}`,
        `- Modified: converted with \`scripts/blender-characters/convert.py\` (Blender ${c.blenderVersion}) and \`bone-map.json\` (the Mixamo map with the rig's own bone names${c.skinMaterial ? `; \`${c.skinMaterial}\` becomes the tinted \`Skin\`` : ''}), scaled to 1.68 m, textures kept at ${c.texturePx ?? 1024} px at most${c.decimate ? `, mesh decimated to ${c.decimate}` : ''}. The dances are the CMU clips above, retargeted with ${c.tuningLabel === 'none' ? 'no tuning' : `\`tuning.json\` (${c.tuningLabel})`}.`,
        ...(c.trademarkNote ? [`- Trademark: ${c.trademarkNote} The entry is removed on request.`] : []),
        `- Results: \`model.glb\` ${c.modelBytes} bytes sha256 \`${c.modelSha256}\`; \`dances.glb\` ${c.dancesBytes} bytes sha256 \`${c.dancesSha256}\`.`,
        `- Rebuild: \`npm run character:add -- --input ${c.fileName} --id ${c.id}\` with the same license flags (the script picks the tuning and decimation itself), or by hand as for the cowboy.`,
        '',
    ];
    return lines.join('\n');
}

export function insertCredits(source: string, section: string, id: string): string {
    if (source.includes(`## Characters/${id} (`)) throw new Error(`CREDITS.md already has a section for ${id}`);
    const at = source.indexOf(ANCHOR);
    if (at < 0) throw new Error(`CREDITS.md has no "${ANCHOR}" heading to insert before`);
    return `${source.slice(0, at)}${section}\n${source.slice(at)}`;
}
