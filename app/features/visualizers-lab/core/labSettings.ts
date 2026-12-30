import type { CheckboxControl, RangeControl } from '~/components/ControlPanel/controls';
import type { LabSettings } from './labTypes';

// The settings the lab shows above every concept's own sliders, with bass ink's labels and defaults (a spec compares
// them). A concept's own control keys must differ from these.
export const LAB_SETTING_CONTROLS: readonly [CheckboxControl, RangeControl] = [
    {
        section: 'Response',
        key: 'focused',
        label: 'Focused',
        type: 'checkbox',
        default: true,
    },
    {
        section: 'Response',
        key: 'intensity',
        label: 'Flash intensity',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        default: 0.7,
    },
];

const [focusedControl, intensityControl] = LAB_SETTING_CONTROLS;

export const LAB_SETTING_DEFAULTS: LabSettings = {
    focused: focusedControl.default,
    intensity: intensityControl.default,
};
