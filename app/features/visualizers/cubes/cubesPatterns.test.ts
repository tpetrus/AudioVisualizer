import { describe, expect, it } from 'vitest';
import { FORMATION_COUNT } from '~/features/visualizers/shared/reactions/reactionTypes';
import { createPatternFields, CUBES_PATTERNS, levelAt, showsPattern } from './cubesPatterns';

describe('CUBES_PATTERNS', () => {
    it('has one pattern per formation the director picks from, columns first', () => {
        expect(CUBES_PATTERNS).toHaveLength(FORMATION_COUNT);
        expect(CUBES_PATTERNS[0].name).toBe('columns');
        expect(CUBES_PATTERNS[0].distance).toBeUndefined();
    });
});

describe('createPatternFields', () => {
    // 11 by 7 visible cubes and a margin of one on each side.
    const COLUMNS = 13;
    const ROWS = 9;
    const fields = createPatternFields(COLUMNS, ROWS, 1);
    const at = (pattern: number, x: number, y: number) => fields[pattern]![x * ROWS + y];

    it('has no field for columns, and 0 in the middle to 1 at the farthest visible cube for the others', () => {
        expect(fields[0]).toBeUndefined();
        for (let pattern = 1; pattern < CUBES_PATTERNS.length; pattern++) {
            expect(at(pattern, 6, 4)).toBe(0);
            expect(at(pattern, 1, 1)).toBeCloseTo(1, 6);
            expect(Math.max(...fields[pattern]!)).toBe(1);
        }
    });

    it('gives each pattern its shape: circles, a diamond and rows', () => {
        // Three to the side is as far as three up on a circle and on the diamond; a row does not care about the side.
        expect(at(1, 9, 4)).toBeCloseTo(at(1, 6, 7), 6);
        expect(at(1, 8, 6)).toBeLessThan(at(1, 9, 5));
        expect(at(2, 8, 6)).toBeCloseTo(at(2, 9, 5), 6);
        expect(at(3, 9, 5)).toBeCloseTo(at(3, 2, 5), 6);
        expect(at(3, 6, 6)).toBeGreaterThan(at(3, 6, 5));
    });

    it('stays finite on the smallest grid', () => {
        for (const field of createPatternFields(1, 1, 1).slice(1)) expect(Array.from(field!)).toEqual([0]);
    });
});

describe('levelAt', () => {
    it('reads between two bands and holds the ends', () => {
        const levels = Float32Array.from([0, 1, 0.5]);
        expect(levelAt(levels, 0)).toBe(0);
        expect(levelAt(levels, 0.25)).toBeCloseTo(0.5, 6);
        expect(levelAt(levels, 0.75)).toBeCloseTo(0.75, 6);
        expect(levelAt(levels, 1)).toBe(0.5);
        expect(levelAt(Float32Array.from([0.3]), 0.7)).toBeCloseTo(0.3, 6);
    });
});

describe('showsPattern', () => {
    it('is false for plain columns or no weights', () => {
        expect(showsPattern(undefined)).toBe(false);
        expect(showsPattern(Float32Array.from([1, 0, 0, 0]))).toBe(false);
        expect(showsPattern(Float32Array.from([0.9, 0.1, 0, 0]))).toBe(true);
    });
});
