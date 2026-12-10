// Sweeps the BassTracker's kick options over the generated corpus and the tapped real clips and prints recall, precision,
// median lag and leak at the live REPORT time (slice S8a of docs/plans/bass-isolation-r3; see "BassTracker (S8a)" in
// docs/agents/bass-isolation-research.md). An event counts when it lands within -70..+130 ms of a kick, so a late
// detector shows as lag, not as a miss. Dev only.
//
//   npm run ... scripts/bass-lab/trackerSweep.ts -- --real <dir with the wavs and labels> --corpus <.bass-corpus>

import { readFileSync, readdirSync } from 'node:fs';
import { parseBassSidecar } from '../ground-truth/bassSidecar';
import type { BassSidecar } from '../ground-truth/bassSidecarTypes';
import { readWav } from '../rhythm-tools/wav';
import { applyAgc } from '../scorecard/engine/agc';
import { leakPerBeat, matchEvents, median } from '../scorecard/engine/bassMeasures';
import { runTracker, traceBands, type BandTrace } from '../scorecard/engine/trackerRun';
import type { BassTrackerOptions } from '../../app/features/rhythm/bass/bassTracker';

interface Item {
    name: string;
    label: BassSidecar;
    audio: Float32Array;
    trace: BandTrace;
}
interface Row {
    r: number;
    p: number;
    lag: number;
    leak: number;
}

const arg = (name: string, fallback: string): string => {
    const at = process.argv.indexOf(name);
    return at >= 0 ? process.argv[at + 1] : fallback;
};

function load(wavDir: string, labelDir: string, name: string): Item {
    const label = parseBassSidecar(readFileSync(`${labelDir}/${name}.bass.json`, 'utf8'));
    const wav = readWav(readFileSync(`${wavDir}/${name}.wav`));
    const audio = applyAgc(wav.samples, wav.sampleRate);
    return { name, label, audio, trace: traceBands(audio, wav.sampleRate) };
}

function measure(item: Item, options: BassTrackerOptions): Row {
    const run = runTracker(item.audio, item.trace, options);
    const kicks = item.label.kicks;
    // Shifted by 30 ms with a 100 ms tolerance: the window is -70..+130 ms around a kick.
    const matching = matchEvents(
        run.kickReports.map((t) => t - 0.03),
        kicks,
        0.1,
    );
    return {
        r: matching.truePositives / Math.max(1, kicks.length),
        p: matching.truePositives / Math.max(1, run.kickReports.length),
        lag: (median(matching.lags) ?? 0) * 1000 + 30,
        leak: leakPerBeat(run.kickReports, item.label.kickAbsentSpans, item.label.bpm) ?? 0,
    };
}

const mean = (rows: Row[]): Row => ({
    r: rows.reduce((s, x) => s + x.r, 0) / rows.length,
    p: rows.reduce((s, x) => s + x.p, 0) / rows.length,
    lag: rows.reduce((s, x) => s + x.lag, 0) / rows.length,
    leak: rows.reduce((s, x) => s + x.leak, 0) / rows.length,
});
const fmt = (o: Row): string =>
    `R${(100 * o.r).toFixed(0)} P${(100 * o.p).toFixed(0)} lag${o.lag.toFixed(0)} leak${o.leak.toFixed(3)}`;

const corpus = arg('--corpus', '.bass-corpus');
const realWav = arg('--real', '.debug-in');
const realLabels = arg('--labels', '.debug-in');
const names = readdirSync(corpus)
    .filter((f) => f.endsWith('.wav') && !f.includes('loud'))
    .map((f) => f.replace('.wav', ''));
const tuning = names.filter((n) => n.includes('tuning')).map((n) => load(corpus, corpus, n));
const heldout = names.filter((n) => n.includes('heldout')).map((n) => load(corpus, corpus, n));
const real = ['fredagain1', 'fredagain2'].map((n) => load(realWav, realLabels, n));

const mode = arg('--mode', 'grid');
// The grid is where settings get chosen, so it never shows the held-out mixes: a column in view while choosing is tuned on.
const showHeldout = mode !== 'grid';
const header = `columns: tuning mean of ${tuning.length} | fredagain1 | fredagain2${showHeldout ? ` | held-out mean of ${heldout.length}` : ''}`;
function line(label: string, options: BassTrackerOptions): void {
    const cells = [
        fmt(mean(tuning.map((t) => measure(t, options)))),
        fmt(measure(real[0], options)),
        fmt(measure(real[1], options)),
    ];
    if (showHeldout) cells.push(fmt(mean(heldout.map((t) => measure(t, options)))));
    console.log(`${label.padEnd(30)} ${cells.join(' | ')}`);
}

console.log(header);
if (mode === 'grid') {
    for (const lengthS of [0.03, 0.035, 0.04, 0.045, 0.05]) {
        for (const threshold of [0.45, 0.5, 0.55, 0.6, 0.65]) {
            line(`len ${lengthS * 1000} thr ${threshold}`, { lengthS, threshold });
        }
    }
} else {
    const lengthS = Number(arg('--len', '0.035'));
    const threshold = Number(arg('--thr', '0.55'));
    for (const l of [lengthS - 0.005, lengthS, lengthS + 0.005]) {
        for (const t of [threshold * 0.9, threshold, threshold * 1.1]) {
            line(`len ${(l * 1000).toFixed(0)} thr ${t.toFixed(3)}`, { lengthS: l, threshold: t });
        }
    }
    for (const refractoryS of [0.06, 0.08, 0.1, 0.12])
        line(`refractory ${refractoryS}`, { lengthS, threshold, refractoryS });
    for (const gateMinWeight of [0.15, 0.25, 0.4]) line(`gate ${gateMinWeight}`, { lengthS, threshold, gateMinWeight });
}
if (mode === 'tracks') {
    for (const t of [...tuning, ...heldout, ...real]) {
        const run = runTracker(t.audio, t.trace, {});
        console.log(
            t.name.padEnd(28),
            fmt(measure(t, {})),
            `kicks ${t.label.kicks.length} events ${run.kickReports.length}`,
        );
    }
}
