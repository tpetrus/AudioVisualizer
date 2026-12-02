// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoadingOrb } from './LoadingOrb';

describe('LoadingOrb', () => {
    it('is a status that names what is loading, with its drawing hidden from screen readers', () => {
        render(<LoadingOrb label="Loading enhanced graphics" />);

        const status = screen.getByRole('status');
        expect(status).toHaveTextContent('Loading enhanced graphics');
        expect(status.querySelector('[aria-hidden="true"]')).not.toBeNull();
    });

    it('throws a full ring of sparks on each of the four beats, each beat a little later than the last', () => {
        const { container } = render(<LoadingOrb label="Loading" />);

        const sprays = [...container.querySelectorAll<HTMLElement>('[style*="--delay"]')];
        expect(sprays.map((spray) => spray.style.getPropertyValue('--delay'))).toEqual([
            '0ms',
            '500ms',
            '1000ms',
            '1500ms',
        ]);
        for (const spray of sprays) {
            const sparks = [...spray.children] as HTMLElement[];
            expect(sparks).toHaveLength(16);
            // Every side: the sparks fly out to the left and right, up and down.
            const xs = sparks.map((spark) => parseFloat(spark.style.getPropertyValue('--to-x')));
            const ys = sparks.map((spark) => parseFloat(spark.style.getPropertyValue('--to-y')));
            expect(Math.min(...xs)).toBeLessThan(0);
            expect(Math.max(...xs)).toBeGreaterThan(0);
            expect(Math.min(...ys)).toBeLessThan(0);
            expect(Math.max(...ys)).toBeGreaterThan(0);
        }
    });
});
