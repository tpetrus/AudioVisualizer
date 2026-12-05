import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CORPUS_RECIPES, isShortRecipe } from '../ground-truth/bassCorpus/recipes';
import { renderBassMix, SAMPLE_RATE } from '../ground-truth/bassCorpus/mix';
import { BASS_METRICS } from './bassTargets';
import { bassCells, measureBassTrack } from './bassCells';
import { replayPcm } from './engine/replay';
import { directionOf } from './targets';

// The CI ratchet of the bass cells (K8 of the bass isolation plan): the four short held-out mixes of the corpus are
// rendered in memory, replayed through the legacy bass pipelines and scored, and every blocking bass cell must be no worse
// than the value committed in bass-synthetic-baseline.json. Most legacy cells fail their floors on purpose (that is the
// baseline later slices must beat), so the baseline holds values, not a pass list: a later slice that improves a number
// only tightens the file. It needs no .bass-corpus folder and no audio, so it runs everywhere.
//
// To regenerate the fixture after a deliberate change (a better number, a new cell, a changed definition):
//   UPDATE_BASS_BASELINE=1 npx vitest run scripts/scorecard/bassSynthetic.test.ts
// and review the diff: values may only move in the better direction unless a metric definition changed on purpose.
//
// Runtime, measured on the S4 commit (one test per mix, each renders and replays 34 to 39 s of audio): about 3 s each, far
// under the 60 s test timeout, so the default is kept.

const BASELINE_FILE = fileURLToPath(new URL('./bass-synthetic-baseline.json', import.meta.url));

// A value may move this far in the worse direction before it counts as a regression: libm differences between machines
// show up in the last digits of a rendered mix, and one event on a short mix moves an F-score by about a percent.
const TOLERANCE = 0.02;

interface BaselineEntry {
    metric: string;
    track: string;
    visualizer: string;
    value: number | null;
}

const blockingMetrics = new Set(BASS_METRICS.filter((metric) => metric.blockingOnGenerated).map((metric) => metric.id));
const shortRecipes = CORPUS_RECIPES.filter(isShortRecipe);

function measureCells(name: string): BaselineEntry[] {
    const recipe = shortRecipes.find((candidate) => candidate.name === name);
    if (recipe === undefined) throw new Error(`Unknown short recipe ${name}`);
    const mix = renderBassMix(recipe);
    if (mix.pcm === null) throw new Error(`${name}: the mix was not mastered`);
    const measure = measureBassTrack(`${name}.wav`, mix.bass, replayPcm(mix.pcm, SAMPLE_RATE).bass);
    return bassCells([measure])
        .filter((cell) => cell.blocking && cell.track === `${name}.wav`)
        .map(({ metric, track, visualizer, value }) => ({ metric, track, visualizer, value }));
}

describe('bass scorecard ratchet', () => {
    it('has the four short held-out mixes of the corpus', () => {
        expect(shortRecipes).toHaveLength(4);
        expect(blockingMetrics.size).toBe(3);
    });

    for (const recipe of shortRecipes) {
        it(`keeps every blocking bass cell of ${recipe.name} no worse than the baseline`, () => {
            const current = measureCells(recipe.name);
            const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as BaselineEntry[];
            if (process.env.UPDATE_BASS_BASELINE === '1') {
                const others = baseline.filter((entry) => entry.track !== `${recipe.name}.wav`);
                writeFileSync(BASELINE_FILE, `${JSON.stringify([...others, ...current], null, 2)}\n`);
                return;
            }
            const mine = baseline.filter((entry) => entry.track === `${recipe.name}.wav`);
            expect(mine.length).toBeGreaterThan(0);
            const regressions = mine.filter((entry) => {
                const now = current.find(
                    (cell) =>
                        cell.metric === entry.metric &&
                        cell.track === entry.track &&
                        cell.visualizer === entry.visualizer,
                );
                if (entry.value === null) return false;
                if (now === undefined || now.value === null) return true;
                const direction = directionOf(entry.metric);
                const worse = direction === 'lower' ? now.value - entry.value : entry.value - now.value;
                return worse > TOLERANCE;
            });
            expect(regressions).toEqual([]);
        }, 60_000);
    }
});
