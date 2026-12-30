import { describe, expect, it } from 'vitest';
import { asWebAudio, FakeAnalyserNode } from '~/test/fakeWebAudio';
import { ReactionBassReader } from './reactionBassReader';

function analyser(level: number): AnalyserNode {
    const node = new FakeAnalyserNode();
    node.fftSize = 2048;
    node.getByteFrequencyData.mockImplementation((out: Uint8Array) => out.fill(level));
    return asWebAudio<AnalyserNode>(node);
}

describe('ReactionBassReader', () => {
    it('reads 0 without a source', () => {
        const reader = new ReactionBassReader();
        expect(reader.bind(undefined)).toBe(false);
        expect(reader.read()).toBe(0);
    });

    it('reads the bass level of the bound source and reports every change of source', () => {
        const reader = new ReactionBassReader();
        const first = analyser(255);
        expect(reader.bind(first)).toBe(true);
        expect(reader.bind(first)).toBe(false);
        expect(reader.read()).toBe(1);

        expect(reader.bind(analyser(51))).toBe(true);
        expect(reader.read()).toBeCloseTo(0.2);

        expect(reader.bind(undefined)).toBe(true);
        expect(reader.read()).toBe(0);
    });
});
