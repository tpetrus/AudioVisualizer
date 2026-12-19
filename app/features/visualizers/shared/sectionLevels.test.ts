import { describe, expect, it, vi } from 'vitest';
import { asWebAudio, FakeAnalyserNode, FakeAudioContext } from '~/test/fakeWebAudio';
import { SectionLevelReader } from './sectionLevels';

function makeNode(write: (target: Uint8Array) => void): { fake: FakeAnalyserNode; node: AnalyserNode } {
    const fake = new FakeAnalyserNode(new FakeAudioContext());
    fake.getByteFrequencyData.mockImplementation(write);
    return { fake, node: asWebAudio<AnalyserNode>(fake) };
}

describe('SectionLevelReader', () => {
    it('reads full scale as 1 and silence as 0 in every band', () => {
        const reader = new SectionLevelReader();
        const loud = reader.read(makeNode((target) => target.fill(255)).node)!;
        expect(loud.bass).toBeCloseTo(1);
        expect(loud.mid).toBeCloseTo(1);
        expect(loud.high).toBeCloseTo(1);
        expect(reader.read(makeNode((target) => target.fill(0)).node)).toEqual({ bass: 0, mid: 0, high: 0 });
    });

    it('leaves the DC bin out of the bass, and keeps bass out of the highs', () => {
        const reader = new SectionLevelReader();
        expect(reader.read(makeNode((target) => target.fill(0).fill(255, 0, 1)).node)!.bass).toBe(0);
        const low = reader.read(makeNode((target) => target.fill(0).fill(255, 1, 6)).node)!;
        expect(low.bass).toBeGreaterThan(0.9);
        expect(low.high).toBe(0);
    });

    it('is undefined without an analyser and reuses its buffer for the same node', () => {
        const reader = new SectionLevelReader();
        expect(reader.read(undefined)).toBeUndefined();
        const buffers = new Set<Uint8Array>();
        const write = vi.fn((target: Uint8Array) => void buffers.add(target));
        const { fake, node } = makeNode(write);
        reader.read(node);
        reader.read(node);
        expect(buffers.size).toBe(1);
        // Another size is another spectrum.
        fake.fftSize = 4096;
        reader.read(node);
        expect(buffers.size).toBe(2);
    });
});
