import { describe, expect, it } from 'vitest';
import { presenceWindows, scorePresence } from './presenceScore';

// 10 ticks per second, 10 s: bass absent 4..6 s.
const spans: [number, number][] = [[4, 6]];

describe('scorePresence', () => {
    it('scores present time at weight >= 0.8 and absent time under 0.2', () => {
        const presence = new Float32Array(100).fill(1);
        for (let i = 40; i < 60; i++) presence[i] = 0.05;
        const score = scorePresence(presence, 10, spans, 0);
        expect(score.presentServed).toBe(1);
        expect(score.absentQuiet).toBe(1);
        expect(score.presentSeconds).toBeCloseTo(8);
        expect(score.absentSeconds).toBeCloseTo(2);
    });

    it('counts what is wrong and leaves the warm-up out', () => {
        const presence = new Float32Array(100).fill(1);
        for (let i = 0; i < 40; i++) presence[i] = 0.1;
        for (let i = 40; i < 50; i++) presence[i] = 1;
        for (let i = 50; i < 60; i++) presence[i] = 0;
        const score = scorePresence(presence, 10, spans, 3);
        expect(score.absentQuiet).toBeCloseTo(0.5);
        // Present after 3 s: 3..4 s (10 ticks, quiet) and 6..10 s (40 ticks, served).
        expect(score.presentSeconds).toBeCloseTo(5);
        expect(score.presentServed).toBeCloseTo(0.8);
    });

    it('is null where there is no time of a kind', () => {
        expect(scorePresence(new Float32Array(10), 10, [], 0).absentQuiet).toBeNull();
        expect(scorePresence(new Float32Array(10), 10, [[0, 5]], 0).presentServed).toBeNull();
    });
});

describe('presenceWindows', () => {
    it('averages the presence and the present share per window', () => {
        const presence = new Float32Array(100).fill(0.5);
        const windows = presenceWindows(presence, 10, spans, 5);
        expect(windows).toHaveLength(2);
        expect(windows[0].meanPresence).toBeCloseTo(0.5);
        expect(windows[0].presentShare).toBeCloseTo(0.8);
        expect(windows[1].presentShare).toBeCloseTo(0.8);
    });
});
