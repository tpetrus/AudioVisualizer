// The measuring half of the bass stage lab, apart from files and the command line (lab.ts) so it is a plain unit test:
// running a stage set over audio, gating its output by BassPresence the way a shipped tracker would, scoring it against a
// `.bass.json` label with the scorecard's own measures (C3), and averaging per genre. Dev only.

import { BASS_PRESENCE_SUSTAIN_TAU_S } from '../../app/features/rhythm/bass/bassConfig';
import { presenceWeight } from '../../app/features/rhythm/bass/bassPresence';
import type { BassSidecar } from '../ground-truth/bassSidecarTypes';
import { measureBassPipeline, type BassFigures, type BassSignal } from '../scorecard/engine/bassMeasures';
import type { LabConfig, LabConfigName } from './config';
import { StageSet, STAGE_NAMES, type StageName } from './stages';

// The presence the replay records is sampled at this many ticks per second.
export const PRESENCE_HZ = 60;

// `crossover,hpss+f0` into [[crossover], [hpss, f0]]; a name that is not a stage is an error.
export function parseStageSpecs(text: string): StageName[][] {
    return text.split(',').map((spec) =>
        spec.split('+').map((name) => {
            if (!(STAGE_NAMES as readonly string[]).includes(name)) {
                throw new Error(`Unknown stage "${name}"; the stages are ${STAGE_NAMES.join(', ')}`);
            }
            return name as StageName;
        }),
    );
}

export const hopSamplesFor = (sampleRate: number): number => Math.round(sampleRate * 0.01);

// What a set produced over a whole track, before presence gating.
export interface StageRun {
    hz: number;
    // Event times are compensated for the stage's delay (as the tracker will stamp them); the report times are when the
    // stage raised each event (the end of its hop), which is what a live gate sees.
    kickTimes: number[];
    kickReports: number[];
    kickStrengths: number[];
    noteTimes: number[];
    noteReports: number[];
    // Per hop: the bassline envelope, the pitch (0 unvoiced), its confidence.
    env: Float32Array;
    pitch: Float32Array;
    confidence: Float32Array;
    // Per hop flags and times for the CSV.
    kickFlag: Uint8Array;
    noteFlag: Uint8Array;
    kickStrength: Float32Array;
}

export function runStageSet(set: StageSet, audio: Float32Array): StageRun {
    const hop = set.hopSamples;
    const hops = Math.floor(audio.length / hop);
    const run: StageRun = {
        hz: set.sampleRate / hop,
        kickTimes: [],
        kickReports: [],
        kickStrengths: [],
        noteTimes: [],
        noteReports: [],
        env: new Float32Array(hops),
        pitch: new Float32Array(hops),
        confidence: new Float32Array(hops),
        kickFlag: new Uint8Array(hops),
        noteFlag: new Uint8Array(hops),
        kickStrength: new Float32Array(hops),
    };
    set.reset();
    for (let i = 0; i < hops; i++) {
        const frame = set.process(audio, i * hop, ((i + 1) * hop) / set.sampleRate);
        if (frame.kickOnset === 1) {
            run.kickTimes.push(frame.kickTime);
            run.kickReports.push(((i + 1) * hop) / set.sampleRate);
            run.kickStrengths.push(frame.kickStrength);
            run.kickFlag[i] = 1;
            run.kickStrength[i] = frame.kickStrength;
        }
        if (frame.noteOnset === 1) {
            run.noteTimes.push(frame.noteTime);
            run.noteReports.push(((i + 1) * hop) / set.sampleRate);
            run.noteFlag[i] = 1;
        }
        run.env[i] = frame.bassEnv;
        run.pitch[i] = frame.pitchHz;
        run.confidence[i] = frame.confidence;
    }
    return run;
}

export interface GatedRun {
    hz: number;
    kickTimes: number[];
    noteTimes: number[];
    env: Float32Array;
}

// Presence gating, read at the time the stage raised the event (a live gate cannot see the presence of the moment the
// event is stamped with, which is earlier by the stage's delay and before the presence has risen to the kick): the kicks go by the presence itself, the notes and the envelope by its average over
// BASS_PRESENCE_SUSTAIN_TAU_S (a note is held, a kick is not), as the legacy bassline layer does. Events under
// PRESENCE_GATE_MIN of weight are dropped, the envelope is multiplied by the weight.
export function gateByPresence(run: StageRun, presence: Float32Array, config: LabConfig): GatedRun {
    const sustained = new Float32Array(presence.length);
    const blend = 1 - Math.exp(-1 / (BASS_PRESENCE_SUSTAIN_TAU_S * PRESENCE_HZ));
    let level = presence.length > 0 ? presence[0] : 0;
    for (let i = 0; i < presence.length; i++) {
        level += (presence[i] - level) * blend;
        sustained[i] = level;
    }
    const weightAt = (source: Float32Array, time: number): number => {
        if (source.length === 0) return 1;
        const index = Math.min(source.length - 1, Math.max(0, Math.floor(time * PRESENCE_HZ)));
        return presenceWeight(source[index]);
    };
    const env = new Float32Array(run.env.length);
    for (let i = 0; i < env.length; i++) env[i] = run.env[i] * weightAt(sustained, i / run.hz);
    return {
        hz: run.hz,
        kickTimes: run.kickTimes.filter(
            (_, n) => weightAt(presence, run.kickReports[n] + config.PRESENCE_GATE_DELAY_S) >= config.PRESENCE_GATE_MIN,
        ),
        noteTimes: run.noteTimes.filter(
            (_, n) =>
                weightAt(sustained, run.noteReports[n] + config.PRESENCE_GATE_DELAY_S) >= config.PRESENCE_GATE_MIN,
        ),
        env,
    };
}

export interface StageFigures {
    kick: BassFigures;
    bass: BassFigures;
}

// Scores a gated run with the scorecard's measures: the kicks as a kick-role pipeline, the notes and envelope as the
// bassline-role one.
export function scoreRun(run: GatedRun, label: BassSidecar): StageFigures {
    const kick: BassSignal = { events: run.kickTimes, hz: run.hz };
    const bass: BassSignal = { events: run.noteTimes, envelope: run.env, hz: run.hz };
    return {
        kick: measureBassPipeline('hubKick', kick, label),
        bass: measureBassPipeline('hubBassline', bass, label),
    };
}

// The columns of the result tables, in order: where they come from.
export const COLUMNS = [
    ['kickF', 'kick', 'bass.kickF'],
    ['kickLeak', 'kick', 'bass.kickLeakPerBeat'],
    ['kickLagMed', 'kick', 'bass.lagMedianMs'],
    ['kickLagP95', 'kick', 'bass.lagP95Ms'],
    ['noteF', 'bass', 'bass.noteF'],
    ['bassLeak', 'bass', 'bass.bassLeakPerBeat'],
    ['envCorr', 'bass', 'bass.envCorr'],
    ['noteLagMed', 'bass', 'bass.lagMedianMs'],
    ['noteLagP95', 'bass', 'bass.lagP95Ms'],
] as const;
export type ColumnName = (typeof COLUMNS)[number][0];
export type Row = Record<ColumnName, number | null>;

export function rowOf(figures: StageFigures): Row {
    const row = {} as Row;
    for (const [name, role, metric] of COLUMNS) row[name] = figures[role][metric] ?? null;
    return row;
}

// The mean of each column over rows, ignoring the ones that are null (no labels or no matches).
export function meanRow(rows: readonly Row[]): Row {
    const out = {} as Row;
    for (const [name] of COLUMNS) {
        const values = rows.map((row) => row[name]).filter((v): v is number => v !== null && Number.isFinite(v));
        out[name] = values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
    }
    return out;
}

export const formatCell = (value: number | null, digits = 3): string => (value === null ? '-' : value.toFixed(digits));

export const ROW_HEADER = COLUMNS.map(([name]) => name).join(' | ');

export function formatRow(label: string, row: Row): string {
    return `| ${label} | ${COLUMNS.map(([name]) => formatCell(row[name], name.includes('Lag') ? 0 : 3)).join(' | ')} |`;
}

// Gain over the baseline row: differences for the F-scores and the correlation, a ratio (stage over baseline) for the
// leaks; lags are reported as is.
export function gainRow(row: Row, baseline: Row): Row {
    const out = {} as Row;
    for (const [name] of COLUMNS) {
        const a = row[name];
        const b = baseline[name];
        if (a === null || b === null) out[name] = null;
        else if (name === 'kickLeak' || name === 'bassLeak') out[name] = b > 1e-6 ? a / b : a <= 1e-6 ? 1 : null;
        else if (name.includes('Lag')) out[name] = a;
        else out[name] = a - b;
    }
    return out;
}

// The event rate of a list of times (seconds) over fixed windows, in events per beat, plus the share of intervals that
// are shorter than `doubleBeats` of a beat (a stage firing twice for one hit).
export interface RateWindow {
    start: number;
    perBeat: number;
    doubleShare: number;
}

export function eventRates(
    times: readonly number[],
    bpm: number,
    seconds: number,
    windowS: number,
    doubleBeats = 0.35,
): RateWindow[] {
    const beat = 60 / bpm;
    const windows: RateWindow[] = [];
    for (let start = 0; start + windowS <= seconds + 1e-9; start += windowS) {
        const inside = times.filter((t) => t >= start && t < start + windowS);
        let doubles = 0;
        for (let i = 1; i < inside.length; i++) if (inside[i] - inside[i - 1] < doubleBeats * beat) doubles++;
        windows.push({
            start,
            perBeat: inside.length / (windowS / beat),
            doubleShare: inside.length > 1 ? doubles / (inside.length - 1) : 0,
        });
    }
    return windows;
}

export function median(values: readonly number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length === 0 ? 0 : sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export type { LabConfigName };
