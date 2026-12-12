// `npm run character:add`: converts a rigged character, builds and tunes its dances, and adds it to the project. The
// decisions live in the small modules next to this file (each with its own spec); this file only runs Blender, the dance
// build and the file writes, in order. Run from the repository root.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { CMU_FILES } from '../dancing-character-dances/manifests';
import { fetchVerified, readVerified } from '../dancing-character-dances/inputs';
import { USAGE, parseArgs, type AddOptions } from './args';
import { generateBoneMap, type GeneratedMap, type Preset } from './boneMap';
import { creditsSection, insertCredits } from './creditsText';
import { findProvenanceFlag } from './provenance';
import { hasCharacter, insertCharacter, registryEntryText, type RegistryEntryInput } from './registryText';
import { fetchModel, type SourceMeta } from './sketchfab';
import { chooseTint, type TintChoice } from './tint';
import { CONVERT_LADDER, buildLadder, type Candidate, type DanceTuningJson } from './tuningLadder';

const ROOT = process.cwd();
const CHARACTERS = join(ROOT, 'app/features/visualizers/dancing-character/assets/characters');
const REGISTRY = join(ROOT, 'app/features/visualizers/dancing-character/characterRegistry.ts');
const CREDITS = join(ROOT, 'app/features/visualizers/dancing-character/assets/CREDITS.md');
const BLENDER = process.env.BLENDER ?? 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe';
const BLENDER_FLAGS = ['--factory-startup', '--disable-autoexec', '--background'];
const CMU_CACHE = join(ROOT, 'node_modules/.cache/cmu-mocap');
const DANCE_BUILD = join(ROOT, 'node_modules/.cache/build-dances.mjs');
const DEFAULT_MODIFIED =
    'Converted to glTF, rig rebuilt on the MakeHuman skeleton, {textures}{decimate}. Dances retargeted from CMU motion capture.';

const log = (message: string) => console.log(message);
const sha256 = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');

function run(command: string, args: string[]): { status: number; output: string } {
    const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, cwd: ROOT });
    if (result.error) throw new Error(`could not run ${command}: ${result.error.message}`);
    return { status: result.status ?? 1, output: `${result.stdout}${result.stderr}` };
}

const node = (script: string, args: string[]) => run(process.execPath, [script, ...args]);
const blender = (script: string, args: string[]) =>
    run(BLENDER, [...BLENDER_FLAGS, '--python', join(ROOT, 'scripts/blender-characters', script), '--', ...args]);

async function resolveSource(options: AddOptions): Promise<SourceMeta> {
    const fromApi = options.sketchfab ? await fetchModel(options.sketchfab) : undefined;
    const license = options.license ?? fromApi?.license;
    const sourceUrl = options.sourceUrl ?? fromApi?.sourceUrl;
    const licenseVersion = options.licenseVersion ?? fromApi?.licenseVersion;
    const author = options.author ?? fromApi?.author;
    if (!license || !sourceUrl || !licenseVersion || author === undefined)
        throw new Error('license information is incomplete');
    return { ...fromApi, author, license, licenseVersion, sourceUrl };
}

async function ensureCmuInputs(): Promise<void> {
    mkdirSync(CMU_CACHE, { recursive: true });
    for (const name of Object.keys(CMU_FILES)) {
        try {
            readVerified(CMU_CACHE, name);
        } catch {
            log(`downloading CMU ${name}`);
            writeFileSync(join(CMU_CACHE, name), await fetchVerified(name));
        }
    }
}

function convert(options: AddOptions, input: string, mapPath: string, out: string) {
    for (const { decimate, texturePx } of CONVERT_LADDER) {
        const args = [
            '--input',
            input,
            '--map',
            mapPath,
            '--keep-textures',
            '--max-mb',
            String(options.maxMb),
            '--out',
            out,
        ];
        if (decimate !== undefined) args.push('--decimate', String(decimate));
        if (texturePx !== undefined) args.push('--texture-px', String(texturePx));
        const label = [
            decimate === undefined ? '' : `decimate ${decimate}`,
            texturePx === undefined ? '' : `textures ${texturePx} px`,
        ].filter(Boolean);
        log(`converting${label.length ? ` (${label.join(', ')})` : ''}`);
        const result = blender('convert.py', args);
        if (result.status === 0) return { decimate, texturePx, output: result.output };
        if (!/lowest subdivision level/.test(result.output))
            throw new Error(`convert.py failed:\n${tail(result.output)}`);
    }
    throw new Error(
        `the model is over ${options.maxMb} MB even at the end of the conversion ladder (${CONVERT_LADDER.length} steps)`,
    );
}

const tail = (text: string, lines = 25): string => text.trim().split(/\r?\n/).slice(-lines).join('\n');

function tryDances(work: string, model: string, candidate: Candidate): { ok: boolean; output: string } {
    for (const name of ['tuning.json', 'dances.glb']) rmSync(join(work, name), { force: true });
    if (candidate.tuning) writeFileSync(join(work, 'tuning.json'), `${JSON.stringify(candidate.tuning, null, 2)}\n`);
    const result = node(DANCE_BUILD, [CMU_CACHE, '--model', model]);
    return {
        ok: result.status === 0 && result.output.includes('ok: 4 clips pass the hard rules'),
        output: result.output,
    };
}

function readJson<T>(path: string): T {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
}

async function main(): Promise<void> {
    // npm on Windows runs the script through cmd.exe, which turns each space in a quoted value into a caret-wrapped
    // word ("Two Words" arrives as "^Two^ Words^"). No value here legitimately holds a caret, so they are removed.
    const argv = process.argv.slice(2).map((arg) => (process.platform === 'win32' ? arg.replaceAll('^', '') : arg));
    const options = parseArgs(argv);
    if (options.help) return log(USAGE);
    const input = resolve(options.input);
    if (!existsSync(input)) throw new Error(`${input} does not exist`);
    if (hasCharacter(readFileSync(REGISTRY, 'utf8'), options.id) || existsSync(join(CHARACTERS, options.id))) {
        throw new Error(`a character ${options.id} already exists (registry or folder)`);
    }

    const source = await resolveSource(options);
    const flagged = findProvenanceFlag([options.title, source.sourceTitle, source.description]);
    if (flagged && !options.allowFlagged) {
        throw new Error(
            `the source looks ripped or ported: ${flagged}. Check its provenance, then pass --allow-flagged.`,
        );
    }
    log(`source: ${source.author} | ${source.license} ${source.licenseVersion} | ${source.sourceUrl}`);
    log('REMINDER: you must have read the license on the source page yourself; this script cannot verify it.');

    const work = mkdtempSync(join(tmpdir(), 'add-character-'));
    const written: string[] = [];
    const registryBefore = readFileSync(REGISTRY, 'utf8');
    const creditsBefore = readFileSync(CREDITS, 'utf8');
    let success = false;
    try {
        log('reading the rig');
        const rigPath = join(work, 'rig.json');
        const listed = blender('list_rig.py', ['--input', input, '--out', rigPath]);
        if (listed.status !== 0) throw new Error(`list_rig.py failed:\n${tail(listed.output)}`);
        const rig = readJson<{ blender: string; bones: { name: string }[]; materials: string[] }>(rigPath);

        const tint: TintChoice = chooseTint({
            noTint: options.noTint,
            skinMaterial: options.skinMaterial,
            materials: rig.materials,
        });
        if (tint.note) log(tint.note);
        const sourceLabel = options.sketchfab ?? basename(input);
        const boneMap: GeneratedMap = options.map
            ? readJson<GeneratedMap>(resolve(options.map))
            : generateBoneMap(
                  readJson<Preset>(join(ROOT, 'scripts/blender-characters/maps/mixamo.json')),
                  rig.bones,
                  options.id,
                  sourceLabel,
                  tint.skinMaterial,
              );
        if (options.map && tint.skinMaterial) boneMap.skin_material = tint.skinMaterial;
        const mapPath = join(work, 'bone-map.json');
        writeFileSync(mapPath, `${JSON.stringify(boneMap, null, 2)}\n`);

        const model = join(work, 'model.glb');
        const converted = convert(options, input, mapPath, model);
        // An untinted character (one atlas) has no Skin material, which is expected, so the check skips only that part.
        const check = run('python', [
            '-I',
            'scripts/blender-characters/check_glb.py',
            model,
            '--max-mb',
            String(options.maxMb),
            ...(tint.tinted ? [] : ['--no-skin']),
        ]);
        if (check.status !== 0) throw new Error(`check_glb.py failed:\n${tail(check.output)}`);

        log('preparing the dance build');
        await ensureCmuInputs();
        const built = run(process.execPath, [
            'node_modules/esbuild/bin/esbuild',
            'scripts/dancing-character-dances/build.ts',
            '--bundle',
            '--platform=node',
            '--format=esm',
            '--packages=external',
            '--log-level=warning',
            `--outfile=${DANCE_BUILD}`,
        ]);
        if (built.status !== 0) throw new Error(`building the dance builder failed:\n${tail(built.output)}`);
        const tuningOf = (id: string) => readJson<DanceTuningJson>(join(CHARACTERS, id, 'tuning.json'));
        const ladder = buildLadder(tuningOf('wario'), tuningOf('mr-incredible'));
        const failures: string[] = [];
        let chosen: Candidate | undefined;
        for (const candidate of ladder) {
            log(`building dances with tuning: ${candidate.label}`);
            const attempt = tryDances(work, model, candidate);
            if (attempt.ok) {
                chosen = candidate;
                break;
            }
            failures.push(
                `--- ${candidate.label}\n${
                    attempt.output
                        .split(/\r?\n/)
                        .filter((l) => /FAIL|rror/.test(l))
                        .join('\n') || tail(attempt.output)
                }`,
            );
        }
        if (!chosen) throw new Error(`no tuning passed the dance build:\n${failures.join('\n')}`);

        const fileBytes = statSync(input).size;
        const modelBytes = statSync(model).size;
        const dances = join(work, 'dances.glb');
        const entryInput: RegistryEntryInput = {
            id: options.id,
            title: options.title,
            kind: options.kind,
            author: source.author,
            license: source.license,
            licenseVersion: source.licenseVersion,
            licenseNote: options.licenseNote,
            sourceUrl: source.sourceUrl,
            modifiedNote:
                options.modifiedNote ??
                DEFAULT_MODIFIED.replace(
                    '{textures}',
                    converted.texturePx ? `textures downscaled to ${converted.texturePx} px` : 'texture downscaled',
                ).replace('{decimate}', converted.decimate ? ', mesh simplified' : ''),
            trademarkNote: options.trademarkNote,
            tinted: tint.tinted,
        };
        const credits = creditsSection({
            ...entryInput,
            sourceTitle: source.sourceTitle,
            fileName: basename(input),
            fileBytes,
            fileSha256: sha256(input),
            snapshotDate: new Date().toISOString().slice(0, 10),
            publishedAt: source.publishedAt,
            blenderVersion: rig.blender,
            decimate: converted.decimate,
            texturePx: converted.texturePx,
            skinMaterial: tint.skinMaterial,
            tuningLabel: chosen.label,
            modelBytes,
            modelSha256: sha256(model),
            dancesBytes: statSync(dances).size,
            dancesSha256: sha256(dances),
        });
        const newRegistry = insertCharacter(registryBefore, entryInput);
        const newCredits = insertCredits(creditsBefore, credits, options.id);

        log(
            `\nmodel ${modelBytes} bytes, decimate ${converted.decimate ?? 'none'}, tuning ${chosen.label}, ${tint.tinted ? `tinted (${tint.skinMaterial})` : 'not tinted'}`,
        );
        log(`registry entry:\n${registryEntryText(entryInput)}\n\nCREDITS.md section:\n${credits}`);
        const folder = join(CHARACTERS, options.id);
        if (options.dryRun) {
            log(
                `dry run: would write ${folder}/{model.glb,dances.glb,bone-map.json${chosen.tuning ? ',tuning.json' : ''}}, the registry entry and the CREDITS.md section`,
            );
            success = true;
            return;
        }

        mkdirSync(folder, { recursive: true });
        written.push(folder);
        copyFileSync(model, join(folder, 'model.glb'));
        copyFileSync(dances, join(folder, 'dances.glb'));
        writeFileSync(join(folder, 'bone-map.json'), `${JSON.stringify(boneMap, null, 2)}\n`);
        if (chosen.tuning) writeFileSync(join(folder, 'tuning.json'), `${JSON.stringify(chosen.tuning, null, 2)}\n`);
        writeFileSync(REGISTRY, newRegistry);
        writeFileSync(CREDITS, newCredits);

        const touched = [
            REGISTRY,
            CREDITS,
            join(folder, 'bone-map.json'),
            ...(chosen.tuning ? [join(folder, 'tuning.json')] : []),
        ];
        const pretty = node('node_modules/prettier/bin/prettier.cjs', ['--write', ...touched]);
        if (pretty.status !== 0) throw new Error(`prettier failed:\n${tail(pretty.output)}`);
        const specs = node('node_modules/vitest/vitest.mjs', [
            'run',
            'app/features/visualizers/dancing-character/characterRegistry.test.ts',
            'app/features/visualizers/dancing-character/characterAssets.test.ts',
        ]);
        if (specs.status !== 0) throw new Error(`the registry specs failed:\n${tail(specs.output, 40)}`);
        success = true;
        log(
            `\nadded ${options.id}. Next: look at it in npm run dev, run the gates in AGENTS.md (format, lint, typecheck, test:coverage, build, test:e2e), open a feat PR with screenshots.`,
        );
    } finally {
        if (!success && written.length > 0 && !options.keepWork) {
            for (const path of written) rmSync(path, { recursive: true, force: true });
            writeFileSync(REGISTRY, registryBefore);
            writeFileSync(CREDITS, creditsBefore);
            log('reverted everything it wrote');
        }
        if (options.keepWork) log(`work files kept in ${work}`);
        else rmSync(work, { recursive: true, force: true });
    }
}

main().catch((error: unknown) => {
    console.error(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
});
