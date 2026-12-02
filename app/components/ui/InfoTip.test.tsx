// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { InfoTip } from './InfoTip';

function renderTip() {
    render(<InfoTip label="About glow">Adds bloom around bright parts.</InfoTip>);
    return {
        button: screen.getByRole('button', { name: 'About glow' }),
        tip: screen.getByText('Adds bloom around bright parts.'),
    };
}

describe('InfoTip', () => {
    it('starts hidden but describes its button, so a screen reader hears it on focus', () => {
        const { button, tip } = renderTip();
        expect(tip).toHaveAttribute('role', 'tooltip');
        expect(tip).not.toBeVisible();
        expect(button).toHaveAccessibleDescription('Adds bloom around bright parts.');
    });

    it('shows on hover and hides when the pointer leaves', async () => {
        const user = userEvent.setup();
        const { button, tip } = renderTip();

        await user.hover(button);
        expect(tip).toBeVisible();
        await user.unhover(button);
        expect(tip).not.toBeVisible();
    });

    it('shows on keyboard focus, hides on Escape and on blur', async () => {
        const user = userEvent.setup();
        const { button, tip } = renderTip();

        await user.tab();
        expect(button).toHaveFocus();
        expect(tip).toBeVisible();
        await user.keyboard('a');
        expect(tip).toBeVisible();
        await user.keyboard('{Escape}');
        expect(tip).not.toBeVisible();

        fireEvent.focus(button);
        expect(tip).toBeVisible();
        fireEvent.blur(button);
        expect(tip).not.toBeVisible();
    });

    it('toggles on a tap, for touch screens without hover', () => {
        const { button, tip } = renderTip();

        fireEvent.click(button);
        expect(tip).toBeVisible();
        fireEvent.click(button);
        expect(tip).not.toBeVisible();
    });
});
