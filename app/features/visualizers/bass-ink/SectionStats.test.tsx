// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSectionReadout } from './bassInkBounce';
import { SectionStats } from './SectionStats';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('SectionStats', () => {
    it('shows the first reading, then follows the mutated readout every 100 ms', () => {
        const section = createSectionReadout();
        render(<SectionStats section={section} />);
        expect(screen.getByText(/warm-up/)).toBeInTheDocument();
        expect(screen.getByText('core gate: closed')).toBeInTheDocument();
        expect(screen.getByText('trend +0.00')).toBeInTheDocument();

        section.level = 0.62;
        section.trend = -0.25;
        section.phase = 2;
        section.coreGate = 1;
        act(() => {
            vi.advanceTimersByTime(100);
        });
        expect(screen.getByText(/peak/)).toBeInTheDocument();
        expect(screen.getByText('62%', { selector: 'span' })).toBeInTheDocument();
        expect(screen.getByText('trend -0.25')).toBeInTheDocument();
        expect(screen.getByText('core gate: open')).toBeInTheDocument();
    });

    it('clears its interval on unmount', () => {
        const { unmount } = render(<SectionStats section={createSectionReadout()} />);
        expect(vi.getTimerCount()).toBe(1);
        unmount();
        expect(vi.getTimerCount()).toBe(0);
    });
});
