// The BassPresence report (follow-up FU10 of docs/plans/bass-isolation-r3): runs the app's BassPresence over WAVs the way the
// hub does (AGC, the worklet's frame analysis, the loudest low band and the loudest upper band per frame) and scores its
// presence against the bass-absent spans of tapped `.bass.json` labels: the share of bass-present time at weight >= 0.8
// and of bass-absent time at weight < 0.2, after a 3 s warm-up. `--set NAME=VALUE` overrides a bassConfig.ts constant for
// the run (the program re-bundles itself with the override, as the scorecard does). Dev only: nothing under app/ imports it.
//
// Build and run (no package.json script on purpose):
//   npx esbuild scripts/bass-lab/presence.ts --bundle --platform=node --format=esm --packages=external --log-level=warning --outfile=node_modules/.cache/bass-presence.mjs && node node_modules/.cache/bass-presence.mjs [options]

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { BandOnsets } from '../../app/features/rhythm/bandOnsets';
import { BASS_PRESENCE_FULL, BASS_PRESENCE_LOW_BAND_COUNT } from '../../app/features/rhythm/bass/bassConfig';
import { BassPresence } from '../../app/features/rhythm/bass/bassPresence';
import { OnsetExtractor } from '../../app/features/rhythm/onsetExtractor';
import { FFT_SIZE, HUB_BAND_COUNT } from '../../app/features/rhythm/rhythmConfig';
import { parseBassSidecar } from '../ground-truth/bassSidecar';
import { parseOverride, type Override } from '../rhythm-tools/ablate';
import { createOverridePlugin } from '../rhythm-tools/ablatePlugin';
import { readWav } from '../rhythm-tools/wav';
import { applyAgc } from '../scorecard/engine/agc';
import { measureBassTrack } from '../scorecard/bassCells';
import { replayPcm, RENDER_HZ } from '../scorecard/engine/replay';
import { BASS_GENRES } from '../ground-truth/bassSidecarTypes';
import { COLUMNS, formatRow, meanRow, ROW_HEADER, rowOf, type Row } from './labRun';
import { isAbsent, presenceWindows, scorePresence } from './presenceScore';

const USAGE = `Usage: node bass-presence.mjs [--dir <folder> --tracks a,b [--labels <folder>]] [--corpus <folder> [--split heldout]] [--set NAME=VALUE]... [--trace SECONDS]

--dir     folder with <track>.wav
--tracks  track names without extension, comma separated (each needs <track>.bass.json in --labels)
--labels  folder with the .bass.json files (default: --dir)
--set     override a constant of bassConfig.ts for the run (repeatable)
--corpus  folder of generated mixes (npm run bass:corpus): also print the legacyNormalized figures (the presence-weighted kick
          and bassline layers) of the mixes of --split, as the mean per genre and over the genres
--split   tuning, heldout or all (default heldout), for --corpus
--trace   also print, per window of this many seconds, the mean presence, the tapped present share and the stage values
          (low power, upper power, strength, reference) so a stretch where the presence misreads can be explained`;

const SELF_ENV = 'BASS_PRESENCE_CHILD';

interface Inside {
    low: number;
    upper: number;
    reference: number;
}

// One frame of the hub's view: its time and the loudest low and upper band energies.
interface Frame {
    time: number;
    low: number;
    upper: number;
}

function frameEnergies(samples: Float32Array, sampleRate: number): Frame[] {
    const extractor = new OnsetExtractor(sampleRate);
    const onsets = new BandOnsets(sampleRate, extractor.frameRate);
    const frames: Frame[] = [];
    for (let offset = 0; offset < samples.length; offset += 512) {
        extractor.push(samples.subarray(offset, Math.min(samples.length, offset + 512)), (frame) => {
            const time = (frame.endSample - FFT_SIZE / 2) / sampleRate;
            onsets.push(frame, time, () => {});
            let low = 0;
            let upper = 0;
            for (let b = 0; b < HUB_BAND_COUNT; b++) {
                const value = onsets.energy[b];
                if (b < BASS_PRESENCE_LOW_BAND_COUNT) low = Math.max(low, value);
                else upper = Math.max(upper, value);
            }
            frames.push({ time, low, upper });
        });
    }
    return frames;
}

// The presence per render tick: the newest frame at or before the tick, as the hub reads it. `inside` receives the follower
// state at each tick for the trace.
function presenceSeries(frames: readonly Frame[], seconds: number): { presence: Float32Array; inside: Inside[] } {
    const presence = new Float32Array(Math.floor(seconds * RENDER_HZ) + 1);
    const inside: Inside[] = [];
    const stage = new BassPresence();
    let next = 0;
    let previous = -Infinity;
    let value = 0;
    for (let tick = 0; tick < presence.length; tick++) {
        const time = tick / RENDER_HZ;
        while (next < frames.length && frames[next].time <= time) {
            const dt = frames[next].time - previous;
            value = stage.step(frames[next].low, frames[next].upper, dt > 0 && dt < Infinity ? dt : 0);
            previous = frames[next].time;
            next++;
        }
        presence[tick] = value;
        const state = stage as unknown as { low: number; upper: number; reference: number };
        inside.push({ low: state.low, upper: state.upper, reference: state.reference });
    }
    return { presence, inside };
}

interface Args {
    dir: string;
    labels: string;
    tracks: string[];
    trace: number;
    corpus: string;
    split: string;
}

function parseArgs(argv: readonly string[]): { args: Args; overrides: Override[] } | null {
    const overrides: Override[] = [];
    const args: Args = { dir: '', labels: '', tracks: [], trace: 0, corpus: '', split: 'heldout' };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--help') return null;
        const value = argv[++i];
        if (value === undefined) throw new Error(`${arg} needs a value`);
        if (arg === '--dir') args.dir = value;
        else if (arg === '--labels') args.labels = value;
        else if (arg === '--tracks') args.tracks = value.split(',').filter(Boolean);
        else if (arg === '--corpus') args.corpus = value;
        else if (arg === '--split') args.split = value;
        else if (arg === '--trace') args.trace = Number(value);
        else if (arg === '--set') overrides.push(parseOverride(value));
        else throw new Error(`Unexpected argument "${arg}"`);
    }
    if ((args.dir === '' || args.tracks.length === 0) && args.corpus === '') return null;
    if (args.labels === '') args.labels = args.dir;
    return { args, overrides };
}

const pct = (value: number | null): string => (value === null ? '-' : `${(value * 100).toFixed(1)}%`);

// The presence-weighted legacy pipelines over the generated mixes, as the scorecard measures them.
function reportCorpus(args: Args): void {
    const dir = resolve(args.corpus);
    if (!existsSync(dir)) throw new Error(`${dir} does not exist (run npm run bass:corpus)`);
    const byGenre = new Map<string, Row[]>();
    for (const file of readdirSync(dir)
        .filter((f) => f.endsWith('.wav'))
        .sort()) {
        const label = parseBassSidecar(readFileSync(join(dir, file.replace(/\.wav$/i, '.bass.json')), 'utf8'));
        if (label.excluded === true || (args.split !== 'all' && label.split !== args.split)) continue;
        const wav = readWav(readFileSync(join(dir, file)));
        const measure = measureBassTrack(file, label, replayPcm(wav.samples, wav.sampleRate).bass);
        const row = rowOf({
            kick: measure.figures['legacyNormalized.kick'],
            bass: measure.figures['legacyNormalized.bassline'],
        });
        byGenre.set(label.genre, [...(byGenre.get(label.genre) ?? []), row]);
    }
    console.log(`
legacyNormalized, ${args.split} split (mean of the mixes; lags in ms)
`);
    console.log(`| genre | ${ROW_HEADER} |
|---|${COLUMNS.map(() => '---').join('|')}|`);
    const means: Row[] = [];
    for (const genre of BASS_GENRES) {
        const rows = byGenre.get(genre);
        if (rows === undefined) continue;
        means.push(meanRow(rows));
        console.log(formatRow(genre, means[means.length - 1]));
    }
    console.log(formatRow('mean', meanRow(means)));
}

function report(args: Args): void {
    console.log(`BASS_PRESENCE_FULL = ${BASS_PRESENCE_FULL}`);
    if (args.corpus !== '') reportCorpus(args);
    reportTracks(args);
}

function reportTracks(args: Args): void {
    console.log(
        '| track | present s | absent s | present at weight >= 0.8 | absent at weight < 0.2 |\n|---|---|---|---|---|',
    );
    for (const track of args.tracks) {
        const wav = readWav(readFileSync(join(resolve(args.dir), `${track}.wav`)));
        const label = parseBassSidecar(readFileSync(join(resolve(args.labels), `${track}.bass.json`), 'utf8'));
        const seconds = wav.samples.length / wav.sampleRate;
        const frames = frameEnergies(applyAgc(wav.samples, wav.sampleRate), wav.sampleRate);
        const { presence, inside } = presenceSeries(frames, seconds);
        const score = scorePresence(presence, RENDER_HZ, label.bassAbsentSpans);
        console.log(
            `| ${track} | ${score.presentSeconds.toFixed(0)} | ${score.absentSeconds.toFixed(0)} | ${pct(score.presentServed)} | ${pct(score.absentQuiet)} |`,
        );
        if (args.trace > 0) {
            console.log(`\n${track}: window | mean presence | tapped present | low | upper | reference | strength`);
            const windows = presenceWindows(presence, RENDER_HZ, label.bassAbsentSpans, args.trace);
            for (const w of windows) {
                const at = Math.min(inside.length - 1, Math.round((w.start + args.trace / 2) * RENDER_HZ));
                const s = inside[at];
                const strength = s.low / Math.pow(s.upper + 0.011, 0.25);
                console.log(
                    `${w.start.toFixed(0)} s | ${w.meanPresence.toFixed(2)} | ${(w.presentShare * 100).toFixed(0)}% | ${s.low.toFixed(3)} | ${s.upper.toFixed(3)} | ${s.reference.toFixed(3)} | ${strength.toFixed(3)}${isAbsent(label.bassAbsentSpans, w.start + args.trace / 2) ? ' (absent)' : ''}`,
                );
            }
            console.log('');
        }
    }
}

async function runWithOverrides(argv: readonly string[], overrides: readonly Override[]): Promise<number> {
    const outfile = resolve(`node_modules/.cache/bass-presence-set-${process.pid}.mjs`);
    let applied = false;
    try {
        await build({
            entryPoints: [resolve('scripts/bass-lab/presence.ts')],
            bundle: true,
            platform: 'node',
            format: 'esm',
            packages: 'external',
            logLevel: 'warning',
            outfile,
            plugins: [createOverridePlugin(overrides, () => (applied = true), 'bassConfig.ts')],
        });
        if (!applied)
            throw new Error('bassConfig.ts was never loaded by the bundle, so the overrides would have no effect');
        const withoutSet: string[] = [];
        for (let i = 0; i < argv.length; i++) {
            if (argv[i] === '--set') i++;
            else withoutSet.push(argv[i]);
        }
        const result = spawnSync(process.execPath, [outfile, ...withoutSet], {
            stdio: 'inherit',
            env: { ...process.env, [SELF_ENV]: JSON.stringify(overrides) },
        });
        return result.status ?? 1;
    } finally {
        rmSync(outfile, { force: true });
    }
}

async function main(): Promise<void> {
    const argv = process.argv.slice(2);
    const parsed = parseArgs(argv);
    if (parsed === null) {
        console.log(USAGE);
        return;
    }
    if (parsed.overrides.length > 0 && process.env[SELF_ENV] === undefined) {
        process.exitCode = await runWithOverrides(argv, parsed.overrides);
        return;
    }
    if (process.env[SELF_ENV] !== undefined) console.log(`overrides: ${process.env[SELF_ENV]}`);
    report(parsed.args);
}

// Run only as the program, not when a spec imports it.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error);
        process.exit(1);
    });
}
