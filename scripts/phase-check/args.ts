import { bassInkConfig } from '../../app/features/visualizers/bass-ink/bassInkConfig';
import { sectionEnergyConfig, type SectionEnergyConfig } from '../../app/features/rhythm/sectionEnergy';

export const DEFAULT_DIR = '.debug-in';
export const DEFAULT_TRACKS = ['fredagain1.wav', 'fredagain2.wav'];
export const FIXTURE_DIR = 'app/features/rhythm/__fixtures__/sectionFeatures';

export interface PhaseCheckArgs {
    dir: string;
    tracks: string[];
    overrides: Record<string, number>;
    writeFixtures: boolean;
    // Score the committed fixtures instead of decoding audio (quick tuning of the constants).
    fromFixtures: boolean;
    // Run the bounce check (AC4, AC14) instead of the section phase check.
    bounce: boolean;
    // Track names for --bounce that must never enter the beats mode.
    beatless: string[];
    help: boolean;
}

export const USAGE = `Usage: npm run phase:check -- [--dir <folder>] [--tracks a.wav,b.wav] [--set NAME=VALUE]... [--write-fixtures] [--fixtures] [--bounce [--beatless a.wav]]

Runs each WAV in <folder> (default ${DEFAULT_DIR}) through the app's rhythm and hub pipeline offline on a 60 Hz render clock,
steps the section-energy tracker as bass ink does, and scores its phase against the sectionSpans in <track>.bass.json
mapped by D10 (breakdown before any drop or groove = warm-up, after = cool-down, build = build-up, drop and groove = peak).
Prints the per-span separability means (level, highTrend, onset rate, bass presence), the agreement over the labelled time
overall and per track, per-phase recall, the median phase-start latency and the drop-to-peak latencies, and exits 1 when an
AC2 floor is missed.
--tracks     comma-separated WAV names (default ${DEFAULT_TRACKS.join(',')}).
--set        override a sectionEnergyConfig key for the run (repeatable), e.g. --set peakEnter=0.55.
--write-fixtures  also write the per-tick features (no audio) to ${FIXTURE_DIR}/<track>.json, which the unit test scores.
--bounce     instead run the bounce check: the beat-trusted bounce's peaks against <track>.beats.json (median and p90 error, beats-mode
             coverage after the first lock, mode changes per minute) and that every --beatless track never enters the beats mode.
--set        (with --bounce it overrides a bassInkConfig.bounce.trust key instead).
--fixtures   score the committed fixtures instead of decoding the audio (fast; for tuning).`;

// Parses the command line (without node and the script). Throws a readable error for anything it does not understand.
export function parseArgs(argv: readonly string[]): PhaseCheckArgs {
    const args: PhaseCheckArgs = {
        dir: DEFAULT_DIR,
        tracks: [...DEFAULT_TRACKS],
        overrides: {},
        writeFixtures: false,
        fromFixtures: false,
        bounce: false,
        beatless: [],
        help: false,
    };
    const value = (i: number, flag: string): string => {
        const next = argv[i + 1];
        if (next === undefined) throw new Error(`${flag} needs a value`);
        return next;
    };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--help' || arg === '-h') args.help = true;
        else if (arg === '--write-fixtures') args.writeFixtures = true;
        else if (arg === '--fixtures') args.fromFixtures = true;
        else if (arg === '--bounce') args.bounce = true;
        else if (arg === '--beatless')
            args.beatless = value(i++, arg)
                .split(',')
                .map((n) => n.trim())
                .filter((n) => n);
        else if (arg === '--dir') args.dir = value(i++, arg);
        else if (arg === '--tracks') {
            args.tracks = value(i++, arg)
                .split(',')
                .map((name) => name.trim())
                .filter((name) => name.length > 0);
            if (args.tracks.length === 0) throw new Error('--tracks needs at least one name');
        } else if (arg === '--set') {
            const pair = value(i++, arg);
            const eq = pair.indexOf('=');
            const name = pair.slice(0, eq);
            const number = Number(pair.slice(eq + 1));
            if (eq <= 0 || pair.slice(eq + 1).trim() === '' || !Number.isFinite(number)) {
                throw new Error(`--set needs NAME=VALUE with a number, got "${pair}"`);
            }
            if (!(name in sectionEnergyConfig) && !(name in bassInkConfig.bounce.trust))
                throw new Error(`--set: "${name}" is not a sectionEnergyConfig key`);
            if (name in args.overrides) throw new Error(`--set ${name} was given twice`);
            args.overrides[name] = number;
        } else throw new Error(`unknown argument "${arg}"`);
    }
    return args;
}

// The defaults with the overrides applied.
export function applyOverrides(overrides: Readonly<Record<string, number>>): SectionEnergyConfig {
    return { ...sectionEnergyConfig, ...overrides };
}
