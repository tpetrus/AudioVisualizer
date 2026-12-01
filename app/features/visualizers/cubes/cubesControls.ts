import type { ControlDefinition, ControlValues } from '~/components/ControlPanel/controls';

// Focused is on by default: the grid follows the hub's musical layers (bassline, kick, snare, hats) instead of every
// partial of the spectrum. Off restores the full-spectrum grid.
export const CUBES_FOCUSED_DEFAULT = true;

export const cubesControls = [
    { section: 'Response', key: 'focused', label: 'Focused', type: 'checkbox', default: CUBES_FOCUSED_DEFAULT },
    {
        section: 'Response',
        key: 'sensitivity',
        label: 'Sensitivity',
        type: 'range',
        min: 0.1,
        max: 2,
        step: 0.05,
        default: 0.6,
    },
    {
        section: 'Response',
        key: 'threshold',
        label: 'Noise gate',
        type: 'range',
        min: 0,
        max: 0.7,
        step: 0.01,
        default: 0.3,
        // The gate works on the FFT bands, which the focused grid does not read.
        shownWhen: '!focused',
    },
    {
        section: 'Response',
        key: 'smoothing',
        label: 'Smoothing',
        type: 'range',
        min: 0,
        max: 0.95,
        step: 0.05,
        default: 0.85,
    },
    { section: 'Look', key: 'depth', label: 'Depth', type: 'range', min: 1, max: 12, step: 0.5, default: 1 },
    { section: 'Look', key: 'spin', label: 'Spin speed', type: 'range', min: 0, max: 0.1, step: 0.005, default: 0.05 },
    { section: 'Look', key: 'restingColor', label: 'Background cubes', type: 'color', default: '#cc0000' },
    { section: 'Look', key: 'raisedColor', label: 'Raised cubes', type: 'color', default: '#893001' },
    { section: 'Look', key: 'bassBump', label: 'Bass bump', type: 'checkbox', default: true },
    {
        section: 'Look',
        key: 'bgPulse',
        label: 'Bump intensity',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        default: 0.5,
        shownWhen: 'bassBump',
    },
] as const satisfies readonly ControlDefinition[];

export type CubesControlValues = ControlValues<typeof cubesControls>;

// The panel with the Enhanced section, shown only while enhanced graphics is on. The standard table above is left as it
// was, so the panel and its value type are unchanged with the flag off.
export const cubesEnhancedControls = [
    ...cubesControls,
    { section: 'Enhanced', key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.6 },
    {
        section: 'Enhanced',
        key: 'particles',
        label: 'Particles',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        default: 0.6,
    },
    {
        section: 'Enhanced',
        key: 'cameraMotion',
        label: 'Camera motion',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        default: 0.5,
    },
] as const satisfies readonly ControlDefinition[];

export type CubesEnhancedControlValues = ControlValues<typeof cubesEnhancedControls>;
