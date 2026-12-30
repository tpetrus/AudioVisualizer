import type { RangeControl } from '~/components/ControlPanel/controls';

// The lab's sliders for the choir: how wide the mouths open, how far the chests swell and how far the tails swing.
export const alleyChoirControls = [
    { type: 'range', section: 'Choir', key: 'mouth', label: 'Mouth', min: 0, max: 2, step: 0.05, default: 1 },
    { type: 'range', section: 'Choir', key: 'chest', label: 'Chest', min: 0, max: 2, step: 0.05, default: 1 },
    { type: 'range', section: 'Choir', key: 'sway', label: 'Sway', min: 0, max: 2, step: 0.05, default: 1 },
] as const satisfies readonly RangeControl[];
