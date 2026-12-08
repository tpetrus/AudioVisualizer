// The bass stage lab (slice S7 of docs/plans/bass-isolation-r3): runs the four candidate stages of decision D22 over a
// folder of WAVs with `.bass.json` labels and prints, per genre and stage, the C3 measures and the gain over the
// BassPresence-normalized legacy pipelines; times each stage per 10 ms hop; and, for unlabeled real sets, prints the event
// rate per beat over time and writes each stage's per-frame outputs to CSV. Dev only: nothing under app/ imports this.
//
// Build and run (no package.json script on purpose):
//   npx esbuild scripts/bass-lab/lab.ts --bundle --platform=node --format=esm --packages=external --log-level=warning --outfile=node_modules/.cache/bass-lab.mjs && node node_modules/.cache/bass-lab.mjs [options]

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BandOnsets } from '../../app/features/rhythm/bandOnsets';
import { OnsetExtractor } from '../../app/features/rhythm/onsetExtractor';
import { parseBassSidecar } from '../ground-truth/bassSidecar';
import { BASS_GENRES, type BassGenre, type BassSidecar } from '../ground-truth/bassSidecarTypes';
import { readWav } from '../rhythm-tools/wav';
import { measureBassTrack } from '../scorecard/bassCells';
import { applyAgc } from '../scorecard/engine/agc';
import { replayPcm, RENDER_HZ } from '../scorecard/engine/replay';
import { applyOverride, defaultConfig, type LabConfig } from './config';
import {
    COLUMNS,
    eventRates,
    formatRow,
    gainRow,
    gateByPresence,
    hopSamplesFor,
    median,
    meanRow,
    parseStageSpecs,
    ROW_HEADER,
    rowOf,
    runStageSet,
    scoreRun,
    type Row,
} from './labRun';
import { StageSet, type StageName } from './stages';

const USAGE = `Usage: node bass-lab.mjs [--stages a,b+c,...] [--set NAME=VALUE]... [--split tuning|heldout|all]
                          [--dir <folder>] [--unlabeled a.wav,b.wav] [--bench] [--out <folder>]

--stages     stage sets to run, comma separated; "a+b" runs the stages together (crossover, hpss, template, f0).
             Default: crossover,hpss,template,f0,crossover+hpss+f0,template+hpss+f0,crossover+template+f0
--set        override a constant of config.ts for the run (repeatable).
--split      which labeled mixes to score (default heldout).
--dir        folder with <name>.wav and <name>.bass.json (default .bass-corpus, see npm run bass:corpus).
--unlabeled  WAVs in --dir (or .debug-in via --real-dir) without labels: event rate per beat over time and a CSV each.
--real-dir   folder of the unlabeled WAVs (default .debug-in).
--bench      time every stage per 10 ms hop, with today's worklet frame analysis as the reference.
--out        folder of the CSVs (default .debug-out/bass-lab, git-ignored).`;

interface Args {
    stages: StageName[][];
    config: LabConfig;
    split: 'tuning' | 'heldout' | 'all';
    dir: string;
    unlabeled: string[];
    realDir: string;
    bench: boolean;
    out: string;
}

const DEFAULT_STAGES = 'crossover,hpss,template,f0,crossover+hpss+f0,template+hpss+f0,crossover+template+f0';

function parseArgs(argv: readonly string[]): Args | null {
    const args: Args = {
        stages: parseStageSpecs(DEFAULT_STAGES),
        config: defaultConfig(),
        split: 'heldout',
        dir: '.bass-corpus',
        unlabeled: [],
        realDir: '.debug-in',
        bench: false,
        out: '.debug-out/bass-lab',
    };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--help' || arg === '-h') return null;
        if (arg === '--bench') {
            args.bench = true;
            continue;
        }
        const value = argv[++i];
        if (value === undefined) throw new Error(`${arg} needs a value`);
        if (arg === '--stages') args.stages = parseStageSpecs(value);
        else if (arg === '--set') applyOverride(args.config, value);
        else if (arg === '--split') {
            if (value !== 'tuning' && value !== 'heldout' && value !== 'all') throw new Error(`bad --split "${value}"`);
            args.split = value;
        } else if (arg === '--dir') args.dir = value;
        else if (arg === '--unlabeled') args.unlabeled = value.split(',').filter(Boolean);
        else if (arg === '--real-dir') args.realDir = value;
        else if (arg === '--out') args.out = value;
        else throw new Error(`Unexpected argument "${arg}"`);
    }
    return args;
}

const specName = (spec: readonly StageName[]): string => spec.join('+');

interface Labeled {
    name: string;
    label: BassSidecar;
    audio: Float32Array;
    sampleRate: number;
    presence: Float32Array;
    baseline: Row;
}

function loadLabeled(args: Args): Labeled[] {
    const dir = resolve(args.dir);
    if (!existsSync(dir)) throw new Error(`${dir} does not exist (run npm run bass:corpus, or pass --dir)`);
    const out: Labeled[] = [];
    for (const file of readdirSync(dir)
        .filter((f) => f.endsWith('.wav'))
        .sort()) {
        const stem = file.replace(/\.wav$/i, '');
        const labelPath = join(dir, `${stem}.bass.json`);
        if (!existsSync(labelPath)) continue;
        const label = parseBassSidecar(readFileSync(labelPath, 'utf8'));
        if (label.excluded === true || (args.split !== 'all' && label.split !== args.split)) continue;
        const wav = readWav(readFileSync(join(dir, file)));
        const replay = replayPcm(wav.samples, wav.sampleRate);
        const measure = measureBassTrack(file, label, replay.bass);
        const kick = measure.figures['legacyNormalized.kick'];
        const bassline = measure.figures['legacyNormalized.bassline'];
        const baseline = rowOf({ kick, bass: bassline });
        out.push({
            name: stem,
            label,
            audio: applyAgc(wav.samples, wav.sampleRate),
            sampleRate: wav.sampleRate,
            presence: replay.bass.presence,
            baseline,
        });
        console.error(`  measured baseline of ${file}`);
    }
    return out;
}

function printGenreTables(args: Args, tracks: Labeled[]): void {
    const header = `| stage | ${ROW_HEADER} |\n|---|${COLUMNS.map(() => '---').join('|')}|`;
    const byGenre = new Map<BassGenre, Labeled[]>();
    for (const track of tracks) byGenre.set(track.label.genre, [...(byGenre.get(track.label.genre) ?? []), track]);
    const specRows = new Map<string, Map<BassGenre, Row>>();
    const baselineRows = new Map<BassGenre, Row>();
    for (const genre of BASS_GENRES) {
        const group = byGenre.get(genre);
        if (group === undefined) continue;
        baselineRows.set(genre, meanRow(group.map((track) => track.baseline)));
    }
    for (const spec of args.stages) {
        const perGenre = new Map<BassGenre, Row>();
        for (const genre of BASS_GENRES) {
            const group = byGenre.get(genre);
            if (group === undefined) continue;
            const rows = group.map((track) => {
                const hop = hopSamplesFor(track.sampleRate);
                const set = new StageSet(spec, track.sampleRate, hop, args.config);
                const gated = gateByPresence(runStageSet(set, track.audio), track.presence, args.config);
                return rowOf(scoreRun(gated, track.label));
            });
            perGenre.set(genre, meanRow(rows));
        }
        specRows.set(specName(spec), perGenre);
        console.error(`  ran ${specName(spec)}`);
    }
    console.log(`\n## Split ${args.split}: ${tracks.length} mixes (means per genre; lags in ms)\n`);
    for (const genre of BASS_GENRES) {
        const baseline = baselineRows.get(genre);
        if (baseline === undefined) continue;
        console.log(`\n### ${genre}\n\n${header}`);
        console.log(formatRow('baseline (legacyNormalized)', baseline));
        for (const [name, perGenre] of specRows) console.log(formatRow(name, perGenre.get(genre) as Row));
        console.log(
            `\nGain over baseline (F and correlation: difference; leaks: ratio, below 1 is better)\n\n${header}`,
        );
        for (const [name, perGenre] of specRows)
            console.log(formatRow(name, gainRow(perGenre.get(genre) as Row, baseline)));
    }
    // Mean over genres.
    console.log(`\n### mean over genres\n\n${header}`);
    const meanBaseline = meanRow([...baselineRows.values()]);
    console.log(formatRow('baseline (legacyNormalized)', meanBaseline));
    for (const [name, perGenre] of specRows) {
        const mean = meanRow([...perGenre.values()]);
        console.log(formatRow(name, mean));
        console.log(formatRow(`  gain ${name}`, gainRow(mean, meanBaseline)));
    }
}

function nsPerHop(run: () => void, hops: number, repeats: number): number {
    const samples: number[] = [];
    run();
    for (let r = 0; r < repeats; r++) {
        const started = process.hrtime.bigint();
        run();
        samples.push(Number(process.hrtime.bigint() - started) / hops);
    }
    return median(samples);
}

function printBench(args: Args, audio: Float32Array, sampleRate: number): void {
    const seconds = Math.min(30, audio.length / sampleRate);
    const clip = audio.subarray(0, Math.floor(seconds * sampleRate));
    const hop = hopSamplesFor(sampleRate);
    const hops = Math.floor(clip.length / hop);
    console.log(`\n## CPU per 10 ms hop (median of 7 runs over ${seconds.toFixed(0)} s at ${sampleRate} Hz)\n`);
    const worklet = nsPerHop(
        () => {
            const extractor = new OnsetExtractor(sampleRate);
            const onsets = new BandOnsets(sampleRate, extractor.frameRate);
            for (let o = 0; o < clip.length; o += 128) {
                extractor.push(clip.subarray(o, Math.min(clip.length, o + 128)), (frame) => {
                    onsets.push(frame, 0, () => {});
                });
            }
        },
        hops,
        7,
    );
    console.log("| stage set | ns per hop | vs today's worklet frame analysis |\n|---|---|---|");
    console.log(`| worklet today (OnsetExtractor + BandOnsets) | ${worklet.toFixed(0)} | 1.00 |`);
    const specs: StageName[][] = [...args.stages];
    for (const spec of specs) {
        const set = new StageSet(spec, sampleRate, hop, args.config);
        const ns = nsPerHop(
            () => {
                set.reset();
                for (let i = 0; i < hops; i++) set.process(clip, i * hop, ((i + 1) * hop) / sampleRate);
            },
            hops,
            7,
        );
        console.log(`| ${specName(spec)} | ${ns.toFixed(0)} | ${(ns / worklet).toFixed(2)} |`);
    }
}

function csvLine(values: readonly (number | string)[]): string {
    return values.join(',');
}

function runUnlabeled(args: Args): void {
    mkdirSync(resolve(args.out), { recursive: true });
    for (const file of args.unlabeled) {
        const wav = readWav(readFileSync(join(resolve(args.realDir), file)));
        const replay = replayPcm(wav.samples, wav.sampleRate);
        const audio = applyAgc(wav.samples, wav.sampleRate);
        const seconds = audio.length / wav.sampleRate;
        const bpms = replay.tempo.map((t) => t.bpm).filter((b) => b > 0);
        // Beats are only for scaling the rates; a set that never locked is scaled at 124 bpm.
        const bpm = bpms.length > 0 ? median(bpms) : 124;
        console.log(
            `\n## ${file}: ${seconds.toFixed(0)} s, tempo ${bpm.toFixed(1)} bpm (tracker median), events per beat in 30 s windows\n`,
        );
        const hubRates = eventRates(replay.bass.hubKick, bpm, seconds, 30);
        const results: { name: string; kick: number[]; note: number[] }[] = [
            { name: 'hub kick (today)', kick: replay.bass.hubKick, note: [] },
        ];
        for (const spec of args.stages) {
            const hop = hopSamplesFor(wav.sampleRate);
            const set = new StageSet(spec, wav.sampleRate, hop, args.config);
            const run = runStageSet(set, audio);
            const gated = gateByPresence(run, replay.bass.presence, args.config);
            results.push({ name: specName(spec), kick: gated.kickTimes, note: gated.noteTimes });
            const lines = ['time,presence,kickOnset,kickStrength,bassEnv,noteOnset,pitchHz,confidence'];
            for (let i = 0; i < run.env.length; i++) {
                const t = (i + 1) / run.hz;
                const presence =
                    replay.bass.presence[Math.min(replay.bass.presence.length - 1, Math.floor(t * RENDER_HZ))];
                lines.push(
                    csvLine([
                        t.toFixed(3),
                        presence.toFixed(3),
                        run.kickFlag[i],
                        run.kickStrength[i].toFixed(3),
                        run.env[i].toFixed(3),
                        run.noteFlag[i],
                        run.pitch[i].toFixed(1),
                        run.confidence[i].toFixed(2),
                    ]),
                );
            }
            writeFileSync(
                join(resolve(args.out), `${file.replace(/\.wav$/i, '')}.${specName(spec)}.csv`),
                `${lines.join('\n')}\n`,
            );
        }
        const windows = hubRates.length;
        console.log(
            `| 30 s window starting | ${results.map((r) => `${r.name} kick/beat (double)`).join(' | ')} | ${results
                .slice(1)
                .map((r) => `${r.name} note/beat`)
                .join(' | ')} |`,
        );
        console.log(
            `|---|${results.map(() => '---').join('|')}|${results
                .slice(1)
                .map(() => '---')
                .join('|')}|`,
        );
        for (let w = 0; w < windows; w++) {
            const kicks = results.map((r) => eventRates(r.kick, bpm, seconds, 30)[w]);
            const notes = results.slice(1).map((r) => eventRates(r.note, bpm, seconds, 30)[w]);
            console.log(
                `| ${hubRates[w].start} s | ${kicks.map((k) => `${k.perBeat.toFixed(2)} (${k.doubleShare.toFixed(2)})`).join(' | ')} | ${notes.map((n) => n.perBeat.toFixed(2)).join(' | ')} |`,
            );
        }
    }
}

function main(): void {
    const args = parseArgs(process.argv.slice(2));
    if (args === null) {
        console.log(USAGE);
        return;
    }
    if (args.unlabeled.length > 0) {
        runUnlabeled(args);
        return;
    }
    const tracks = loadLabeled(args);
    if (tracks.length === 0) throw new Error(`no labeled mixes of the ${args.split} split in ${args.dir}`);
    if (args.bench) {
        printBench(args, tracks[0].audio, tracks[0].sampleRate);
        return;
    }
    printGenreTables(args, tracks);
}

try {
    main();
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}
