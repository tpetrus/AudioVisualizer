// Pure helpers for the cards:capture command (argument parsing, frame times, file names). Kept apart from run.ts so
// the browser handling there stays readable. Not part of the app bundle.

export const USAGE =
    'Usage: npm run cards:capture -- [--viz a,b] [--dir <folder>] [--out <folder>] [--frames N] [--first S] [--step S] [--track <file>] [--install] [--headless]';

export const HELP = `${USAGE}

Captures enhanced-graphics frames of each visualizer for its landing card, playing a local track through the dev server
(started on a free port). The recipe for each card (track, frame time, settings) is in scripts/card-images/recipes.ts.

Without --install it explores: N frames per visualizer, from --first seconds every --step seconds, into --out with a
contact sheet (sheet.png); the recipe's frame time is always included and marked with *. With --install it takes only
each recipe's frame and writes it to public/visualization-images/<name>.png; run \`npm run images\` afterward.

  --viz      visualizers to capture, comma-separated (default: all)
  --dir      folder with the tracks (default .debug-in)
  --out      folder for explored frames (default .debug-out/cards)
  --frames   frames per visualizer when exploring (default 6, at most 20)
  --first    track time of the first explored frame in seconds (default 6)
  --step     seconds between explored frames (default 4)
  --track    play this file from --dir instead of the recipe's track (exploring only)
  --install  capture the recipe frames and replace the card PNGs
  --headless run without a window (GPU rendering is kept, but enhanced graphics may fall back on some machines)`;

const MAX_FRAMES = 20;

export interface CaptureArgs {
    viz: string[];
    dir: string;
    out: string;
    frames: number;
    first: number;
    step: number;
    track: string | undefined;
    install: boolean;
    headless: boolean;
}

export type ParsedArgs = { kind: 'help' } | { kind: 'run'; args: CaptureArgs } | { kind: 'error'; message: string };

const VALUE_OPTIONS = ['--viz', '--dir', '--out', '--frames', '--first', '--step', '--track'];

export function parseArgs(argv: readonly string[], known: readonly string[]): ParsedArgs {
    const values = new Map<string, string>();
    let install = false;
    let headless = false;
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--help' || arg === '-h') return { kind: 'help' };
        if (arg === '--install') {
            install = true;
        } else if (arg === '--headless') {
            headless = true;
        } else if (VALUE_OPTIONS.includes(arg)) {
            const value = argv[i + 1];
            if (value === undefined || value.startsWith('--') || value.trim() === '') {
                return { kind: 'error', message: `${arg} needs a value.` };
            }
            values.set(arg, value.trim());
            i++;
        } else {
            return { kind: 'error', message: `Unknown option "${arg}".` };
        }
    }

    // Exploring options would be silently ignored by --install, which always takes the recipe's frame.
    const exploring = ['--frames', '--first', '--step', '--track'].filter((name) => values.has(name));
    if (install && exploring.length > 0) {
        return {
            kind: 'error',
            message: `--install takes each recipe's frame; ${exploring.join(', ')} only apply when exploring. Change the recipe in scripts/card-images/recipes.ts instead.`,
        };
    }

    const viz = values.has('--viz') ? (values.get('--viz') ?? '').split(',').map((name) => name.trim()) : [...known];
    const unknown = viz.filter((name) => !known.includes(name));
    if (unknown.length > 0 || viz.length === 0) {
        return {
            kind: 'error',
            message: `Unknown visualizer "${unknown.join(', ')}". Known: ${known.join(', ')}.`,
        };
    }

    const numbers: Record<string, number> = { '--frames': 6, '--first': 6, '--step': 4 };
    for (const name of Object.keys(numbers)) {
        const text = values.get(name);
        if (text === undefined) continue;
        const value = Number(text);
        const valid =
            name === '--frames'
                ? Number.isInteger(value) && value >= 1 && value <= MAX_FRAMES
                : Number.isFinite(value) && (name === '--first' ? value >= 0 : value > 0);
        if (!valid) {
            const wanted =
                name === '--frames'
                    ? `a whole number from 1 to ${MAX_FRAMES}`
                    : name === '--first'
                      ? 'a non-negative number'
                      : 'a positive number';
            return { kind: 'error', message: `${name} needs ${wanted}, got "${text}".` };
        }
        numbers[name] = value;
    }

    return {
        kind: 'run',
        args: {
            viz: [...new Set(viz)],
            dir: values.get('--dir') ?? '.debug-in',
            out: values.get('--out') ?? '.debug-out/cards',
            frames: numbers['--frames'],
            first: numbers['--first'],
            step: numbers['--step'],
            track: values.get('--track'),
            install,
            headless,
        },
    };
}

// Track times to capture, ascending and without repeats. Exploring always includes the recipe's own time, so the
// current card can be compared with its neighbors on the contact sheet.
export function frameTimes(args: Pick<CaptureArgs, 'install' | 'frames' | 'first' | 'step'>, recipeSeconds: number) {
    if (args.install) return [recipeSeconds];
    const times = Array.from({ length: args.frames }, (_, i) => round(args.first + i * args.step));
    return [...new Set([...times, recipeSeconds])].sort((a, b) => a - b);
}

function round(value: number): number {
    return Math.round(value * 100) / 100;
}

export function frameFileName(viz: string, seconds: number): string {
    return `${viz}-${String(seconds).replace('.', '_')}s.png`;
}
