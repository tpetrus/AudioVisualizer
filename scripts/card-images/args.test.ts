import { describe, expect, it } from 'vitest';
import { frameFileName, frameTimes, parseArgs } from './args';

const KNOWN = ['cubes', 'bass-ink'];

describe('parseArgs', () => {
    it('defaults to exploring every visualizer from .debug-in', () => {
        expect(parseArgs([], KNOWN)).toEqual({
            kind: 'run',
            args: {
                viz: KNOWN,
                dir: '.debug-in',
                out: '.debug-out/cards',
                frames: 6,
                first: 6,
                step: 4,
                track: undefined,
                install: false,
                headless: false,
            },
        });
    });

    it('reads every option', () => {
        const parsed = parseArgs(
            [
                '--viz',
                'bass-ink, cubes,bass-ink',
                '--dir',
                'tracks',
                '--out',
                'shots',
                '--frames',
                '3',
                '--first',
                '0',
                '--step',
                '2.5',
                '--track',
                'a.wav',
                '--headless',
            ],
            KNOWN,
        );
        expect(parsed).toEqual({
            kind: 'run',
            args: {
                viz: ['bass-ink', 'cubes'],
                dir: 'tracks',
                out: 'shots',
                frames: 3,
                first: 0,
                step: 2.5,
                track: 'a.wav',
                install: false,
                headless: true,
            },
        });
    });

    it('asks for help', () => {
        expect(parseArgs(['--viz', 'cubes', '-h'], KNOWN)).toEqual({ kind: 'help' });
        expect(parseArgs(['--help'], KNOWN)).toEqual({ kind: 'help' });
    });

    it('takes --install alone', () => {
        const parsed = parseArgs(['--install', '--viz', 'cubes'], KNOWN);
        expect(parsed.kind === 'run' && parsed.args.install).toBe(true);
    });

    it.each([
        [['--install', '--frames', '2'], /--install takes each recipe's frame; --frames/],
        [['--install', '--track', 'a.wav', '--step', '1'], /--step, --track/],
        [['--viz', 'nope'], /Unknown visualizer "nope". Known: cubes, bass-ink/],
        [['--viz', ','], /Unknown visualizer/],
        [['--frames', '0'], /--frames needs a whole number from 1 to 20, got "0"/],
        [['--frames', '21'], /--frames needs a whole number/],
        [['--frames', '2.5'], /--frames needs a whole number/],
        [['--first', '-1'], /--first needs a non-negative number/],
        [['--step', '0'], /--step needs a positive number/],
        [['--step', 'x'], /--step needs a positive number/],
        [['--dir'], /--dir needs a value/],
        [['--dir', '--install'], /--dir needs a value/],
        [['--out', ' '], /--out needs a value/],
        [['--bogus'], /Unknown option "--bogus"/],
    ])('rejects %j', (argv, message) => {
        const parsed = parseArgs(argv, KNOWN);
        expect(parsed.kind).toBe('error');
        expect(parsed.kind === 'error' && parsed.message).toMatch(message);
    });
});

describe('frameTimes', () => {
    it('takes only the recipe frame when installing', () => {
        expect(frameTimes({ install: true, frames: 6, first: 6, step: 4 }, 18)).toEqual([18]);
    });

    it('spaces the explored frames and keeps the recipe frame in order', () => {
        expect(frameTimes({ install: false, frames: 3, first: 6, step: 4 }, 8)).toEqual([6, 8, 10, 14]);
    });

    it('does not repeat a recipe frame that is already on the grid', () => {
        expect(frameTimes({ install: false, frames: 3, first: 0.1, step: 0.2 }, 0.3)).toEqual([0.1, 0.3, 0.5]);
    });
});

describe('frameFileName', () => {
    it('names a frame after the visualizer and its track time', () => {
        expect(frameFileName('cubes', 6)).toBe('cubes-6s.png');
        expect(frameFileName('bass-ink', 2.5)).toBe('bass-ink-2_5s.png');
    });
});
