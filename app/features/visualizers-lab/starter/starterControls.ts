import type { RangeControl } from '~/components/ControlPanel/controls';

// The concept's own sliders. Focused and Flash intensity come from the lab and must not be repeated here.
export const starterControls: readonly RangeControl[] = [
    { key: 'swell', label: 'Swell', section: 'Starter', type: 'range', min: 0, max: 2, step: 0.05, default: 1 },
];
