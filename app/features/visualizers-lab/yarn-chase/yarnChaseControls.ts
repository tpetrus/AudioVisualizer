import type { RangeControl } from '~/components/ControlPanel/controls';

// The sliders of the Yarn Chase concept: how far bass throws the thread, how much hats shake it and how knotted a build
// makes it.
export const YARN_CHASE_CONTROLS = [
    { key: 'wave', label: 'Wave', section: 'Yarn', type: 'range', min: 0, max: 2, step: 0.05, default: 1 },
    { key: 'jitter', label: 'Jitter', section: 'Yarn', type: 'range', min: 0, max: 2, step: 0.05, default: 1 },
    { key: 'tangle', label: 'Tangle', section: 'Yarn', type: 'range', min: 0, max: 2, step: 0.05, default: 1 },
] as const satisfies readonly RangeControl[];
