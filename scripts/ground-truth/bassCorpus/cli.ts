// `npm run bass:corpus`: writes the DJ-mix bass corpus (WAV, `.bass.json`, `.beats.json`, `.bpm` per mix) to a folder.
// The audio is deterministic, so a rerun gives identical files. Not part of the app bundle: nothing under app/ imports
// this file.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { writeWav } from '../../rhythm-tools/wav';
import { writeBassSidecar } from '../bassSidecar';
import { parseCorpusArgs, selectRecipes, USAGE } from './corpus';
import { renderBassMix, SAMPLE_RATE } from './mix';

function main(): void {
    const args = parseCorpusArgs(process.argv.slice(2));
    if (args.help) {
        console.log(USAGE);
        return;
    }
    const outDir = resolve(args.out);
    mkdirSync(outDir, { recursive: true });
    const recipes = selectRecipes(args);
    for (const recipe of recipes) {
        const started = Date.now();
        const mix = renderBassMix(recipe);
        if (mix.pcm === null) throw new Error(`${recipe.name}: the mix was not mastered`);
        writeFileSync(join(outDir, `${recipe.name}.wav`), writeWav(mix.pcm, SAMPLE_RATE));
        writeFileSync(join(outDir, `${recipe.name}.bass.json`), writeBassSidecar(mix.bass));
        writeFileSync(join(outDir, `${recipe.name}.beats.json`), `${JSON.stringify(mix.beats, null, 2)}\n`);
        writeFileSync(join(outDir, `${recipe.name}.bpm`), `${recipe.bpm}\n`);
        console.log(
            `  ${recipe.name}: ${mix.seconds.toFixed(1)} s of audio, ${mix.bass.kicks.length} kicks, ${mix.bass.notes.length} notes (${((Date.now() - started) / 1000).toFixed(1)} s)`,
        );
    }
    console.log(`Wrote ${recipes.length} mixes to ${outDir}`);
}

try {
    main();
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}
