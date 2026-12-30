import { useState } from 'react';
import { ControlInput } from '~/components/ControlPanel/ControlInput';
import type { RangeControl } from '~/components/ControlPanel/controls';
import { Button, SettingRow } from '~/components/ui';

export interface LabControlsProps {
    // Undefined or empty for a prototype without sliders, which shows no panel.
    controls: readonly RangeControl[] | undefined;
    values: Readonly<Record<string, number>>;
    onChange: (key: string, value: number) => void;
    onReset: () => void;
}

// The selected prototype's sliders, top right and clear of the switcher (bottom right on a narrow window, where the
// switcher needs the full width). Hiding them stays in force across a switch, so the concepts can be compared clean.
export function LabControls({ controls, values, onChange, onReset }: LabControlsProps) {
    const [hidden, setHidden] = useState(false);
    if (!controls || controls.length === 0) return null;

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
                    {controls.map((control) => (
                        <SettingRow
                            key={control.key}
                            controlId={control.key}
                            label={control.label}
                            value={values[control.key]}
                        >
                            <ControlInput
                                definition={control}
                                value={values[control.key]}
                                onChange={(value) => onChange(control.key, Number(value))}
                            />
                        </SettingRow>
                    ))}
                </div>
            )}
        </section>
    );
}
