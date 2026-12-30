import type { RangeControl } from '~/components/ControlPanel/controls';

export const liquidCatControls = [
    { type: 'range', key: 'sag', label: 'Sag', section: 'Liquid Cat', min: 0, max: 2, step: 0.05, default: 1 },
    { type: 'range', key: 'ripple', label: 'Ripple', section: 'Liquid Cat', min: 0, max: 2, step: 0.05, default: 1 },
    { type: 'range', key: 'gloss', label: 'Gloss', section: 'Liquid Cat', min: 0, max: 2, step: 0.05, default: 1 },
] as const satisfies readonly RangeControl[];
