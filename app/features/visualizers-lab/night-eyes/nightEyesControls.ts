import type { RangeControl } from '~/components/ControlPanel/controls';
import { NIGHT_EYES_MAX_CATS } from './nightEyesBudget';

// The fewest cats: below this the quarter-closed limit on blinks cannot hold with the late cat.
export const NIGHT_EYES_MIN_CATS = 12;

export const nightEyesControls = [
    {
        type: 'range',
        key: 'cats',
        label: 'Cats',
        section: 'Night Eyes',
        min: NIGHT_EYES_MIN_CATS,
        max: NIGHT_EYES_MAX_CATS,
        step: 1,
        default: 28,
    },
    {
        type: 'range',
        key: 'reach',
        label: 'Pupil reach',
        section: 'Night Eyes',
        min: 0,
        max: 1.5,
        step: 0.05,
        default: 1,
    },
    {
        type: 'range',
        key: 'blink',
        label: 'Blink amount',
        section: 'Night Eyes',
        min: 0,
        max: 1.5,
        step: 0.05,
        default: 1,
    },
] as const satisfies readonly RangeControl[];
