import { describe, expect, it } from 'vitest';
import { createYarnRibbon } from './yarnChaseGeometry';

describe('createYarnRibbon', () => {
    it('runs from 0 to 1 in two vertices per step, crowded toward the middle', () => {
        const geometry = createYarnRibbon(100);
        const position = geometry.getAttribute('position');
        expect(position.count).toBe(202);
        expect(geometry.getIndex()?.count).toBe(600);
        expect(position.getX(0)).toBe(0);
        expect(position.getX(201)).toBe(1);
        for (let i = 2; i < position.count; i += 2) expect(position.getX(i)).toBeGreaterThan(position.getX(i - 2));
        expect(position.getX(102) - position.getX(100)).toBeLessThan(position.getX(2) - position.getX(0));
        expect([position.getY(0), position.getY(1)]).toEqual([-1, 1]);
    });
});
