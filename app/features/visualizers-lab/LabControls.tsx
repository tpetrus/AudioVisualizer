import { useState } from 'react';
import { ControlInput } from '~/components/ControlPanel/ControlInput';
import type { ControlDefinition, ControlValue, RangeControl } from '~/components/ControlPanel/controls';
import { Button, SettingRow } from '~/components/ui';
import { LAB_SETTING_CONTROLS } from './core/labSettings';
import type { LabSettings } from './core/labTypes';

export interface LabControlsProps {
    // The settings every prototype shares.
    settings: LabSettings;
    onSettingChange: (key: string, value: ControlValue) => void;
    // The selected prototype's own sliders; undefined or empty for one without any.
    controls: readonly RangeControl[] | undefined;
    values: Readonly<Record<string, number>>;
    onChange: (key: string, value: number) => void;
    // Puts both groups back at their defaults.
    onReset: () => void;
}

// The shared settings and below them the selected prototype's sliders, top right and clear of the switcher (bottom right
// on a narrow window, where the switcher needs the full width). Hiding them stays in force across a switch, so the
// concepts can be compared clean.
export function LabControls({ settings, onSettingChange, controls, values, onChange, onReset }: LabControlsProps) {
    const [hidden, setHidden] = useState(false);
    const row = (control: ControlDefinition, value: ControlValue, change: (value: ControlValue) => void) => (
        <SettingRow
            key={control.key}
            controlId={control.key}
            label={control.label}
            value={typeof value === 'number' ? value : undefined}
        >
            <ControlInput definition={control} value={value} onChange={change} />
        </SettingRow>
    );

    return (
        <section
            aria-label="Prototype settings"
            className="absolute bottom-14 right-3 flex flex-col gap-2 rounded-ui bg-surface-1/80 p-2 text-text scheme-dark sm:bottom-auto sm:top-3"
        >
            <div className="flex justify-end gap-2">
                {!hidden && (
                    <Button size="sm" onClick={onReset}>
                        Reset
                    </Button>
                )}
                <Button size="sm" aria-expanded={!hidden} onClick={() => setHidden(!hidden)}>
                    {hidden ? 'Show sliders' : 'Hide sliders'}
                </Button>
            </div>
            {!hidden && (
                <div className="flex w-72 flex-col gap-2">
                    {LAB_SETTING_CONTROLS.map((control) =>
                        row(control, settings[control.key as keyof LabSettings], (value) =>
                            onSettingChange(control.key, value),
                        ),
                    )}
                    {controls?.map((control) =>
                        row(control, values[control.key], (value) => onChange(control.key, Number(value))),
                    )}
                </div>
            )}
        </section>
    );
}
