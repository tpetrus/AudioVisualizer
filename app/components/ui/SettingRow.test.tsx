// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { IconButton } from './IconButton';
import { Range } from './Range';
import { Select } from './Select';
import { SettingRow, settingHintId } from './SettingRow';
import { SettingsGroup } from './SettingsGroup';
import { Switch } from './Switch';

describe('SettingRow', () => {
    it('labels the control and describes it with the hint at settingHintId', () => {
        render(
            <SettingRow label="Normalize" controlId="normalize" hint="Evens out loudness.">
                <Switch
                    id="normalize"
                    checked={false}
                    onCheckedChange={() => {}}
                    label="Normalize volume"
                    aria-describedby={settingHintId('normalize')}
                />
            </SettingRow>,
        );
        const hint = screen.getByText('Evens out loudness.');
        expect(hint).toHaveAttribute('id', 'normalize-hint');
        expect(screen.getByRole('switch')).toHaveAccessibleDescription('Evens out loudness.');
        expect(screen.getByText('Normalize').tagName).toBe('LABEL');
    });

    it('renders the label as plain text without a controlId, and no hint or info when none is given', () => {
        render(
            <SettingRow label="Audio">
                <button type="button">Connect audio</button>
            </SettingRow>,
        );
        expect(screen.getByText('Audio').tagName).toBe('SPAN');
        expect(screen.queryByRole('paragraph')).toBeNull();
        expect(document.querySelector('details')).toBeNull();
    });

    it('keeps long text in an info icon beside the label, named after it', async () => {
        render(
            <SettingRow label="Enhanced graphics" info="Richer lighting, glow and depth.">
                <button type="button">toggle</button>
            </SettingRow>,
        );
        const info = screen.getByRole('button', { name: 'About Enhanced graphics' });
        const tip = screen.getByRole('tooltip', { hidden: true });
        expect(tip).not.toBeVisible();
        expect(info).toHaveAccessibleDescription('Richer lighting, glow and depth.');

        await userEvent.hover(info);
        expect(tip).toBeVisible();
    });

    it('names the info icon generically when the label is not plain text', () => {
        render(
            <SettingRow label={<em>Glow</em>} info="Bloom around bright parts.">
                <button type="button">toggle</button>
            </SettingRow>,
        );
        expect(screen.getByRole('button', { name: 'More information' })).toBeInTheDocument();
    });

    it('puts a side-by-side hint and a badge under the label, and can style the label as a title', () => {
        render(
            <SettingRow
                label="Normalize volume"
                controlId="normalize"
                hint="Evens out loudness."
                labelExtra={<span>Recommended</span>}
                plainLabel
                prominent
            >
                <button type="button">switch</button>
            </SettingRow>,
        );
        const label = screen.getByText('Normalize volume');
        expect(label.tagName).toBe('SPAN');
        expect(label).toHaveClass('font-semibold', 'text-text');
        const column = label.parentElement?.parentElement;
        expect(column).toContainElement(screen.getByText('Recommended'));
        expect(column).toContainElement(screen.getByText('Evens out loudness.'));
        expect(screen.getByText('Evens out loudness.')).toHaveAttribute('id', 'normalize-hint');
    });

    it('stacks the control under the label when asked', () => {
        render(
            <SettingRow label="Palette" stacked>
                <span>wide control</span>
            </SettingRow>,
        );
        expect(screen.getByText('Palette').closest('[data-setting-row]')?.firstElementChild).toHaveClass('flex-col');
    });

    // The control panel's rows, built from the same pieces it will use: the range shows its value and a reset whose
    // visibility toggles, and select, color and checkbox controls fit the control slot unchanged.
    it('holds every control panel row type with value and reset slots', async () => {
        render(
            <SettingsGroup title="Controls" variant="flush" hideTitle>
                <SettingRow
                    label="Speed"
                    controlId="speed"
                    value={3}
                    action={
                        <IconButton size="sm" aria-label="Reset Speed to default" style={{ visibility: 'visible' }}>
                            ↺
                        </IconButton>
                    }
                >
                    <Range id="speed" min={0} max={10} value={3} onChange={() => {}} className="min-w-0 flex-1" />
                </SettingRow>
                <SettingRow
                    label="Shape"
                    controlId="shape"
                    action={
                        <IconButton size="sm" aria-label="Reset Shape to default" style={{ visibility: 'hidden' }}>
                            ↺
                        </IconButton>
                    }
                >
                    <Select id="shape" value="cube" onChange={() => {}}>
                        <option value="cube">Cube</option>
                        <option value="ball">Ball</option>
                    </Select>
                </SettingRow>
                <SettingRow label="Tint" controlId="tint">
                    <input type="color" id="tint" value="#ff0000" onChange={() => {}} />
                </SettingRow>
                <SettingRow label="Spin" controlId="spin">
                    <input type="checkbox" id="spin" checked={false} onChange={() => {}} />
                </SettingRow>
            </SettingsGroup>,
        );
        expect(screen.getByRole('slider', { name: 'Speed' })).toBeInTheDocument();
        expect(screen.getByText('3')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Reset Speed to default' })).toBeVisible();
        expect(screen.getByRole('combobox', { name: 'Shape' })).toBeInTheDocument();
        expect(screen.getByLabelText('Tint')).toHaveAttribute('type', 'color');
        expect(screen.getByRole('checkbox', { name: 'Spin' })).toBeInTheDocument();

        // The hidden reset still takes its space, so the row does not shift when it appears.
        const hiddenReset = screen.getByLabelText('Reset Shape to default');
        expect(hiddenReset).toHaveStyle({ visibility: 'hidden' });
        expect(hiddenReset).toBeInTheDocument();

        await userEvent.click(screen.getByText('Spin'));
        expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Spin' }));
    });
});
