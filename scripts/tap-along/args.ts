// Argument parsing for `npm run tap:beats`. Pure, so a typo costs no browser start. Not part of the app bundle.

import { BASS_GENRES, type BassGenre } from '../ground-truth/bassSidecarTypes';

export const USAGE =
    'Usage: npm run tap:beats -- --dir <folder> --track <file> [--viz <name>] [--calibrate] [--force]\n' +
    '       npm run tap:beats -- --dir <folder> --track <file> --mode kick|bass|span --genre <genre> [--bpm N]\n' +
    '                            [--from S] [--to S] [--snap] [--force]   (merges into <track>.bass.json)\n' +
    '       npm run tap:beats -- --dir <folder> --replay <events.json> [--force]   (redo a saved bass pass, no audio)\n' +
    `Genres: ${BASS_GENRES.join(', ')}.`;

export const DEFAULT_VIZ = 'cubes';

export const TAP_MODES = ['beats', 'kick', 'bass', 'span'] as const;
export type TapMode = (typeof TAP_MODES)[number];

export interface TapArgs {
    dir: string;
    track: string;
    viz: string;
    calibrate: boolean;
    force: boolean;
    // 'beats' (the default) writes .beats.json; the others merge into .bass.json.
    mode: TapMode;
    genre?: BassGenre;
    bpm?: number;
    // The excerpt, in track seconds.
    from?: number;
    to?: number;
    // Kick mode only: move each tap to the nearest low-band onset.
    snap: boolean;
    // A saved key log (`.debug-out/tap-along/`) to merge again instead of tapping; the track comes from the file.
    replay?: string;
}

export type ParsedTapArgs = { kind: 'help' } | { kind: 'run'; args: TapArgs } | { kind: 'error'; message: string };

const VALUE_OPTIONS = ['dir', 'track', 'viz', 'mode', 'genre', 'bpm', 'from', 'to', 'replay'];
const FLAG_OPTIONS = ['calibrate', 'force', 'snap'];
const NUMBER_OPTIONS = ['bpm', 'from', 'to'] as const;

const bad = (message: string): ParsedTapArgs => ({ kind: 'error', message: `${message}\n${USAGE}` });

export function parseTapArgs(argv: readonly string[]): ParsedTapArgs {
    if (argv.length === 0) return { kind: 'help' };
    const values = new Map<string, string>();
    const flags = new Set<string>();
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--help' || arg === '-h') return { kind: 'help' };
        if (!arg.startsWith('--')) return bad(`Unexpected argument "${arg}".`);
        const name = arg.slice(2);
        if (FLAG_OPTIONS.includes(name)) {
            flags.add(name);
        } else if (VALUE_OPTIONS.includes(name)) {
            const value = argv[i + 1];
            // A following option is not a value: `--dir --track x` is a missing folder, not a folder named "--track".
            if (value === undefined || value.startsWith('--')) return bad(`--${name} needs a value.`);
            values.set(name, value);
            i++;
        } else {
            return bad(`Unknown option "${arg}".`);
        }
    }
    const dir = values.get('dir');
    const track = values.get('track');
    if (dir === undefined) return bad('--dir is required.');
    const replay = values.get('replay');
    if (replay !== undefined) {
        const stray = [...VALUE_OPTIONS.filter((name) => name !== 'dir' && name !== 'replay' && values.has(name))];
        if (flags.has('calibrate')) stray.push('calibrate');
        if (flags.has('snap')) stray.push('snap');
        if (stray.length > 0) return bad(`--replay takes only --dir and --force, not --${stray[0]}.`);
        // The mode, genre, tempo, excerpt and snap setting all come from the file.
        return {
            kind: 'run',
            args: {
                dir,
                track: '',
                viz: DEFAULT_VIZ,
                calibrate: false,
                force: flags.has('force'),
                mode: 'beats',
                snap: false,
                replay,
            },
        };
    }
    if (track === undefined) return bad('--track is required.');
    const mode = (values.get('mode') ?? 'beats') as TapMode;
    if (!TAP_MODES.includes(mode)) return bad(`--mode must be one of ${TAP_MODES.join(', ')}.`);
    const genre = values.get('genre');
    if (genre !== undefined && !BASS_GENRES.includes(genre as BassGenre)) {
        return bad(`--genre must be one of ${BASS_GENRES.join(', ')}.`);
    }
    const numbers: Partial<Record<(typeof NUMBER_OPTIONS)[number], number>> = {};
    for (const name of NUMBER_OPTIONS) {
        const text = values.get(name);
        if (text === undefined) continue;
        const value = Number(text);
        if (!Number.isFinite(value) || value < 0 || (name === 'bpm' && value === 0)) {
            return bad(`--${name} must be ${name === 'bpm' ? 'a number above 0' : 'a number of seconds, 0 or more'}.`);
        }
        numbers[name] = value;
    }
    if (numbers.from !== undefined && numbers.to !== undefined && numbers.from >= numbers.to) {
        return bad('--from must be less than --to.');
    }
    if (mode === 'beats') {
        const stray = ['genre', 'bpm', 'from', 'to'].filter((name) => values.has(name));
        if (flags.has('snap')) stray.push('snap');
        if (stray.length > 0) return bad(`--${stray[0]} needs --mode kick, bass or span.`);
    } else {
        if (flags.has('calibrate')) return bad('--calibrate works only in beats mode.');
        if (flags.has('snap') && mode !== 'kick') return bad('--snap works only with --mode kick.');
    }
    return {
        kind: 'run',
        args: {
            dir,
            track,
            viz: values.get('viz') ?? DEFAULT_VIZ,
            calibrate: flags.has('calibrate'),
            force: flags.has('force'),
            mode,
            genre: genre as BassGenre | undefined,
            ...numbers,
            snap: flags.has('snap'),
        },
    };
}
