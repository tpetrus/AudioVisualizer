// `npm run phase:check`: runs WAVs through the app's rhythm and hub pipeline offline, steps the section-energy tracker as
// bass ink does and scores its phase against the user's section labels (see args.ts for usage). Dev only: nothing under
// app/ imports this file, and the audio is read from the folder and never copied.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { bassInkConfig, type BeatTrustConfig } from '../../app/features/visualizers/bass-ink/bassInkConfig';
import { recordBounce } from './bounce';
import { bounceFailures, scoreBounce } from './bounceScoring';
import { parseBassSidecar } from '../ground-truth/bassSidecar';
import { readWav } from '../rhythm-tools/wav';
import { applyOverrides, FIXTURE_DIR, parseArgs, USAGE } from './args';
import { runTracker } from './evaluate';
import { decodeFixture, encodeFixture, FeatureRecorder, type FeatureFixture, type TrackFeatures } from './features';
import { dropStarts, mapSections, type PhaseSpan } from './labels';
import { PHASE_CHECK_HZ, replayTicks } from './pipeline';
import { formatReport, type TrackReport } from './report';
import { acceptanceFailures, scoreTrack, studySpans, summarize } from './scoring';

interface Loaded {
    features: TrackFeatures;
    labels: PhaseSpan[];
    drops: number[];
}

function trackName(file: string): string {
    return basename(file).replace(/\.[^.]+$/, '');
}

function loadFromAudio(dir: string, file: string): Loaded {
    const name = trackName(file);
    const sidecarPath = join(dir, `${name}.bass.json`);
    if (!existsSync(sidecarPath)) throw new Error(`${sidecarPath} is missing: the labels come from its sectionSpans`);
    const sidecar = parseBassSidecar(readFileSync(sidecarPath, 'utf8'));
    const { sampleRate, samples } = readWav(readFileSync(join(dir, file)));
    const recorder = new FeatureRecorder(
        name,
        PHASE_CHECK_HZ,
        Math.ceil((samples.length / sampleRate) * PHASE_CHECK_HZ) + 2,
    );
    replayTicks(samples, sampleRate, (tick) => recorder.record(tick));
    return {
        features: recorder.finish(),
        labels: mapSections(sidecar.sectionSpans),
        drops: dropStarts(sidecar.sectionSpans),
    };
}

function loadFromFixture(file: string): Loaded {
    const path = join(FIXTURE_DIR, `${trackName(file)}.json`);
    const fixture = JSON.parse(readFileSync(path, 'utf8')) as FeatureFixture;
    return { features: decodeFixture(fixture), labels: fixture.labels, drops: fixture.dropStarts };
}

function bounceMain(args: ReturnType<typeof parseArgs>): number {
    const trustKeys = new Set(Object.keys(bassInkConfig.bounce.trust));
    const trust: Partial<BeatTrustConfig> = {};
    for (const [key, value] of Object.entries(args.overrides)) {
        if (trustKeys.has(key)) (trust as Record<string, number>)[key] = value;
    }
    const names = [...args.tracks, ...args.beatless.filter((n) => !args.tracks.includes(n))];
    const failures: string[] = [];
    const fmt = (n: number | null, digits = 1) => (n === null ? 'n/a' : n.toFixed(digits));
    for (const file of names) {
        const name = trackName(file);
        const beatless = args.beatless.includes(file);
        const { sampleRate, samples } = readWav(readFileSync(join(args.dir, file)));
        const beatsPath = join(args.dir, `${name}.beats.json`);
        const labels: number[] = existsSync(beatsPath)
            ? (JSON.parse(readFileSync(beatsPath, 'utf8')) as { beats: number[] }).beats
            : [];
        const score = scoreBounce(recordBounce(samples, sampleRate, trust), labels);
        console.log(
            `${name}${beatless ? ' (beatless)' : ''}: peaks ${score.peaks}, error median ${fmt(score.medianErrorMs)} ms, p90 ${fmt(score.p90ErrorMs)} ms, ` +
                `beats coverage ${fmt(score.beatsCoverage === null ? null : score.beatsCoverage * 100)}%, ` +
                `mode changes ${fmt(score.modeChangesPerMinute)}/min, beats ticks ${score.beatsTicks}/${score.ticks}`,
        );
        failures.push(...bounceFailures(name, score, beatless));
    }
    for (const failure of failures) console.log(`FAIL ${failure}`);
    return failures.length === 0 ? 0 : 1;
}

function main(): number {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
        console.log(USAGE);
        return 0;
    }
    if (args.bounce) return bounceMain(args);
    const config = applyOverrides(args.overrides);
    const reports: TrackReport[] = [];
    for (const file of args.tracks) {
        const loaded = args.fromFixtures ? loadFromFixture(file) : loadFromAudio(args.dir, file);
        if (args.writeFixtures && !args.fromFixtures) {
            mkdirSync(FIXTURE_DIR, { recursive: true });
            const fixture = encodeFixture(loaded.features, loaded.labels, loaded.drops);
            writeFileSync(join(FIXTURE_DIR, `${loaded.features.track}.json`), `${JSON.stringify(fixture, null, 2)}\n`);
        }
        const series = runTracker(loaded.features, config);
        reports.push({
            score: scoreTrack(loaded.features.track, series, loaded.labels, loaded.drops),
            spans: studySpans(loaded.labels, series, loaded.features.presence, loaded.features.high),
        });
    }
    const summary = summarize(reports.map((r) => r.score));
    console.log(formatReport(reports, summary, args.overrides));
    return acceptanceFailures(summary).length === 0 ? 0 : 1;
}

try {
    process.exitCode = main();
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
}
