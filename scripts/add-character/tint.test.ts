import { describe, expect, it } from 'vitest';
import { chooseTint } from './tint';

describe('chooseTint', () => {
    it('honors --no-tint and an explicit material', () => {
        expect(chooseTint({ noTint: true, materials: ['Skin'] }).tinted).toBe(false);
        expect(chooseTint({ noTint: false, skinMaterial: 'Face', materials: ['Face', 'Coat'] })).toEqual({
            tinted: true,
            skinMaterial: 'Face',
        });
        expect(() => chooseTint({ noTint: false, skinMaterial: 'Nope', materials: ['Face'] })).toThrow(/Nope/);
    });
    it('does not tint a single atlas material', () => {
        expect(chooseTint({ noTint: false, materials: ['Body'] }).tinted).toBe(false);
    });
    it('picks the one skin or body material', () => {
        expect(chooseTint({ noTint: false, materials: ['Coat', 'Bodymat'] })).toMatchObject({
            tinted: true,
            skinMaterial: 'Bodymat',
        });
    });
    it('leaves ambiguous rigs untinted with a note', () => {
        const none = chooseTint({ noTint: false, materials: ['Coat', 'Hat'] });
        expect(none.tinted).toBe(false);
        expect(none.note).toContain('--skin-material');
        expect(chooseTint({ noTint: false, materials: ['Skin', 'Body'] }).tinted).toBe(false);
        expect(chooseTint({ noTint: false, materials: [] }).note).toContain('(none)');
    });
});
