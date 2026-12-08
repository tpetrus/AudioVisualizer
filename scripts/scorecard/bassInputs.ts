// The part of the bass cells that touches files: reading the generated bass corpus (npm run bass:corpus) and measuring
// every mix on it. Kept apart from inputs.ts so it can be tested without a command line.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CORPUS_RECIPES } from '../ground-truth/bassCorpus/recipes';
import { parseBassSidecar } from '../ground-truth/bassSidecar';
import type { BassSidecar } from '../ground-truth/bassSidecarTypes';
import { readWav } from '../rhythm-tools/wav';
import { measureBassTrack, type BassTrackMeasure } from './bassCells';
import { replayPcm } from './engine/replay';

export interface BassCorpus {
    // The measured mixes, in file name order.
    measures: BassTrackMeasure[];
    // The corpus mixes the recipes list and the folder lacks, which show up as unavailable cells.
    missing: string[];
    warnings: string[];
}

// Reads the generated bass corpus from `dir` and measures every mix that has a `.bass.json` beside its WAV. A missing
// folder is a warning, never an error: its cells are then unavailable. An excluded label is skipped.
export function measureBassCorpus(dir: string, onTrack?: (name: string, seconds: number) => void): BassCorpus {
    const warnings: string[] = [];
    const measures: BassTrackMeasure[] = [];
    const names = existsSync(dir) ? readdirSync(dir).filter((file) => /\.wav$/i.test(file)) : [];
    if (names.length === 0) {
        warnings.push(
            `no WAV files in the bass corpus folder ${dir} (run npm run bass:corpus); its bass cells are unavailable`,
        );
    }
    for (const name of [...names].sort()) {
        const stem = name.replace(/\.wav$/i, '');
        const labelPath = join(dir, `${stem}.bass.json`);
        if (!existsSync(labelPath)) {
            warnings.push(`${name} has no .bass.json; not measured`);
            continue;
        }
        let label: BassSidecar;
        try {
            label = parseBassSidecar(readFileSync(labelPath, 'utf8'));
        } catch (error) {
            throw new Error(`${stem}.bass.json: ${(error as Error).message}`);
        }
        if (label.excluded === true) continue;
        const started = Date.now();
        const { sampleRate, samples } = readWav(readFileSync(join(dir, name)));
        measures.push(measureBassTrack(name, label, replayPcm(samples, sampleRate).bass));
        onTrack?.(name, (Date.now() - started) / 1000);
    }
    const found = new Set(measures.map((measure) => measure.track));
    const missing = CORPUS_RECIPES.map((recipe) => `${recipe.name}.wav`).filter((name) => !found.has(name));
    return { measures, missing, warnings };
}
