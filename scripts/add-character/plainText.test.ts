import { describe, expect, it } from 'vitest';
import { SKETCHFAB_PAGE, plainText } from './plainText';

describe('plainText', () => {
    it('makes one trimmed line without control characters or backticks', () => {
        expect(plainText('  a\tb\r\n c\u0000d\u2028e `f`  ')).toBe("a b c d e 'f'");
    });
    it('caps the length with an ellipsis', () => {
        expect(plainText('abcdefghij', 5)).toBe('abcd…');
        expect(plainText('abcde', 5)).toBe('abcde');
    });
});

describe('SKETCHFAB_PAGE', () => {
    it('accepts a model page and nothing else', () => {
        expect(
            SKETCHFAB_PAGE.test(
                'https://sketchfab.com/3d-models/western-cowboy-rigged-160bf043b71c458984c81c717b7483c9',
            ),
        ).toBe(true);
        expect(SKETCHFAB_PAGE.test('http://sketchfab.com/3d-models/x-160bf043b71c458984c81c717b7483c9')).toBe(false);
        expect(SKETCHFAB_PAGE.test('https://evil.test/3d-models/x')).toBe(false);
        expect(SKETCHFAB_PAGE.test('https://sketchfab.com/3d-models/x y')).toBe(false);
    });
});
