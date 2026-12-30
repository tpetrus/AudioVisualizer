import type { ControlDefinition, ControlValues } from '~/components/ControlPanel/controls';
import type { PinWallSceneValues } from './usePinWallScene';
import { DEPTH_DEFAULT, DEPTH_MAX, DEPTH_MIN, STIFFNESS_DEFAULT, STIFFNESS_MAX, STIFFNESS_MIN } from './pinWallConfig';

export const pinWallControls = [
    {
        section: 'Response',
        key: 'intensity',
        label: 'Intensity',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        default: 1,
    },
    {
        section: 'Response',
        key: 'stiffness',
        label: 'Stiffness',
        type: 'range',
        min: STIFFNESS_MIN,
        max: STIFFNESS_MAX,
        step: 10,
        default: STIFFNESS_DEFAULT,
    },
    {
        section: 'Look',
        key: 'depth',
        label: 'Depth',
        type: 'range',
        min: DEPTH_MIN,
        max: DEPTH_MAX,
        step: 0.5,
        default: DEPTH_DEFAULT,
    },
    { section: 'Look', key: 'relief', label: 'Relief', type: 'range', min: 0.2, max: 1, step: 0.05, default: 1 },
    {
        section: 'Look',
        key: 'cameraMotion',
        label: 'Camera motion',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        default: 1,
    },
    {
        section: 'Look',
        key: 'quality',
        label: 'Quality',
        type: 'select',
        options: [
            { value: 'auto', label: 'Auto' },
            { value: 'low', label: 'Low' },
            { value: 'high', label: 'High' },
        ],
        default: 'auto',
    },
] as const satisfies readonly ControlDefinition[];

export type PinWallControlValues = ControlValues<typeof pinWallControls>;

// The panel with the Enhanced section, shown only while enhanced graphics is on. The standard table above is left as it
// was, so the panel and its value type are unchanged with the flag off. Every slider defaults to its maximum (the owner's
// choice), as Stiffness, Depth and Relief do above.
export const pinWallEnhancedControls = [
    ...pinWallControls,
    { section: 'Enhanced', key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 1 },
    { section: 'Enhanced', key: 'ripples', label: 'Ripples', type: 'range', min: 0, max: 1, step: 0.05, default: 1 },
] as const satisfies readonly ControlDefinition[];

export type PinWallEnhancedControlValues = ControlValues<typeof pinWallEnhancedControls>;

// The scene reads the page's values through a ref; this fails to compile if the control table stops satisfying it.
export const PIN_WALL_VALUES_CHECK: (values: PinWallEnhancedControlValues) => PinWallSceneValues = (values) => values;
