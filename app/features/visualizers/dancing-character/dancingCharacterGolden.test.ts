import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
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
});
