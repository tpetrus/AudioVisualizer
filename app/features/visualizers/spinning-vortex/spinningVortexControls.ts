import type { ControlDefinition, ControlValues } from '~/components/ControlPanel/controls';

// Brightness and Glow top out at the values the vortex was tuned at (their defaults), so neither can push the picture
// past the flash cap or the kick-glow limit: they only turn it down.
export const spinningVortexControls = [
    { section: 'Motion', key: 'speed', label: 'Speed', type: 'range', min: 0.25, max: 2, step: 0.25, default: 1 },
    {
        section: 'Look',
        key: 'brightness',
        label: 'Brightness',
        type: 'range',
        min: 0.2,
        max: 1,
        step: 0.05,
        default: 1,
    },
    { section: 'Look', key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 1 },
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

export type SpinningVortexControlValues = ControlValues<typeof spinningVortexControls>;

// The panel with the Enhanced section, shown only while enhanced graphics is on. The standard table above is left as it
// was, so the panel and its value type are unchanged with the flag off.
export const spinningVortexEnhancedControls = [
    ...spinningVortexControls,
    { section: 'Enhanced', key: 'bloom', label: 'Bloom', type: 'range', min: 0, max: 1, step: 0.05, default: 0.6 },
] as const satisfies readonly ControlDefinition[];

export type SpinningVortexEnhancedControlValues = ControlValues<typeof spinningVortexEnhancedControls>;
