import { BODY_MATERIAL_NAMES, DANCES, type DanceId } from './dancingCharacterConfig';
import dancesUrl from './assets/MakeHumanDances.glb?url';
import modelUrl from './assets/MakeHumanDancer.glb?url';
import warioDancesUrl from './assets/characters/wario/dances.glb?url';
import warioModelUrl from './assets/characters/wario/model.glb?url';
import mrIncredibleDancesUrl from './assets/characters/mr-incredible/dances.glb?url';
import mrIncredibleModelUrl from './assets/characters/mr-incredible/model.glb?url';
import cowboyDancesUrl from './assets/characters/cowboy/dances.glb?url';
import cowboyModelUrl from './assets/characters/cowboy/model.glb?url';
import manInCoatDancesUrl from './assets/characters/man-in-coat/dances.glb?url';
import manInCoatModelUrl from './assets/characters/man-in-coat/model.glb?url';

// Where a character comes from. "fan-art" is someone else's rendition of a character they do not own, shipped only with a
// trademark note and an honest note on the source's own license terms, and removed on request. "ai-generated" is an
// original design made with a text or image to 3D tool, which must record how it was made (see `AiProvenance`).
export type CharacterKind = 'sourced' | 'fan-art' | 'ai-generated';

// "ai-generated-owned" is an AI tool's output owned outright under a paid plan's terms: not a Creative Commons grant,
// so the provenance below is what backs it. A free-tier export that the tool licenses as CC BY uses "CC-BY" instead.
export type CharacterLicense = 'CC0' | 'CC-BY' | 'CC-BY-SA' | 'ai-generated-owned';

export const CHARACTER_LICENSES: readonly CharacterLicense[] = ['CC0', 'CC-BY', 'CC-BY-SA', 'ai-generated-owned'];

// How an AI-generated character was made, recorded when it is added because the tool's terms can change later.
export interface AiProvenance {
    // The tool, for example "Meshy" or "Tripo".
    generator: string;
    // The plan the character was made on, which decides who owns the output.
    plan: string;
    termsUrl: string;
    // The day the terms were read (YYYY-MM-DD).
    termsDate: string;
    // sha256 of the saved copy of the terms page, so a later reader can check which terms applied.
    termsSha256: string;
    // The prompt as typed, so the design can be shown to be original.
    prompt: string;
    // Where a reference image came from, when one was used.
    referenceImage?: string;
}

// A dance this character's dances file leaves out, and why (for example a pose its rig cannot reach).
export interface ExcludedDance {
    id: DanceId;
    reason: string;
}

export interface CharacterEntry {
    id: string;
    // Shown in the Character select and in the attribution.
    title: string;
    kind: CharacterKind;
    // Empty when the model has no individual author (MakeHuman is credited to its project).
    author: string;
    license: CharacterLicense;
    licenseVersion: string;
    // What the source's own files say about their terms when that differs from the license label.
    licenseNote?: string;
    sourceUrl: string;
    // What was changed from the original, in one sentence, as the license asks.
    modifiedNote: string;
    trademarkNote?: string;
    ai?: AiProvenance;
    excludedDances?: readonly ExcludedDance[];
    urls: { model: string; dances: string };
    // The materials the Skin tint colors. Empty for a character painted with one texture atlas, which the tint would
    // paint over whole, so it is not tinted.
    bodyMaterialNames: readonly string[];
}

export const DEFAULT_CHARACTER_ID = 'makehuman';

// MakeHuman first: it is the default and the fallback when another character fails to load.
export const CHARACTER_REGISTRY: readonly CharacterEntry[] = [
    {
        id: DEFAULT_CHARACTER_ID,
        title: 'MakeHuman',
        kind: 'sourced',
        author: '',
        license: 'CC0',
        licenseVersion: '1.0',
        sourceUrl: 'https://github.com/makehumancommunity/makehuman',
        modifiedNote:
            'Converted to glTF, fitted with an outfit, skinned to one skeleton, materials rebuilt. Dances retargeted from CMU motion capture.',
        urls: { model: modelUrl, dances: dancesUrl },
        bodyMaterialNames: BODY_MATERIAL_NAMES,
    },
    {
        id: 'mr-incredible',
        title: 'Mr Incredible',
        kind: 'fan-art',
        author: 'Crias',
        license: 'CC-BY',
        licenseVersion: '3.0',
        licenseNote: 'The source file says it is fan art and may not be used commercially.',
        sourceUrl: 'https://blendswap.com/blend/11590',
        modifiedNote:
            'Converted to glTF, rig rebuilt on the MakeHuman skeleton, materials rebuilt. Dances retargeted from CMU motion capture.',
        trademarkNote: 'Mr Incredible is a character of Disney/Pixar; this is unofficial fan art.',
        urls: { model: mrIncredibleModelUrl, dances: mrIncredibleDancesUrl },
        // The only skin-colored part of the model is the face; the rest is his costume.
        bodyMaterialNames: BODY_MATERIAL_NAMES,
    },
    {
        id: 'wario',
        title: 'Wario',
        kind: 'fan-art',
        author: 'Bagiryu',
        license: 'CC0',
        licenseVersion: '1.0',
        licenseNote:
            'Labeled CC0 by the uploader, but the source file says it is fan art and may not be used commercially.',
        sourceUrl: 'https://blendswap.com/blend/10017',
        modifiedNote:
            'Converted to glTF, rig rebuilt on the MakeHuman skeleton, materials rebuilt. Dances retargeted from CMU motion capture.',
        trademarkNote: 'Wario is a character of Nintendo; this is unofficial fan art.',
        urls: { model: warioModelUrl, dances: warioDancesUrl },
        bodyMaterialNames: BODY_MATERIAL_NAMES,
    },
    {
        id: 'cowboy',
        title: 'Cowboy',
        kind: 'sourced',
        author: 'human being (stevedaman)',
        license: 'CC-BY',
        licenseVersion: '4.0',
        sourceUrl: 'https://sketchfab.com/3d-models/western-cowboy-rigged-160bf043b71c458984c81c717b7483c9',
        modifiedNote:
            'Converted to glTF, rig rebuilt on the MakeHuman skeleton, texture downscaled. Dances retargeted from CMU motion capture.',
        urls: { model: cowboyModelUrl, dances: cowboyDancesUrl },
        // One texture atlas paints the whole figure, so the Skin tint would repaint his clothes too; he is not tinted.
        bodyMaterialNames: [],
    },
    {
        id: 'man-in-coat',
        title: 'Man in Coat',
        kind: 'sourced',
        author: 'Saitam',
        license: 'CC-BY',
        licenseVersion: '4.0',
        licenseNote: 'Made with the Adobe Fuse character creator, as its author says.',
        sourceUrl: 'https://sketchfab.com/3d-models/man-in-coat-human-rigged-model-cd71038373d5427099a7970f1a1af2df',
        modifiedNote:
            'Converted to glTF, rig rebuilt on the MakeHuman skeleton, mesh simplified, textures downscaled. Dances retargeted from CMU motion capture.',
        urls: { model: manInCoatModelUrl, dances: manInCoatDancesUrl },
        // His body material (face and hands) is the Skin the tint colors; the coat, trousers, hat and shoes keep theirs.
        bodyMaterialNames: BODY_MATERIAL_NAMES,
    },
];

export function findCharacter(
    id: string,
    registry: readonly CharacterEntry[] = CHARACTER_REGISTRY,
): CharacterEntry | undefined {
    return registry.find((entry) => entry.id === id);
}

// At least this share of the dances must remain once a character's exclusions are taken out.
export const MIN_KEPT_DANCE_SHARE = 0.75;

const HTTPS = /^https:\/\/\S+$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SHA256 = /^[0-9a-f]{64}$/;

function blank(value: string | undefined): boolean {
    return value === undefined || value.trim() === '';
}

// Every problem with an entry's metadata, as sentences naming the entry; empty when it may ship. The registry spec
// runs it over every entry, so an entry without its license, credit or provenance cannot merge.
export function validateCharacterEntry(entry: CharacterEntry): string[] {
    const problems: string[] = [];
    const add = (problem: string) => problems.push(`${entry.id || '(no id)'}: ${problem}`);

    if (blank(entry.id)) add('has no id');
    if (blank(entry.title)) add('has no title');
    if (!CHARACTER_LICENSES.includes(entry.license)) add('has no known license');
    // An owned AI output has no license version; its terms date stands in for one.
    if (entry.license !== 'ai-generated-owned' && blank(entry.licenseVersion)) add('has no license version');
    if (!HTTPS.test(entry.sourceUrl)) add('has no https source URL');
    if (blank(entry.modifiedNote)) add('has no modified note');
    // Every license but CC0 asks for a credit, so only a CC0 entry may leave the author empty.
    if (entry.license !== 'CC0' && blank(entry.author)) add('has no author');
    if (blank(entry.urls.model) || blank(entry.urls.dances)) add('has no model or dances file');

    if (entry.kind === 'fan-art') {
        if (blank(entry.trademarkNote)) add('is fan art without a trademark note');
        if (blank(entry.licenseNote)) add("is fan art without a note on the source's own license terms");
    }
    if (entry.license === 'ai-generated-owned' && entry.kind !== 'ai-generated') {
        add('uses the ai-generated-owned license but is not ai-generated');
    }
    if (entry.kind === 'ai-generated') {
        const ai = entry.ai;
        if (!ai) {
            add('is ai-generated without its provenance');
        } else {
            if (blank(ai.generator)) add('has no AI generator');
            if (blank(ai.plan)) add('has no AI plan');
            if (!HTTPS.test(ai.termsUrl)) add('has no https terms URL');
            if (!ISO_DATE.test(ai.termsDate)) add('has no terms date (YYYY-MM-DD)');
            if (!SHA256.test(ai.termsSha256)) add('has no sha256 of the saved terms');
            if (blank(ai.prompt)) add('has no prompt record');
        }
        if (entry.license !== 'ai-generated-owned' && entry.license !== 'CC-BY') {
            add('is ai-generated but licensed neither ai-generated-owned nor CC-BY');
        }
    } else if (entry.ai) {
        add('has AI provenance but is not ai-generated');
    }

    const excluded = entry.excludedDances ?? [];
    const known = new Set<string>(DANCES.map((dance) => dance.id));
    const ids = new Set<string>();
    for (const dance of excluded) {
        if (!known.has(dance.id)) add(`excludes an unknown dance ${dance.id}`);
        if (ids.has(dance.id)) add(`excludes ${dance.id} twice`);
        ids.add(dance.id);
        if (blank(dance.reason)) add(`excludes ${dance.id} without a reason`);
    }
    if (DANCES.length - ids.size < Math.ceil(DANCES.length * MIN_KEPT_DANCE_SHARE)) {
        add(`keeps fewer than ${MIN_KEPT_DANCE_SHARE * 100}% of the dances`);
    }
    return problems;
}
