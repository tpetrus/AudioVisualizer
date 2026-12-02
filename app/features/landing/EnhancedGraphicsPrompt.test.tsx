// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENHANCED_GRAPHICS_KEY } from '~/features/settings/enhancedGraphicsStore';
import { ENHANCED_GRAPHICS_PROMPT_SEEN_KEY } from '~/features/settings/enhancedGraphicsPromptStore';
import { EnhancedGraphicsPrompt } from './EnhancedGraphicsPrompt';

// The probe is specced in capability.test.ts; here the hint is a switch the spec flips. It is only true when asked
// for (enabled), as the real hook is.
const probe = { passes: true };
vi.mock('~/features/settings/useCapabilityHint', () => ({
    useCapabilityHint: (enabled: boolean) => enabled && probe.passes,
}));

// Cleared before each test, not after: the shared cleanup unmounts after this file's afterEach, and an unmount flushes
// any effect still pending, so a late write from one test could otherwise land in the next one's storage.
beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    probe.passes = true;
    vi.restoreAllMocks();
});

const dialog = () => screen.queryByRole('dialog', { name: 'Turn on enhanced graphics?' });

// Waits until the prompt is fully open, not just in the DOM. findByRole polls outside act, so under load it can return
// between the commit and the passive effects: the dialog's Escape listener, the seen flag and the focus move. Turn on
// taking focus is the last of those effects, so once it has focus every effect of the opening has run.
async function waitForPrompt() {
    await waitFor(() => expect(screen.getByRole('button', { name: 'Turn on' })).toHaveFocus());
    return screen.getByRole('dialog', { name: 'Turn on enhanced graphics?' });
}

describe('EnhancedGraphicsPrompt', () => {
    it('opens on a capable, unseen first visit with Turn on focused', async () => {
        render(<EnhancedGraphicsPrompt blocked={false} />);

        expect(await waitForPrompt()).toBeInTheDocument();
        expect(screen.getByText(/Richer lighting, glow and depth in the visualizers/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Turn on' })).toHaveFocus();
    });

    it('counts as seen as soon as it shows, before any answer', async () => {
        const { unmount } = render(<EnhancedGraphicsPrompt blocked={false} />);

        expect(await waitForPrompt()).toBeInTheDocument();
        expect(localStorage.getItem(ENHANCED_GRAPHICS_PROMPT_SEEN_KEY)).toBe('1');
        // Leaving without answering, as a reload or a closed tab does, must not bring it back.
        unmount();
        render(<EnhancedGraphicsPrompt blocked={false} />);
        await act(async () => {});
        expect(dialog()).toBeNull();
    });

    it('does not open when a value is stored after mount but before the probe passes', async () => {
        probe.passes = false;
        const { rerender } = render(<EnhancedGraphicsPrompt blocked={false} />);
        // Let the mount-time storage read run while nothing is stored yet.
        await act(async () => {});
        localStorage.setItem(ENHANCED_GRAPHICS_KEY, 'false');

        probe.passes = true;
        rerender(<EnhancedGraphicsPrompt blocked={false} />);

        expect(dialog()).not.toBeInTheDocument();
        expect(localStorage.getItem(ENHANCED_GRAPHICS_PROMPT_SEEN_KEY)).toBeNull();
    });

    it('Turn on enables the setting, writes the flag and closes for good', async () => {
        const user = userEvent.setup();
        const { rerender } = render(<EnhancedGraphicsPrompt blocked={false} />);

        await waitForPrompt();
        await user.click(screen.getByRole('button', { name: 'Turn on' }));

        expect(localStorage.getItem(ENHANCED_GRAPHICS_KEY)).toBe('true');
        expect(localStorage.getItem(ENHANCED_GRAPHICS_PROMPT_SEEN_KEY)).toBe('1');
        expect(dialog()).not.toBeInTheDocument();

        rerender(<EnhancedGraphicsPrompt blocked />);
        rerender(<EnhancedGraphicsPrompt blocked={false} />);
        expect(dialog()).not.toBeInTheDocument();
    });

    it('Not now leaves the setting alone and writes the flag', async () => {
        const user = userEvent.setup();
        render(<EnhancedGraphicsPrompt blocked={false} />);

        await waitForPrompt();
        await user.click(screen.getByRole('button', { name: 'Not now' }));

        expect(localStorage.getItem(ENHANCED_GRAPHICS_KEY)).toBeNull();
        expect(localStorage.getItem(ENHANCED_GRAPHICS_PROMPT_SEEN_KEY)).toBe('1');
        expect(dialog()).not.toBeInTheDocument();
    });

    it('Escape leaves the setting alone and writes the flag', async () => {
        const user = userEvent.setup();
        render(<EnhancedGraphicsPrompt blocked={false} />);
        await waitForPrompt();

        await user.keyboard('{Escape}');

        expect(localStorage.getItem(ENHANCED_GRAPHICS_KEY)).toBeNull();
        expect(localStorage.getItem(ENHANCED_GRAPHICS_PROMPT_SEEN_KEY)).toBe('1');
        expect(dialog()).not.toBeInTheDocument();
    });

    it('stays closed when the device does not pass the probe', () => {
        probe.passes = false;
        render(<EnhancedGraphicsPrompt blocked={false} />);
        expect(dialog()).not.toBeInTheDocument();
    });

    it.each(['true', 'false'])('stays closed when the preference is already stored as %s', (value) => {
        localStorage.setItem(ENHANCED_GRAPHICS_KEY, value);
        render(<EnhancedGraphicsPrompt blocked={false} />);
        expect(dialog()).not.toBeInTheDocument();
    });

    it('stays closed when it was seen before', () => {
        localStorage.setItem(ENHANCED_GRAPHICS_PROMPT_SEEN_KEY, '1');
        render(<EnhancedGraphicsPrompt blocked={false} />);
        expect(dialog()).not.toBeInTheDocument();
    });

    it('stays closed when storage throws', () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        render(<EnhancedGraphicsPrompt blocked={false} />);
        expect(dialog()).not.toBeInTheDocument();
    });

    it('does not open while another dialog is open, then opens once it is gone', async () => {
        const { rerender } = render(<EnhancedGraphicsPrompt blocked />);
        expect(dialog()).not.toBeInTheDocument();

        rerender(<EnhancedGraphicsPrompt blocked={false} />);
        expect(await waitForPrompt()).toBeInTheDocument();
    });

    it('stays as it is when another dialog opens while it is up', async () => {
        const { rerender } = render(<EnhancedGraphicsPrompt blocked={false} />);
        await waitForPrompt();

        rerender(<EnhancedGraphicsPrompt blocked />);
        expect(dialog()).toBeInTheDocument();
    });
});
