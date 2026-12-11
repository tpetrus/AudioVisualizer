import { describe, expect, it } from 'vitest';
import { BASS_GENRES } from '../bassSidecarTypes';
import { DEFAULT_CORPUS_DIR, parseCorpusArgs, selectRecipes, USAGE } from './corpus';
import { CORPUS_RECIPES, isShortRecipe, recipeHash } from './recipes';

describe('parseCorpusArgs', () => {
    it('defaults to every split into .bass-corpus', () => {
        expect(parseCorpusArgs([])).toEqual({ out: DEFAULT_CORPUS_DIR, split: 'all', shortOnly: false, help: false });
        expect(DEFAULT_CORPUS_DIR).toBe('.bass-corpus');
    });

    it('reads the options', () => {
        expect(parseCorpusArgs(['--out', 'x', '--split', 'heldout', '--short-only', '--help'])).toEqual({
            out: 'x',
            split: 'heldout',
            shortOnly: true,
            help: true,
        });
        expect(parseCorpusArgs(['-h']).help).toBe(true);
        expect(USAGE).toContain('npm run bass:corpus');
    });

    it('rejects a missing value, a bad split and unknown arguments', () => {
        expect(() => parseCorpusArgs(['--out'])).toThrow('--out needs a value');
        expect(() => parseCorpusArgs(['--split', '--short-only'])).toThrow('needs a value');
        expect(() => parseCorpusArgs(['--split', 'real'])).toThrow('--split must be');
        expect(() => parseCorpusArgs(['--bogus'])).toThrow('Unexpected argument "--bogus"');
    });
});

describe('the recipes', () => {
    it('cover every genre in both splits, with a short held-out mix each', () => {
        for (const genre of BASS_GENRES) {
            const own = CORPUS_RECIPES.filter((recipe) => recipe.genre === genre);
            expect(own.some((recipe) => recipe.split === 'tuning' && recipe.loudBoostDb === 0)).toBe(true);
            expect(
                own.some((recipe) => recipe.split === 'heldout' && !isShortRecipe(recipe) && recipe.loudBoostDb === 0),
            ).toBe(true);
            expect(own.filter((recipe) => isShortRecipe(recipe))).toHaveLength(1);
            expect(own.filter((recipe) => recipe.loudBoostDb === 6)).toHaveLength(2);
        }
    });

    it('have unique names and hashes, and each hash is stable', () => {
        expect(new Set(CORPUS_RECIPES.map((recipe) => recipe.name)).size).toBe(CORPUS_RECIPES.length);
        expect(new Set(CORPUS_RECIPES.map(recipeHash)).size).toBe(CORPUS_RECIPES.length);
        expect(recipeHash(CORPUS_RECIPES[0])).toBe(recipeHash(JSON.parse(JSON.stringify(CORPUS_RECIPES[0]))));
        expect(recipeHash(CORPUS_RECIPES[0])).toMatch(/^[0-9a-f]{64}$/);
    });

    it('differ between the tuning and held-out splits in seed, synth and mastering', () => {
        for (const genre of BASS_GENRES) {
            const tuning = CORPUS_RECIPES.find((r) => r.genre === genre && r.split === 'tuning')!;
            const heldout = CORPUS_RECIPES.find(
                (r) => r.genre === genre && r.split === 'heldout' && !isShortRecipe(r),
            )!;
            expect(heldout.seed).not.toBe(tuning.seed);
            expect(heldout.synth.kickDecayS).not.toBe(tuning.synth.kickDecayS);
            expect(heldout.synth.kickEndHz).not.toBe(tuning.synth.kickEndHz);
            expect(heldout.synth.glideSemitones).not.toBe(tuning.synth.glideSemitones);
            expect(heldout.synth.detuneCents).not.toBe(tuning.synth.detuneCents);
            expect(heldout.master).not.toEqual(tuning.master);
        }
    });

    it('sit in the tempo range of their genre', () => {
        const range: Record<string, [number, number]> = {
            'house-techno': [122, 130],
            'drum-and-bass': [170, 176],
            'dubstep-bass': [138, 144],
            'hiphop-trap': [68, 144],
        };
        for (const recipe of CORPUS_RECIPES) {
            const [low, high] = range[recipe.genre];
            expect(recipe.bpm).toBeGreaterThanOrEqual(low);
            expect(recipe.bpm).toBeLessThanOrEqual(high);
        }
    });

    it('run 60 to 95 s for the full mixes and 40 s or less for the short ones', () => {
        for (const recipe of CORPUS_RECIPES) {
            const bars = recipe.sections.reduce((sum, section) => sum + section.bars, 0);
            const seconds = 0.5 + (bars * 4 * 60) / recipe.bpm + 1;
            if (isShortRecipe(recipe)) expect(seconds).toBeLessThanOrEqual(40);
            else {
                expect(seconds).toBeGreaterThanOrEqual(60);
                expect(seconds).toBeLessThanOrEqual(95);
            }
        }
    });
});

describe('selectRecipes', () => {
    it('filters by split and by short', () => {
        expect(selectRecipes({ split: 'all', shortOnly: false })).toHaveLength(CORPUS_RECIPES.length);
        expect(selectRecipes({ split: 'tuning', shortOnly: false }).every((recipe) => recipe.split === 'tuning')).toBe(
            true,
        );
        const shorts = selectRecipes({ split: 'all', shortOnly: true });
        expect(shorts).toHaveLength(4);
        expect(shorts.every(isShortRecipe)).toBe(true);
        expect(selectRecipes({ split: 'tuning', shortOnly: true })).toHaveLength(0);
    });
});
