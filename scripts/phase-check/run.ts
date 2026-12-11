// `npm run phase:check`: runs WAVs through the app's rhythm and hub pipeline offline, steps the section-energy tracker as
// bass ink does and scores its phase against the user's section labels (see args.ts for usage). Dev only: nothing under
// app/ imports this file, and the audio is read from the folder and never copied.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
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

function main(): number {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
        console.log(USAGE);
        return 0;
    }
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
