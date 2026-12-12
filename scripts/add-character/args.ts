// The command line of `npm run character:add`: parsed and checked in one place so every problem is reported before any
// Blender run, download or file write.

export type CharacterKind = 'sourced' | 'fan-art';
export type LicenseName = 'CC0' | 'CC-BY' | 'CC-BY-SA';

export const LICENSE_NAMES: readonly LicenseName[] = ['CC0', 'CC-BY', 'CC-BY-SA'];

export interface AddOptions {
    help: boolean;
    input: string;
    id: string;
    title: string;
    sketchfab?: string;
    author?: string;
    license?: LicenseName;
    licenseVersion?: string;
    sourceUrl?: string;
    kind: CharacterKind;
    trademarkNote?: string;
    licenseNote?: string;
    modifiedNote?: string;
    map?: string;
    skinMaterial?: string;
    noTint: boolean;
    maxMb: number;
    allowFlagged: boolean;
    dryRun: boolean;
    keepWork: boolean;
}

const VALUED = new Set([
    '--input',
    '--id',
    '--title',
    '--sketchfab',
    '--author',
    '--license',
    '--license-version',
    '--source-url',
    '--kind',
    '--trademark-note',
    '--license-note',
    '--modified-note',
    '--map',
    '--skin-material',
    '--max-mb',
]);
const FLAGS = new Set(['--no-tint', '--allow-flagged', '--dry-run', '--keep-work', '--help']);

export const KEBAB_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const INPUT_EXTENSION = /\.(glb|gltf|fbx)$/i;

export const USAGE = `npm run character:add -- --input <file.glb|.gltf|.fbx> --id <kebab-id> --title <Title>
    (--sketchfab <model url> | --author <name> --license CC0|CC-BY|CC-BY-SA --license-version <v> --source-url <https url>)
    [--kind sourced|fan-art] [--trademark-note <text>] [--license-note <text>] [--modified-note <text>]
    [--map <bone-map.json>] [--skin-material <material name> | --no-tint] [--max-mb 3] [--allow-flagged]
    [--dry-run] [--keep-work] [--help]

Converts a rigged character, builds and tunes its dances, and adds it to the dancing-character assets, the registry and
CREDITS.md. You must have checked the license on the source page yourself: the script only reads what it is told.
--dry-run does everything but write, and prints what it would write. See docs/agents/character-sourcing.md.`;

// Throws an Error listing every problem found, or returns the options.
export function parseArgs(argv: readonly string[]): AddOptions {
    const values = new Map<string, string>();
    const flags = new Set<string>();
    const problems: string[] = [];
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (FLAGS.has(arg)) {
            flags.add(arg);
        } else if (VALUED.has(arg)) {
            const value = argv[i + 1];
            if (value === undefined || value.startsWith('--')) problems.push(`${arg} needs a value`);
            else values.set(arg, value);
            i++;
        } else {
            problems.push(`unknown argument ${arg}`);
        }
    }
    if (flags.has('--help')) return { ...emptyOptions(), help: true };

    const get = (name: string) => values.get(name);
    for (const required of ['--input', '--id', '--title']) if (!get(required)) problems.push(`${required} is required`);
    const id = get('--id') ?? '';
    if (id && !KEBAB_ID.test(id)) problems.push(`--id ${id} must be kebab-case (letters, digits and single dashes)`);
    const input = get('--input') ?? '';
    if (input && !INPUT_EXTENSION.test(input)) problems.push('--input must be a .glb, .gltf or .fbx file');

    const license = get('--license');
    if (license !== undefined && !LICENSE_NAMES.includes(license as LicenseName)) {
        problems.push(`--license ${license} is not one of ${LICENSE_NAMES.join(', ')}`);
    }
    const sourceUrl = get('--source-url');
    if (sourceUrl !== undefined && !/^https:\/\/\S+$/.test(sourceUrl))
        problems.push('--source-url must be an https URL');
    const sketchfab = get('--sketchfab');
    if (sketchfab === undefined) {
        for (const name of ['--author', '--license', '--license-version', '--source-url']) {
            if (!get(name)) problems.push(`${name} is required without --sketchfab`);
        }
    }

    const kind = get('--kind') ?? 'sourced';
    if (kind !== 'sourced' && kind !== 'fan-art') problems.push(`--kind ${kind} must be sourced or fan-art`);
    if (kind === 'fan-art') {
        if (!get('--trademark-note')) problems.push('--kind fan-art needs --trademark-note (who owns the character)');
        if (!get('--license-note')) {
            problems.push("--kind fan-art needs --license-note (what the source's own files say about their terms)");
        }
    }

    const maxMb = Number(get('--max-mb') ?? '3');
    if (!(maxMb > 0)) problems.push('--max-mb must be a number above 0');
    if (flags.has('--no-tint') && get('--skin-material')) problems.push('--no-tint and --skin-material conflict');

    if (problems.length > 0) throw new Error(problems.join('\n'));
    return {
        help: false,
        input,
        id,
        title: get('--title') ?? '',
        sketchfab,
        author: get('--author'),
        license: license as LicenseName | undefined,
        licenseVersion: get('--license-version'),
        sourceUrl,
        kind: kind as CharacterKind,
        trademarkNote: get('--trademark-note'),
        licenseNote: get('--license-note'),
        modifiedNote: get('--modified-note'),
        map: get('--map'),
        skinMaterial: get('--skin-material'),
        noTint: flags.has('--no-tint'),
        maxMb,
        allowFlagged: flags.has('--allow-flagged'),
        dryRun: flags.has('--dry-run'),
        keepWork: flags.has('--keep-work'),
    };
}

function emptyOptions(): AddOptions {
    return {
        help: false,
        input: '',
        id: '',
        title: '',
        kind: 'sourced',
        noTint: false,
        maxMb: 3,
        allowFlagged: false,
        dryRun: false,
        keepWork: false,
    };
}
