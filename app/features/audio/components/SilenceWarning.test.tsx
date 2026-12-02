// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SilenceWarning } from './SilenceWarning';

function renderWarning() {
    render(
        <div>
            <SilenceWarning />
            <p>outside</p>
        </div>,
    );
    return {
        button: screen.getByRole('button', { name: /No signal/ }),
        steps: () => screen.getByText(/Make sure something is playing/).closest('[id]') as HTMLElement,
    };
}

describe('SilenceWarning', () => {
    it('announces that no signal was detected and keeps the steps shut behind a small button', () => {
        const { button, steps } = renderWarning();

        expect(screen.getByRole('status')).toHaveTextContent('No audio signal detected');
        expect(button).toHaveAttribute('aria-expanded', 'false');
        expect(button).toHaveAttribute('aria-controls', steps().id);
        expect(steps()).not.toBeVisible();
    });

    it('opens the steps on a click and closes them with their own close button', async () => {
        const user = userEvent.setup();
        const { button, steps } = renderWarning();

        await user.click(button);
        expect(button).toHaveAttribute('aria-expanded', 'true');
        expect(steps()).toBeVisible();
        expect(screen.getAllByRole('listitem')).toHaveLength(4);
        expect(screen.getByText(/Voicemeeter Banana/)).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Close troubleshooting steps' }));
        expect(steps()).not.toBeVisible();
    });

    it('closes on Escape without letting the key reach a dialog listening on the document', async () => {
        const user = userEvent.setup();
        const { button, steps } = renderWarning();
        const dialogEscape = vi.fn();
        document.addEventListener('keydown', dialogEscape);

        await user.click(button);
        fireEvent.keyDown(button, { key: 'Escape' });
        expect(steps()).not.toBeVisible();
        expect(dialogEscape).not.toHaveBeenCalled();

        // Closed, it leaves Escape to the dialog, and other keys never close it.
        fireEvent.keyDown(button, { key: 'Escape' });
        expect(dialogEscape).toHaveBeenCalledTimes(1);
        await user.click(button);
        fireEvent.keyDown(button, { key: 'a' });
        expect(steps()).toBeVisible();
        document.removeEventListener('keydown', dialogEscape);
    });

    it('closes on a press outside, but not on a press inside the steps', async () => {
        const user = userEvent.setup();
        const { button, steps } = renderWarning();

        await user.click(button);
        fireEvent.pointerDown(screen.getByText(/Make sure something is playing/));
        expect(steps()).toBeVisible();
        fireEvent.pointerDown(screen.getByText('outside'));
        expect(steps()).not.toBeVisible();
    });
});
