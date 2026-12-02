// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Badge } from './Badge';
import { SettingsDisclosure } from './SettingsDisclosure';

function detailsOf(summaryText: string): HTMLDetailsElement {
    const details = screen.getByText(summaryText).closest('details');
    if (!details) {
        throw new Error(`no details around ${summaryText}`);
    }
    return details;
}

describe('SettingsDisclosure', () => {
    it('starts closed, marks its kind and opens on a click of the summary', async () => {
        const onToggle = vi.fn();
        render(
            <SettingsDisclosure kind="advanced" summary="Advanced" onToggle={onToggle}>
                <p>hidden tuning</p>
            </SettingsDisclosure>,
        );
        const details = detailsOf('Advanced');
        expect(details).toHaveAttribute('data-settings-disclosure', 'advanced');
        expect(details.open).toBe(false);

        await userEvent.click(screen.getByText('Advanced'));
        expect(details.open).toBe(true);
        expect(onToggle).toHaveBeenCalledWith(true);
    });

    it('honors defaultOpen and passes className to its outer box', () => {
        render(
            <SettingsDisclosure kind="section" summary="Look" defaultOpen className="mt-1">
                rows
            </SettingsDisclosure>,
        );
        const details = detailsOf('Look');
        expect(details.open).toBe(true);
        expect(details.parentElement).toHaveClass('mt-1');
        expect(details).toHaveAttribute('data-settings-disclosure', 'section');
    });

    it('puts the badge beside the title, the summary line under it and the header action outside the summary', async () => {
        const onReset = vi.fn();
        render(
            <SettingsDisclosure
                kind="advanced"
                summary="Advanced"
                summaryExtra="Volume tuning and sync timing"
                badge={<span>2 changed</span>}
                headerAction={
                    <button type="button" onClick={onReset}>
                        Reset to Defaults
                    </button>
                }
            >
                rows
            </SettingsDisclosure>,
        );
        const details = detailsOf('Advanced');
        const summary = details.querySelector('summary');
        expect(summary).toContainElement(screen.getByText('2 changed'));
        expect(summary).toContainElement(screen.getByText('Volume tuning and sync timing'));
        // A button inside a summary would also toggle the disclosure, so the action sits beside the details instead.
        const reset = screen.getByRole('button', { name: 'Reset to Defaults' });
        expect(details).not.toContainElement(reset);

        await userEvent.click(reset);
        expect(onReset).toHaveBeenCalledTimes(1);
        expect(details.open).toBe(false);
    });

    it('follows the open prop when controlled and reports each user toggle once', async () => {
        const onToggle = vi.fn();
        function Controlled() {
            const [open, setOpen] = useState(false);
            return (
                <SettingsDisclosure
                    kind="section"
                    summary="Colors"
                    summaryExtra={<Badge tone="warning">2 changed</Badge>}
                    open={open}
                    onToggle={(next) => {
                        onToggle(next);
                        setOpen(next);
                    }}
                >
                    <p>rows</p>
                </SettingsDisclosure>
            );
        }
        render(<Controlled />);
        const details = detailsOf('Colors');
        expect(screen.getByText('2 changed').closest('summary')).not.toBeNull();

        await userEvent.click(screen.getByText('Colors'));
        expect(details.open).toBe(true);
        await userEvent.click(screen.getByText('Colors'));
        expect(details.open).toBe(false);
        expect(onToggle.mock.calls).toEqual([[true], [false]]);
    });

    it('does not report a toggle event that matches the state it already has', () => {
        const onToggle = vi.fn();
        render(
            <SettingsDisclosure kind="section" summary="Shape" open onToggle={onToggle}>
                <p>rows</p>
            </SettingsDisclosure>,
        );
        detailsOf('Shape').dispatchEvent(new Event('toggle'));
        expect(onToggle).not.toHaveBeenCalled();
    });
});
