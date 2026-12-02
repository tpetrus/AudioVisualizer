// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '~/test/renderWithProviders';
import { VisualizationCard } from './VisualizationCard';

describe('VisualizationCard', () => {
    it('links to the visualizer', () => {
        renderWithProviders(<VisualizationCard to="/cubes" title="Cubes" image="/cubes.png" />);

        const link = screen.getByRole('link', { name: 'Cubes' });
        expect(link).toHaveAttribute('href', '/cubes');
        expect(screen.getByRole('img', { name: 'Cubes' })).toHaveAttribute('src', '/cubes.png');
    });

    it('offers AVIF then WebP sources at two widths, with the PNG as the fallback', () => {
        const { container } = renderWithProviders(<VisualizationCard to="/cubes" title="Cubes" image="/cubes.png" />);

        const sources = [...container.querySelectorAll('picture > source')];
        expect(sources.map((source) => source.getAttribute('type'))).toEqual(['image/avif', 'image/webp']);
        expect(sources.map((source) => source.getAttribute('srcset'))).toEqual([
            '/cubes-640.avif 640w, /cubes-1200.avif 1200w',
            '/cubes-640.webp 640w, /cubes-1200.webp 1200w',
        ]);
        expect(sources.map((source) => source.getAttribute('sizes'))).toEqual([
            '(min-width: 640px) 33vw, 100vw',
            '(min-width: 640px) 33vw, 100vw',
        ]);
        expect(container.querySelector('picture > img')).toBe(screen.getByRole('img', { name: 'Cubes' }));
    });

    it('gives the image its intrinsic size and decodes it off the main thread', () => {
        renderWithProviders(<VisualizationCard to="/cubes" title="Cubes" image="/cubes.png" />);

        const img = screen.getByRole('img', { name: 'Cubes' });
        expect(img).toHaveAttribute('width', '1200');
        expect(img).toHaveAttribute('height', '900');
        expect(img).toHaveAttribute('decoding', 'async');
    });

    it('fetches a priority image eagerly and at high priority', () => {
        renderWithProviders(<VisualizationCard to="/cubes" title="Cubes" image="/cubes.png" priority />);

        const img = screen.getByRole('img', { name: 'Cubes' });
        expect(img).toHaveAttribute('fetchpriority', 'high');
        expect(img).toHaveAttribute('loading', 'eager');
    });

    it('shows the title as a caption that is hidden from assistive technology', () => {
        renderWithProviders(<VisualizationCard to="/cubes" title="Cubes" image="/cubes.png" />);

        const caption = screen.getByText('Cubes', { selector: 'span' });
        expect(caption).toBeVisible();
        expect(caption).toHaveAttribute('aria-hidden', 'true');
        // A slanted retro tag in the banner's blue; its hover animation lives in VisualizationCard.module.css.
        expect(caption).toHaveClass('bg-brand', '-skew-x-12', 'uppercase', 'italic');
        expect(caption.className).not.toContain('gradient');
        expect(screen.getAllByRole('link', { name: 'Cubes' })).toHaveLength(1);
    });

    it('leaves the default loading behaviour for a non-priority image', () => {
        renderWithProviders(<VisualizationCard to="/cubes" title="Cubes" image="/cubes.png" />);

        const img = screen.getByRole('img', { name: 'Cubes' });
        expect(img).not.toHaveAttribute('fetchpriority');
        expect(img).not.toHaveAttribute('loading');
    });
});
