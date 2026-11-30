import { describe, expect, it } from 'vitest';
import { LayerDescriptors, type DescriptorFrame } from './descriptors';
import { HARMONIC_MIN_HOPS } from './layerConfig';

const SAMPLE_RATE = 48000;
const BIN_COUNT = 1024;
const BIN_HZ = SAMPLE_RATE / 2048;
const HOP = 1024 / SAMPLE_RATE;
// The analyser's floor in a quiet room: well under the descriptors' level floor.
const FLOOR = 1e-10;

// A deterministic stream of uniform numbers, so a spec's noise is the same on every run.
function random(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state * 1664525 + 1013904223) % 4294967296;
        return (state + 1) / 4294967297;
    };
}

interface SpectrumParts {
    // Partials: [frequency in Hz, power].
    tones?: [number, number][];
    // Mean power per bin of an exponentially distributed (noise-like) component.
    noise?: number;
}

function makeSpectrum(parts: SpectrumParts, next: () => number, out = new Float32Array(BIN_COUNT)): Float32Array {
    out.fill(FLOOR);
    for (const [hz, power] of parts.tones ?? []) {
        out[Math.round(hz / BIN_HZ)] += power;
    }
    if (parts.noise) {
        for (let k = 0; k < BIN_COUNT; k++) {
            out[k] += -Math.log(next()) * parts.noise;
        }
    }
    return out;
}

const TONE: SpectrumParts = {
    tones: [
        [1000, 1e-2],
        [2000, 5e-3],
        [3000, 2e-3],
    ],
};
const HIT: SpectrumParts = { noise: 3e-3, tones: TONE.tones };

class Run {
    readonly descriptors = new LayerDescriptors(BIN_COUNT, BIN_HZ);
    readonly out: DescriptorFrame = { lead: 0, percussive: 0, percussiveValid: false, brightness: 0 };
    readonly next = random(7);
    time = 10;
    private readonly power = new Float32Array(BIN_COUNT);

    hop(parts: SpectrumParts): DescriptorFrame {
        this.time += HOP;
        makeSpectrum(parts, this.next, this.power);
        this.descriptors.process(this.time, this.power, this.out);
        return this.out;
    }

    hops(seconds: number, parts: SpectrumParts): DescriptorFrame {
        const count = Math.round(seconds / HOP);
        for (let i = 0; i < count; i++) this.hop(parts);
        return this.out;
    }
}

describe('LayerDescriptors', () => {
    it('reads 0 for everything in silence', () => {
        const run = new Run();
        run.hops(1, {});
        expect(run.out.lead).toBe(0);
        expect(run.out.percussive).toBe(0);
        expect(run.out.brightness).toBe(0);
    });

    it('needs a few hops in the window before the percussive split is valid', () => {
        const run = new Run();
        for (let i = 1; i < HARMONIC_MIN_HOPS; i++) {
            expect(run.hop(TONE).percussiveValid).toBe(false);
        }
        expect(run.hop(TONE).percussiveValid).toBe(true);
    });

    it('raises the lead for a harmonic tone in 300 Hz to 4 kHz after silence, and lets it go after', () => {
        const run = new Run();
        run.hops(1, {});
        run.hops(0.3, TONE);
        expect(run.out.lead).toBeGreaterThan(0.5);
        const playing = run.out.lead;
        // Held for a moment after the tone stops, then gone.
        run.hops(0.2, {});
        expect(run.out.lead).toBeGreaterThan(playing * 0.4);
        run.hops(1, {});
        expect(run.out.lead).toBeLessThan(playing * 0.5);
        run.hops(4, {});
        expect(run.out.lead).toBe(0);
    });

    it('does not raise the lead for a tone below 300 Hz, or for noise', () => {
        const bass = new Run();
        bass.hops(1, {});
        bass.hops(1, { tones: [[100, 1e-2]] });
        expect(bass.out.lead).toBeLessThan(0.1);

        const noise = new Run();
        noise.hops(1, {});
        noise.hops(1, { noise: 1e-4 });
        expect(noise.out.lead).toBeLessThan(0.1);
    });

    it('reads a steady tone as harmonic and a hit over it as percussive, then falls back', () => {
        const run = new Run();
        run.hops(1, TONE);
        expect(run.out.percussive).toBeLessThan(0.05);
        const steady = run.out.percussive;
        run.hop(HIT);
        run.hop(HIT);
        expect(run.out.percussive).toBeGreaterThan(steady + 0.2);
        run.hops(1, TONE);
        expect(run.out.percussive).toBeLessThan(0.05);
    });

    it('moves percussive toward harmonic when a tone plays over drums', () => {
        const run = new Run();
        // Drum hits every 0.25 s on the floor.
        const drums = (count: number) => {
            let peak = 0;
            for (let i = 0; i < count; i++) {
                run.hop(i % 12 === 0 ? { noise: 3e-3 } : {});
                peak = Math.max(peak, run.out.percussive);
            }
            return peak;
        };
        const drumsOnly = drums(60);
        expect(drumsOnly).toBeGreaterThan(0.2);
        // The tone holds, and the percussive reading of a hit over it shrinks against the harmonic energy.
        run.hops(1, TONE);
        let over = 0;
        for (let i = 0; i < 60; i++) {
            run.hop(i % 12 === 0 ? { noise: 3e-3, tones: TONE.tones } : TONE);
            over = Math.max(over, run.out.percussive);
        }
        expect(over).toBeLessThan(drumsOnly);
    });

    it('reads brightness from the spectral centroid: dark for a low tone, bright for a high one', () => {
        const dark = new Run();
        dark.hops(1, { tones: [[150, 1e-2]] });
        const bright = new Run();
        bright.hops(1, { tones: [[10000, 1e-2]] });
        const mid = new Run();
        mid.hops(1, { tones: [[1500, 1e-2]] });
        expect(dark.out.brightness).toBe(0);
        expect(bright.out.brightness).toBe(1);
        expect(mid.out.brightness).toBeGreaterThan(0.3);
        expect(mid.out.brightness).toBeLessThan(0.7);
    });

    it('does not flash when started in the middle of a held tone', () => {
        const run = new Run();
        const seen: number[] = [];
        for (let i = 0; i < 100; i++) {
            run.hop(TONE);
            seen.push(run.out.lead);
        }
        expect(Math.max(...seen)).toBe(0);
        expect(run.out.brightness).toBeGreaterThan(0.3);
    });

    it('starts over after a gap or a clock that went back', () => {
        const run = new Run();
        run.hops(0.5, TONE);
        expect(run.out.percussiveValid).toBe(true);
        run.time += 1;
        expect(run.hop(TONE).percussiveValid).toBe(false);
        run.hops(0.5, TONE);
        expect(run.out.percussiveValid).toBe(true);
        run.time -= 5;
        expect(run.hop(TONE).percussiveValid).toBe(false);
    });

    it('reset forgets the held hops', () => {
        const run = new Run();
        run.hops(0.5, TONE);
        run.descriptors.reset();
        expect(run.hop(TONE).percussiveValid).toBe(false);
    });

    it('is tolerant of a spectrum with fewer bins than the lead band', () => {
        const small = new LayerDescriptors(8, BIN_HZ);
        const out: DescriptorFrame = { lead: 0, percussive: 0, percussiveValid: false, brightness: 0 };
        const power = new Float32Array(8).fill(1e-2);
        small.process(1, power, out);
        small.process(1 + HOP, power, out);
        expect(Number.isFinite(out.lead)).toBe(true);
        expect(out.lead).toBe(0);
    });
});
