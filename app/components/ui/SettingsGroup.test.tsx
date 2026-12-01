// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SettingsGroup } from './SettingsGroup';

describe('SettingsGroup', () => {
    it('is a group named by its h2 heading, on a surfaced card by default', () => {
        render(
            <SettingsGroup title="Settings" className="mx-2">
                <p>row</p>
            </SettingsGroup>,
        );
        const group = screen.getByRole('group', { name: 'Settings' });
        expect(screen.getByRole('heading', { level: 2, name: 'Settings' })).toBeVisible();
        expect(group).toHaveClass('bg-surface-1', 'rounded-ui', 'mx-2');
        expect(group).toHaveTextContent('row');
    });

    it('drops the surface when flush, takes an h3 and can hide its title', () => {
        render(
            <SettingsGroup title="Graphics" variant="flush" headingLevel={3} hideTitle>
                <p>row</p>
            </SettingsGroup>,
        );
        const group = screen.getByRole('group', { name: 'Graphics' });
        expect(group).not.toHaveClass('bg-surface-1');
        expect(screen.getByRole('heading', { level: 3, name: 'Graphics' })).toHaveClass('sr-only');
    });

    it('renders a footer only when given one', () => {
        const { rerender } = render(
            <SettingsGroup title="Panel" footer={<button type="button">Reset all</button>}>
                <p>row</p>
            </SettingsGroup>,
        );
        expect(screen.getByRole('button', { name: 'Reset all' }).parentElement).toHaveClass('border-t');

        rerender(
            <SettingsGroup title="Panel">
                <p>row</p>
            </SettingsGroup>,
        );
        expect(screen.queryByRole('button', { name: 'Reset all' })).toBeNull();
    });
});
