import { describe, expect, it } from 'vitest';
import { parseTapArgs } from './args';

describe('parseTapArgs', () => {
    it('prints help without arguments and on --help', () => {
        expect(parseTapArgs([]).kind).toBe('help');
        expect(parseTapArgs(['--dir', 'd', '--help']).kind).toBe('help');
    });

    it('parses a full command with defaults', () => {
        expect(parseTapArgs(['--dir', 'd', '--track', 't.wav'])).toEqual({
            kind: 'run',
            args: {
                dir: 'd',
                track: 't.wav',
                viz: 'cubes',
                calibrate: false,
                force: false,
                mode: 'beats',
                snap: false,
            },
        });
        expect(parseTapArgs(['--dir', 'd', '--track', 't.wav', '--viz', 'x', '--calibrate', '--force'])).toEqual({
            kind: 'run',
            args: { dir: 'd', track: 't.wav', viz: 'x', calibrate: true, force: true, mode: 'beats', snap: false },
        });
    });

    it.each([
        [['--dir', 'd'], '--track is required'],
        [['--track', 't'], '--dir is required'],
        [['--dir', '--track', 't'], '--dir needs a value'],
        [['--dir'], '--dir needs a value'],
        [['--nope'], 'Unknown option'],
        [['stray'], 'Unexpected argument'],
    ])('rejects %j', (argv, message) => {
        const parsed = parseTapArgs(argv);
        expect(parsed.kind).toBe('error');
        expect(parsed.kind === 'error' && parsed.message).toContain(message);
    });

    it('parses the bass modes', () => {
        const parsed = parseTapArgs([
            ...['--dir', 'd', '--track', 't.wav', '--mode', 'kick', '--genre', 'house-techno', '--bpm', '124'],
            ...['--from', '2', '--to', '90', '--snap'],
        ]);
        expect(parsed).toEqual({
            kind: 'run',
            args: {
                dir: 'd',
                track: 't.wav',
                viz: 'cubes',
                calibrate: false,
                force: false,
                mode: 'kick',
                genre: 'house-techno',
                bpm: 124,
                from: 2,
                to: 90,
                snap: true,
            },
        });
    });

    it.each([
        [['--mode', 'nope'], '--mode must be one of'],
        [['--mode', 'kick', '--genre', 'polka'], '--genre must be one of'],
        [['--mode', 'kick', '--bpm', '0'], '--bpm must be'],
        [['--mode', 'kick', '--from', 'x'], '--from must be'],
        [['--mode', 'kick', '--from', '5', '--to', '5'], '--from must be less than --to'],
        [['--genre', 'house-techno'], '--genre needs --mode'],
        [['--snap'], '--snap needs --mode'],
        [['--mode', 'span', '--calibrate'], 'only in beats mode'],
        [['--mode', 'bass', '--snap'], '--snap works only with --mode kick'],
    ])('rejects the bass options %j', (extra, message) => {
        const parsed = parseTapArgs(['--dir', 'd', '--track', 't', ...extra]);
        expect(parsed.kind === 'error' && parsed.message).toContain(message);
    });

    it('parses --replay with a folder, and refuses options the file already decides', () => {
        expect(parseTapArgs(['--dir', 'd', '--replay', 'e.json', '--force'])).toMatchObject({
            kind: 'run',
            args: { dir: 'd', replay: 'e.json', force: true, track: '' },
        });
        expect(parseTapArgs(['--replay', 'e.json']).kind).toBe('error');
        expect(parseTapArgs(['--dir', 'd', '--replay', 'e.json', '--genre', 'house-techno']).kind).toBe('error');
        expect(parseTapArgs(['--dir', 'd', '--replay', 'e.json', '--snap']).kind).toBe('error');
    });
});
