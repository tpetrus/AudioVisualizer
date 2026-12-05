import { describe, expect, it } from 'vitest';
import { buildPass, type KeyEvent } from './bassPass';

const range = { from: 10, to: 50 };
const space = (...times: number[]): KeyEvent[] => times.map((t) => ({ key: 'space', t }));

describe('buildPass', () => {
    it('kick mode removes the offset, cleans double hits and keeps only the excerpt', () => {
        const { pass } = buildPass({
            mode: 'kick',
            events: space(5, 11.1, 11.15, 12.1, 60),
            offsetMs: -100,
            range,
        });
        expect(pass.mode === 'kick' && pass.kicks.map((t) => Math.round(t * 100) / 100)).toEqual([11.2, 12.2]);
    });

    it('kick mode snaps and reports how many', () => {
        const { pass, messages } = buildPass({
            mode: 'kick',
            events: space(11.02, 13),
            offsetMs: 0,
            range,
            snap: { onsets: [11], windowSeconds: 0.04 },
        });
        expect(pass).toEqual({ mode: 'kick', kicks: [11, 13] });
        expect(messages[0]).toContain('1 of 2 taps snapped');
    });

    it('bass mode skips notes without a clear pitch and says no audio when there is none', () => {
        const rate = 8000;
        const low = new Float32Array(rate * 3).map((_, i) => Math.sin((2 * Math.PI * 50 * i) / rate));
        const withAudio = buildPass({
            mode: 'bass',
            events: space(11, 12),
            offsetMs: 0,
            range: { from: 0, to: 3 },
            pitch: { low, sampleRate: rate },
        });
        // Both onsets fall in the excerpt 0..3 only when below 3 s, so use times inside it.
        expect(withAudio.pass).toEqual({ mode: 'bass', notes: [] });
        const inside = buildPass({
            mode: 'bass',
            events: space(0.5, 2.9),
            offsetMs: 0,
            range: { from: 0, to: 3 },
            pitch: { low, sampleRate: rate },
        });
        expect(inside.pass.mode === 'bass' && inside.pass.notes).toHaveLength(1);
        expect(inside.messages[0]).toContain('1 skipped');
        expect(buildPass({ mode: 'bass', events: space(11), offsetMs: 0, range }).messages[0]).toContain('No audio');
    });

    it('span mode toggles spans and starts sections, calibrated', () => {
        const events: KeyEvent[] = [
            { key: 'k', t: 20.1 },
            { key: 'k', t: 30.1 },
            { key: 'b', t: 40.1 },
            { key: '1', t: 10.1 },
            { key: '4', t: 30.1 },
        ];
        const { pass } = buildPass({ mode: 'span', events, offsetMs: 100, range });
        expect(pass.mode === 'span' && pass.kickAbsentSpans).toEqual([[20, 30]]);
        expect(pass.mode === 'span' && pass.bassAbsentSpans).toEqual([[40, 50]]);
        expect(pass.mode === 'span' && pass.sectionSpans).toEqual([
            { start: 10, end: 30, kind: 'groove' },
            { start: 30, end: 50, kind: 'drop' },
        ]);
    });
});
