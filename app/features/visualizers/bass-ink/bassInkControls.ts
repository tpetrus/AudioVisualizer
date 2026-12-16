import type { ControlDefinition, ControlValues } from '~/components/ControlPanel/controls';
import type { AuroraStyle } from './aurora/auroraTypes';

// Focused: the cloud reacts to the hub's salience-gated layers instead of every partial of the spectrum. On by default;
// off runs the full-spectrum look.
export const BASS_INK_FOCUSED_DEFAULT = true;

// Aurora: a dim northern-lights curtain behind the ink, shaped by the mids and highs. On by default; off returns to the
// plain black sky.
export const BASS_INK_AURORA_DEFAULT = true;

// The aurora's shape: the hyperspeed tunnel (value 'conical', a cone of light streaks the camera flies through toward the
// ink) is the default for new and existing users (plan D7). Horizontal keeps the old curtain.
export const BASS_INK_AURORA_STYLE_DEFAULT: AuroraStyle = 'conical';

// Control values are plain strings; anything that is not exactly 'horizontal' reads as the default, so a stale or
// unknown value never breaks the scene.
export function parseAuroraStyle(value: unknown): AuroraStyle {
    return value === 'horizontal' ? 'horizontal' : 'conical';
}

export const bassInkControls = [
    {
        section: 'Response',
        key: 'focused',
        label: 'Focused',
        type: 'checkbox',
        default: BASS_INK_FOCUSED_DEFAULT,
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
    {
        section: 'Response',
        key: 'turbulence',
        label: 'Turbulence',
        type: 'range',
        min: 0,
        max: 2,
        step: 0.05,
        default: 1,
    },
    { section: 'Look', key: 'density', label: 'Density', type: 'range', min: 0.25, max: 1.5, step: 0.05, default: 0.8 },
    {
        section: 'Look',
        key: 'cameraDrift',
        label: 'Camera drift',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        default: 0.3,
    },
    { section: 'Look', key: 'trails', label: 'Trails', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4 },
    { section: 'Look', key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4 },
    // A dim curtain of light behind the cloud that the mids and highs shape, so the bass stays the ink's alone. Unchecked
    // it is gone and the sky is plain black again.
    { section: 'Look', key: 'aurora', label: 'Aurora', type: 'checkbox', default: BASS_INK_AURORA_DEFAULT },
    // Which shape the aurora takes; shown only while the aurora is on.
    {
        section: 'Look',
        key: 'auroraStyle',
        label: 'Aurora style',
        type: 'select',
        options: [
            { value: 'horizontal', label: 'Horizontal' },
            { value: 'conical', label: 'Hyperspeed' },
        ],
        default: 'conical',
        shownWhen: 'aurora',
    },
    // Three clearly different, vivid hues that read well blended additively on black: hot pink (the core at rest), amber
    // and sky blue (the edge at rest). A unit test checks that they stay far apart in hue. The brightness of a picked
    // color is the user's choice: the picker replaces the pitch-driven palette, so a very dark color makes a dark cloud.
    { section: 'Colors', key: 'colorA', label: 'Color A', type: 'color', default: '#ff4fa3' },
    { section: 'Colors', key: 'colorB', label: 'Color B', type: 'color', default: '#ffb21e' },
    { section: 'Colors', key: 'colorC', label: 'Color C', type: 'color', default: '#3fc8ff' },
    {
        section: 'Colors',
        key: 'colorSpeed',
        label: 'Color speed (0 = static)',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        default: 0.2,
    },
] as const satisfies readonly ControlDefinition[];

export type BassInkControlValues = ControlValues<typeof bassInkControls>;
