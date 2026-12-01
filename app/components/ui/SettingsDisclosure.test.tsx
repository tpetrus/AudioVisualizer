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

    it('honors defaultOpen and passes className to the details', () => {
        render(
            <SettingsDisclosure kind="info" summary="More" defaultOpen className="mt-1">
                long text
            </SettingsDisclosure>,
        );
        const details = detailsOf('More');
        expect(details.open).toBe(true);
        expect(details).toHaveClass('mt-1');
        expect(details).toHaveAttribute('data-settings-disclosure', 'info');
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
