import { describe, expect, it } from 'vitest';
import { parseBassSidecar } from '../ground-truth/bassSidecar';
import type { BassSidecar } from '../ground-truth/bassSidecarTypes';
import { type BassPass, bassSidecarName, mergeBassPass, pickBpm, renderBassSidecar } from './bassMerge';

const range = { from: 10, to: 50 };

describe('bassSidecarName and pickBpm', () => {
    it('names the sidecar after the track', () => {
        expect(bassSidecarName('a/fredagain1.wav')).toBe('fredagain1.bass.json');
        expect(bassSidecarName('noext')).toBe('noext.bass.json');
    });

    it('takes the first usable tempo', () => {
        expect(pickBpm(undefined, 0, Number.NaN, 124, 100)).toBe(124);
        expect(pickBpm(undefined)).toBeUndefined();
    });
});

describe('mergeBassPass', () => {
    const fresh = (pass: Parameters<typeof mergeBassPass>[0]['pass'], existing?: BassSidecar) =>
        mergeBassPass({ existing, pass, range, genre: 'house-techno', bpm: 124 });

    it('creates a tapped, real-split label with only the tapped family', () => {
        const made = fresh({ mode: 'kick', kicks: [11, 12] });
        expect(made).toMatchObject({ source: 'tapped', split: 'real', genre: 'house-techno', bpm: 124 });
        expect(made.kicks).toEqual([11, 12]);
        expect(made.notes).toEqual([]);
        expect(made.envelope).toBeUndefined();
        expect(made.recipeHash).toBeUndefined();
    });

    it('merges passes without touching the other families', () => {
        let label = fresh({ mode: 'kick', kicks: [11, 12] });
        label = fresh({ mode: 'bass', notes: [{ t: 11.5, hz: 55 }] }, label);
        label = fresh(
            {
                mode: 'span',
                kickAbsentSpans: [[20, 30]],
                bassAbsentSpans: [[40, 45]],
                sectionSpans: [{ start: 10, end: 50, kind: 'groove' }],
            },
            label,
        );
        label = fresh({ mode: 'kick', kicks: [13] }, label);
        expect(label.kicks).toEqual([13]);
        expect(label.notes).toEqual([{ t: 11.5, hz: 55 }]);
        expect(label.kickAbsentSpans).toEqual([[20, 30]]);
        expect(label.bassAbsentSpans).toEqual([[40, 45]]);
        expect(label.sectionSpans).toHaveLength(1);
    });

    it('takes genre and tempo from the existing file when not given', () => {
        const existing = fresh({ mode: 'kick', kicks: [11] });
        const merged = mergeBassPass({
            existing,
            pass: { mode: 'kick', kicks: [12] },
            range,
            genre: undefined,
            bpm: undefined,
        });
        expect(merged).toMatchObject({ genre: 'house-techno', bpm: 124 });
    });

    it('refuses without a genre, without a tempo, or over a non-tapped label', () => {
        const pass: BassPass = { mode: 'kick', kicks: [] };
        expect(() => mergeBassPass({ existing: undefined, pass, range, genre: undefined, bpm: 1 })).toThrow('--genre');
        expect(() =>
            mergeBassPass({ existing: undefined, pass, range, genre: 'dubstep-bass', bpm: undefined }),
        ).toThrow('No tempo');
        const generated = { ...fresh(pass), source: 'generated' } as BassSidecar;
        expect(() => mergeBassPass({ existing: generated, pass, range, genre: undefined, bpm: 1 })).toThrow(
            'generated label',
        );
    });
});

describe('renderBassSidecar', () => {
    it('writes text the validator accepts, byte for byte the same each time', () => {
        const label = fresh();
        const text = renderBassSidecar(label);
        expect(parseBassSidecar(text).kicks).toEqual([11]);
        expect(renderBassSidecar(parseBassSidecar(text))).toBe(text);
    });

    it('refuses labels the validator rejects', () => {
        const label = { ...fresh(), kickAbsentSpans: [[5, 1]] } as unknown as BassSidecar;
        expect(() => renderBassSidecar(label)).toThrow('not a valid .bass.json');
    });
});

function fresh(): BassSidecar {
    return mergeBassPass({
        existing: undefined,
        pass: { mode: 'kick', kicks: [11] },
        range,
        genre: 'house-techno',
        bpm: 124,
    });
}
