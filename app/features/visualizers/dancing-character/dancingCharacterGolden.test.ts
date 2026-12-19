import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SectionPhase } from '~/features/rhythm/sectionEnergy';
import { runGolden } from './dancingCharacterGolden.testing';

// What the scene showed before the intensity reactions existed, recorded from commit 8db52132 and never rewritten: one
// string of numbers per sample (see `sample` in dancingCharacterGolden.testing.ts). Intensity 0 has to reproduce it.
const GOLDEN = (
    JSON.parse(readFileSync(join(import.meta.dirname, 'dancingCharacterGolden.json'), 'utf8')) as string[]
).map((row) => row.split(' ').map(Number));

function expectGolden(samples: number[][]): void {
    expect(samples).toHaveLength(GOLDEN.length);
    samples.forEach((row, i) => {
        expect(row).toHaveLength(GOLDEN[i].length);
        row.forEach((value, k) => expect(value, `sample ${i}, value ${k}`).toBeCloseTo(GOLDEN[i][k], 4));
    });
}

describe('the look before the intensity reactions', () => {
    it('is reproduced', () => {
        expectGolden(runGolden());
    });

    // AC4: whatever the music does, and with the strobe checked.
    it('is what Intensity 0 shows through breaks, build-ups, peaks and drops, strobe checked or not', () => {
        for (const strobe of [false, true]) {
            const samples = runGolden({
                settings: { intensity: 0, strobe },
                decorate: (frame, index) => {
                    const seconds = index / 60;
                    frame.intensity = {
                        level: 0.5 + 0.5 * Math.sin(seconds),
                        phase: (Math.floor(seconds / 2) % 4) as SectionPhase,
                        build: (seconds / 4) % 1,
                        dropCount: Math.floor(seconds / 8),
                        dropAge: seconds < 8 ? Infinity : seconds % 8,
                    };
                },
            });
            expectGolden(samples);
        }
    });
});
