import { CORPUS_RECIPES, isShortRecipe, type CorpusRecipe } from './recipes';

// The command line of `npm run bass:corpus` and the choice of recipes it makes, apart from the file writing (cli.ts) so
// both are plain unit tests. Not part of the app bundle.

export const DEFAULT_CORPUS_DIR = '.bass-corpus';

export const USAGE = `Usage: npm run bass:corpus -- [--out <dir>] [--split tuning|heldout|all] [--short-only]

Renders the DJ-mix bass corpus into <dir> (default ${DEFAULT_CORPUS_DIR}, created if needed), per mix
  <name>.wav        mono 16-bit PCM, 44.1 kHz
  <name>.bass.json  the exact labels: kicks, notes, bass envelope, absent spans, sections (contract C2)
  <name>.beats.json beat and per-band onset times (contract C1, source "synthetic")
  <name>.bpm        the labelled tempo, one number

--split picks the tuning set, the held-out set or both (default all); --short-only keeps only the short held-out mixes
(40 s or less) that a CI spec can afford. The output is deterministic: running it twice gives identical files.
The labels are also committed under scripts/ground-truth/bass-sidecars/; the audio is never committed.`;

export interface CorpusArgs {
    out: string;
    split: 'tuning' | 'heldout' | 'all';
    shortOnly: boolean;
    help: boolean;
}

export function parseCorpusArgs(argv: readonly string[]): CorpusArgs {
    const args: CorpusArgs = { out: DEFAULT_CORPUS_DIR, split: 'all', shortOnly: false, help: false };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--help' || arg === '-h') args.help = true;
        else if (arg === '--short-only') args.shortOnly = true;
        else if (arg === '--out' || arg === '--split') {
            const value = argv[++i];
            if (value === undefined || value.startsWith('--')) throw new Error(`${arg} needs a value`);
            if (arg === '--out') args.out = value;
            else if (value === 'tuning' || value === 'heldout' || value === 'all') args.split = value;
            else throw new Error(`--split must be tuning, heldout or all, got "${value}"`);
        } else {
            throw new Error(`Unexpected argument "${arg}"`);
        }
    }
    return args;
}

export function selectRecipes(args: Pick<CorpusArgs, 'split' | 'shortOnly'>): CorpusRecipe[] {
    return CORPUS_RECIPES.filter(
        (recipe) => (args.split === 'all' || recipe.split === args.split) && (!args.shortOnly || isShortRecipe(recipe)),
    );
}
