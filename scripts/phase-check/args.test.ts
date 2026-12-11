import { describe, expect, it } from 'vitest';
import { sectionEnergyConfig } from '../../app/features/rhythm/sectionEnergy';
import { applyOverrides, DEFAULT_DIR, DEFAULT_TRACKS, parseArgs } from './args';

describe('parseArgs', () => {
    it('has defaults', () => {
        expect(parseArgs([])).toEqual({
            dir: DEFAULT_DIR,
            tracks: DEFAULT_TRACKS,
            overrides: {},
            writeFixtures: false,
            fromFixtures: false,
            bounce: false,
            beatless: [],
            help: false,
        });
    });

    it('reads every option', () => {
        const args = parseArgs([
            '--dir',
            'x',
            '--tracks',
            'a.wav, b.wav',
            '--set',
            'peakEnter=0.5',
            '--set',
            'maxDt=0.1',
            '--write-fixtures',
            '--fixtures',
            '--help',
        ]);
        expect(args).toMatchObject({
            dir: 'x',
            tracks: ['a.wav', 'b.wav'],
            overrides: { peakEnter: 0.5, maxDt: 0.1 },
            writeFixtures: true,
            fromFixtures: true,
            help: true,
        });
    });

    it('refuses what it does not understand', () => {
        expect(() => parseArgs(['--nope'])).toThrow('unknown argument');
        expect(() => parseArgs(['--dir'])).toThrow('needs a value');
        expect(() => parseArgs(['--tracks', ','])).toThrow('at least one');
        expect(() => parseArgs(['--set', 'peakEnter'])).toThrow('NAME=VALUE');
        expect(() => parseArgs(['--set', 'peakEnter='])).toThrow('NAME=VALUE');
        expect(() => parseArgs(['--set', 'peakEnter=abc'])).toThrow('NAME=VALUE');
        expect(() => parseArgs(['--set', 'bogus=1'])).toThrow('not a sectionEnergyConfig key');
        expect(() => parseArgs(['--set', 'peakEnter=1', '--set', 'peakEnter=2'])).toThrow('twice');
    });
});

describe('applyOverrides', () => {
    it('lays the overrides over the defaults', () => {
        expect(applyOverrides({ peakEnter: 0.9 })).toEqual({ ...sectionEnergyConfig, peakEnter: 0.9 });
        expect(applyOverrides({})).toEqual(sectionEnergyConfig);
    });

    it('reads --bounce and --beatless and accepts a trust key for --set', () => {
        const args = parseArgs(['--bounce', '--beatless', 'a.wav, b.wav', '--set', 'exitHoldSeconds=4']);
        expect(args.bounce).toBe(true);
        expect(args.beatless).toEqual(['a.wav', 'b.wav']);
        expect(args.overrides).toEqual({ exitHoldSeconds: 4 });
    });
});
