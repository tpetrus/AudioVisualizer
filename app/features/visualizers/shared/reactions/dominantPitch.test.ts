import { describe, expect, it } from 'vitest';
import { DominantPitch } from './dominantPitch';
import { reactionConfig } from './reactionConfig';

const DT = 1 / 60;

function chromaOf(values: Record<number, number>): Float32Array {
    const chroma = new Float32Array(12);
    for (const [bin, value] of Object.entries(values)) {
        chroma[Number(bin)] = value;
    }
    return chroma;
}

function run(pitch: DominantPitch, chroma: Float32Array, seconds: number): void {
    for (let i = 0; i < seconds * 60; i++) {
        pitch.update(chroma, DT);
    }
}

describe('DominantPitch', () => {
    it('stays at -1 until the chroma has energy', () => {
        const pitch = new DominantPitch();
        run(pitch, new Float32Array(12), 2);
        expect(pitch.pitchClass).toBe(-1);
        // The smoothing starts from silence here, so the class appears once the new energy has built up.
        run(pitch, chromaOf({ 4: 0.8 }), 1);
        expect(pitch.pitchClass).toBe(4);
    });

    it('does not switch for a short change, then switches after the dwell', () => {
        const pitch = new DominantPitch();
        run(pitch, chromaOf({ 0: 0.9 }), 2);
        expect(pitch.pitchClass).toBe(0);
        // The smoothed values take a while to cross over; a change shorter than that never switches.
        run(pitch, chromaOf({ 7: 0.9 }), 1.5);
        expect(pitch.pitchClass).toBe(0);
        run(pitch, chromaOf({ 7: 0.9 }), 20);
        expect(pitch.pitchClass).toBe(7);
    });

    it('does not flicker on noisy chroma hovering between two classes (F9)', () => {
        const pitch = new DominantPitch();
        run(pitch, chromaOf({ 2: 0.8, 9: 0.6 }), 3);
        expect(pitch.pitchClass).toBe(2);
        let seed = 12345;
        const rand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        const changes = new Set<number>();
        for (let i = 0; i < 60 * 60; i++) {
            const chroma = chromaOf({ 2: 0.6 + 0.2 * rand(), 9: 0.6 + 0.2 * rand() });
            pitch.update(chroma, DT);
            changes.add(pitch.pitchClass);
        }
        expect(changes.size).toBe(1);
    });

    it('resets the dwell when the challenger loses its lead', () => {
        const pitch = new DominantPitch();
        run(pitch, chromaOf({ 0: 0.9 }), 2);
        // Almost long enough, then the old class returns.
        run(pitch, chromaOf({ 5: 0.9 }), 6);
        run(pitch, chromaOf({ 0: 0.9 }), 10);
        expect(pitch.pitchClass).toBe(0);
        run(pitch, chromaOf({ 5: 0.9 }), 3.5);
        expect(pitch.pitchClass).toBe(0);
    });

    it('restarts the dwell when a different challenger takes over', () => {
        const pitch = new DominantPitch({ ...reactionConfig.pitch, smoothingTauSeconds: 0.01 });
        run(pitch, chromaOf({ 0: 0.9 }), 1);
        run(pitch, chromaOf({ 3: 0.9 }), 3);
        run(pitch, chromaOf({ 6: 0.9 }), 3);
        expect(pitch.pitchClass).toBe(0);
        run(pitch, chromaOf({ 6: 0.9 }), 1.5);
        expect(pitch.pitchClass).toBe(6);
    });
});
