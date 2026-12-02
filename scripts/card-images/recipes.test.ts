import { describe, expect, it } from 'vitest';
import { VISUALIZATIONS } from '../../app/features/landing/visualizations';
import { CARD_RECIPES } from './recipes';

// A new visualizer's card must be reproducible too, so adding one without a recipe fails here.
describe('CARD_RECIPES', () => {
    it('has exactly one recipe per landing card', () => {
        const names = VISUALIZATIONS.map((visualization) => visualization.to.slice(1)).sort();
        expect(Object.keys(CARD_RECIPES).sort()).toEqual(names);
    });

    it.each(Object.entries(CARD_RECIPES))('%s plays a local audio file from a non-negative time', (_, recipe) => {
        expect(recipe.track).toMatch(/\.(wav|mp3|flac|ogg|m4a)$/);
        expect(recipe.seconds).toBeGreaterThanOrEqual(0);
    });
});
