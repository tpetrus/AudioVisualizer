import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBassSidecar, writeBassSidecar } from '../bassSidecar';
import { renderBassMix } from './mix';
import { CORPUS_RECIPES, isShortRecipe, recipeHash } from './recipes';

// The labels committed under scripts/ground-truth/bass-sidecars/ must be exactly what the generator writes. The short
// held-out mixes are re-rendered in memory and compared byte for byte; the full mixes take too long for a spec, so
// theirs are checked against their recipe (the recipe hash in the file) and for a byte-stable round trip through the
// reader and writer. After changing a recipe or the renderer, regenerate with `npm run bass:corpus` and copy the
// `.bass.json` files over.

const DIR = join(__dirname, '..', 'bass-sidecars');
const committed = (name: string): string => readFileSync(join(DIR, `${name}.bass.json`), 'utf8');

describe('the committed bass labels', () => {
    it('exist for every recipe, match the recipe hash and round-trip byte for byte', () => {
        for (const recipe of CORPUS_RECIPES) {
            const text = committed(recipe.name);
            const parsed = parseBassSidecar(text);
            expect(parsed.recipeHash, recipe.name).toBe(recipeHash(recipe));
            expect(writeBassSidecar(parsed), recipe.name).toBe(text);
        }
    });

    it('equal a fresh render of every short mix, byte for byte', { timeout: 120_000 }, () => {
        const shorts = CORPUS_RECIPES.filter(isShortRecipe);
        expect(shorts.length).toBeGreaterThan(0);
        for (const recipe of shorts) {
            expect(writeBassSidecar(renderBassMix(recipe, { master: true }).bass), recipe.name).toBe(
                committed(recipe.name),
            );
        }
    });
});
