import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { renderTrack, TEST_SAMPLE_RATE } from '../../app/features/rhythm/testSignals';
import { writeBassSidecar } from '../ground-truth/bassSidecar';
import { writeWav } from '../rhythm-tools/wav';
import { buildScorecard, SET_DIRECTOR_COUNT_METRIC } from './cells';
import {
    DEFAULT_DIR,
    DEFAULT_OUT,
    LIVE_PATH,
    loadTracks,
    measureSources,
    parseRunArgs,
    readLiveCells,
    sha256,
    summaryLine,
    withLiveCells,
} from './inputs';
import { TARGETS_VERSION } from './targets';
import type { Scorecard, ScorecardCell } from './types';

describe('parseRunArgs', () => {
    it('has defaults', () => {
        expect(parseRunArgs([])).toEqual({
            dir: DEFAULT_DIR,
            out: DEFAULT_OUT,
            bassDir: '.bass-corpus',
            writeBaseline: false,
            help: false,
        });
        // docs/agents/hub-scorecard.md is the findings doc, so the generated report must not take its name.
        expect(`${DEFAULT_OUT}.md`).not.toBe('docs/agents/hub-scorecard.md');
    });

    it('reads every flag', () => {
        expect(parseRunArgs(['--dir', 'd', '--out', 'o', '--write-baseline', '--help'])).toEqual({
            dir: 'd',
            out: 'o',
            bassDir: '.bass-corpus',
            writeBaseline: true,
            help: true,
        });
    });

    it('rejects a missing value and an unknown argument', () => {
        expect(() => parseRunArgs(['--dir'])).toThrow(/needs a value/);
        expect(() => parseRunArgs(['--dir', '--out'])).toThrow(/needs a value/);
        expect(() => parseRunArgs(['nope'])).toThrow(/Unexpected/);
    });
});

describe('loadTracks', () => {
    const dirs: string[] = [];
    const makeDir = (): string => {
        const dir = mkdtempSync(join(tmpdir(), 'scorecard-'));
        dirs.push(dir);
        return dir;
    };
    afterEach(() => {
        for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
    });

    const click = renderTrack({ seconds: 6, bpm: 120, beatsPerBar: 4 });
    const wav = writeWav(click.pcm, TEST_SAMPLE_RATE);

    it('reads tracks with a .bpm, skips tracks with no tempo truth and warns about unlisted ones', () => {
        const dir = makeDir();
        writeFileSync(join(dir, 'lonley.wav'), wav);
        writeFileSync(join(dir, 'lonley.bpm'), '120\n');
        writeFileSync(join(dir, 'imyourgirl.wav'), wav);
        writeFileSync(join(dir, 'mystery.wav'), wav);
        writeFileSync(join(dir, 'mystery.bpm'), 'abc');
        writeFileSync(join(dir, 'beatless.wav'), wav);
        const { sources, warnings } = loadTracks(dir);
        const names = sources.map((s) => s.name);
        expect(names).toContain('lonley.wav');
        expect(names).toContain('beatless.wav');
        expect(names).not.toContain('imyourgirl.wav');
        expect(sources.find((s) => s.name === 'lonley.wav')?.bpm).toBe(120);
        expect(sources.find((s) => s.name === 'beatless.wav')?.class).toBe('beatless');
        expect(warnings.join('\n')).toMatch(/imyourgirl.wav has no tempo truth/);
        expect(warnings.join('\n')).toMatch(/mystery.wav is not in the expected/);
        expect(warnings.join('\n')).toMatch(/mystery.bpm does not hold/);
    });

    it('renders the generated tracks that are not in the folder and hashes the sidecars it reads', () => {
        const dir = makeDir();
        const sidecarText = JSON.stringify({
            track: 'lonley.wav',
            tempo: 120,
            beats: click.beatTimes,
            source: 'tapped',
            tapOffsetMs: 0,
        });
        writeFileSync(join(dir, 'lonley.wav'), wav);
        writeFileSync(join(dir, 'lonley.beats.json'), sidecarText);
        const { sources } = loadTracks(dir);
        const generated = sources.filter(
            (s) => s.name === 'bassline-kick-120.wav' || s.name === 'pad-lead-groove-110.wav',
        );
        expect(generated).toHaveLength(2);
        expect(generated.every((s) => s.class === 'synthetic' && s.sidecar !== undefined)).toBe(true);
        expect(sources.find((s) => s.name === 'lonley.wav')?.sidecarHash).toBe(sha256(sidecarText));
    });

    it('hashes a .bass.json beside a track, warns about an excluded one and rejects a broken one', () => {
        const dir = makeDir();
        const bass = writeBassSidecar({
            version: 1,
            source: 'tapped',
            split: 'real',
            genre: 'house-techno',
            bpm: 124,
            kicks: [0.5, 1],
            notes: [],
            kickAbsentSpans: [],
            bassAbsentSpans: [],
            sectionSpans: [],
        });
        writeFileSync(join(dir, 'lonley.wav'), wav);
        writeFileSync(join(dir, 'lonley.bpm'), '120\n');
        writeFileSync(join(dir, 'lonley.bass.json'), bass);
        const first = loadTracks(dir);
        const source = first.sources.find((s) => s.name === 'lonley.wav');
        expect(source?.bassSidecarHash).toBe(sha256(bass));
        expect(source?.bassExcluded).toBe(false);
        expect(first.warnings.join('\n')).not.toMatch(/excluded/);
        const measured = measureSources([source!]);
        expect(measured.bassSidecarHashes).toEqual({ 'lonley.wav': sha256(bass) });
        const header = buildScorecard({ revision: 'r', created: 'c', scenarios: [], ...measured }).header;
        expect(header.bassSidecarHashes).toEqual({ 'lonley.wav': sha256(bass) });
        // No label, no key: a plain run's header does not change.
        const plain = buildScorecard({ revision: 'r', created: 'c', scenarios: [], ...measureSources([]) }).header;
        expect(plain).not.toHaveProperty('bassSidecarHashes');

        const excluded = bass.replace('"split"', '"excluded": true,\n  "split"');
        writeFileSync(join(dir, 'lonley.bass.json'), excluded);
        const second = loadTracks(dir);
        expect(second.sources.find((s) => s.name === 'lonley.wav')?.bassSidecarHash).toBe(sha256(excluded));
        expect(second.warnings.join('\n')).toMatch(/lonley.bass.json is excluded; hashed but skipped/);

        writeFileSync(join(dir, 'lonley.bass.json'), '{}');
        expect(() => loadTracks(dir)).toThrow(/lonley.bass.json/);
    });

    it('warns about a missing folder and rejects a broken sidecar', () => {
        expect(loadTracks(join(makeDir(), 'missing')).warnings[0]).toMatch(/no WAV files/);
        const dir = makeDir();
        writeFileSync(join(dir, 'lonley.wav'), wav);
        writeFileSync(join(dir, 'lonley.beats.json'), '{}');
        expect(() => loadTracks(dir)).toThrow(/lonley.beats.json/);
    });
});

describe('measureSources', () => {
    it('measures a source into cells and a summary', () => {
        const click = renderTrack({ seconds: 10, bpm: 120, beatsPerBar: 4 });
        const seen: string[] = [];
        const result = measureSources(
            [
                {
                    name: 'lonley.wav',
                    class: 'tapped',
                    pcm: click.pcm,
                    sampleRate: TEST_SAMPLE_RATE,
                    bpm: 120,
                    sidecarHash: 'h',
                },
            ],
            (name) => seen.push(name),
        );
        expect(seen).toEqual(['lonley.wav']);
        expect(result.sidecarHashes).toEqual({ 'lonley.wav': 'h' });
        expect(result.available).toEqual([{ track: 'lonley.wav', hasBeats: false }]);
        // The set director is measured on the real track, so its advisory cells reach the scorecard.
        expect(result.setDirector?.map((measure) => measure.track)).toEqual(['lonley.wav']);
        const scorecard = buildScorecard({ revision: 'r', created: 'c', scenarios: [], ...result });
        expect(summaryLine(scorecard)).toMatch(/^Applicable cells \d+: \d+ passing, \d+ failing, \d+ unavailable\./);
        expect(scorecard.cells.some((cell) => cell.metric === SET_DIRECTOR_COUNT_METRIC)).toBe(true);
    });

    it('does not measure the set director on a synthetic track', () => {
        const click = renderTrack({ seconds: 4, bpm: 120, beatsPerBar: 4 });
        const result = measureSources([
            { name: 'click-120.wav', class: 'synthetic', pcm: click.pcm, sampleRate: TEST_SAMPLE_RATE, bpm: 120 },
        ]);
        expect(result.setDirector).toEqual([]);
    });
});

describe('live cells in the scorecard', () => {
    const dirs: string[] = [];
    afterEach(() => {
        for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
    });
    const cell = (metric: string, track: string, visualizer: string): ScorecardCell => ({
        metric,
        track,
        visualizer,
        class: 'tapped',
        applicable: true,
        floor: null,
        stretch: null,
        prehub: null,
        value: 1,
        spread: 0,
        runs: 4,
        source: visualizer === 'rhythm' ? 'offline' : 'live',
        blocking: false,
        pass: true,
        status: 'pass',
    });
    const scorecard = (cells: ScorecardCell[]): Scorecard => ({
        header: { targetsVersion: TARGETS_VERSION, revision: 'r', created: 'c', sidecarHashes: {} },
        cells,
    });
    const writeLive = (targetsVersion: number, cells: ScorecardCell[]): string => {
        const dir = mkdtempSync(join(tmpdir(), 'scorecard-live-'));
        dirs.push(dir);
        const path = join(dir, 'live.json');
        const file = scorecard(cells);
        file.header.targetsVersion = targetsVersion;
        writeFileSync(path, JSON.stringify({ ...file, runValues: [] }));
        return path;
    };

    it('reads the cells of a file for this targets version', () => {
        const live = cell('live.hit.share50ms', 'a.wav', 'cubes');
        expect(readLiveCells(writeLive(TARGETS_VERSION, [live]))).toEqual({ cells: [live] });
    });

    it('has no cells and no warning without a file, and a warning with a file of another version', () => {
        expect(readLiveCells(join(tmpdir(), 'no-such-live-file.json'))).toEqual({ cells: [] });
        const stale = readLiveCells(writeLive(TARGETS_VERSION - 1, [cell('live.hit.share50ms', 'a.wav', 'cubes')]));
        expect(stale.cells).toEqual([]);
        expect(stale.warning).toMatch(/targets version/);
        expect(LIVE_PATH).toBe('docs/agents/hub-scorecard.live.json');
    });

    it('returns the same scorecard when there are no live cells', () => {
        const offline = scorecard([cell('tempo.within2pct', 'a.wav', 'rhythm')]);
        expect(withLiveCells(offline, [])).toBe(offline);
    });

    it('merges live cells in metric, track, visualizer order', () => {
        const offline = scorecard([
            cell('tempo.within2pct', 'a.wav', 'rhythm'),
            cell('onset.f50.kick', 'a.wav', 'rhythm'),
        ]);
        const merged = withLiveCells(offline, [
            cell('live.hit.share50ms', 'a.wav', 'cubes'),
            cell('live.hit.share50ms', 'a.wav', 'bass'),
        ]);
        expect(merged.cells.map((c) => `${c.metric}|${c.visualizer}`)).toEqual([
            'live.hit.share50ms|bass',
            'live.hit.share50ms|cubes',
            'onset.f50.kick|rhythm',
            'tempo.within2pct|rhythm',
        ]);
    });
});
