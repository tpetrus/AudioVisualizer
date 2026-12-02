import { useId } from 'react';
import { useAudio } from '../audioEngineContext';
import { DEFAULT_NORMALIZE_SETTINGS, type NormalizeSettings as NormalizeOptions } from '../types';
import { Badge, IconButton, Range, SettingRow, settingHintId } from '~/components/ui';
import { useNormalizeOptions } from '../useAudioState';

interface NormalizeSlider {
    key: keyof NormalizeOptions;
    label: string;
    hint: string;
    info: string;
    min: number;
    max: number;
    step: number;
    unit: string;
}

const SLIDERS: readonly NormalizeSlider[] = [
    {
        key: 'targetPeak',
        label: 'Target level',
        min: 0.2,
        max: 1,
        step: 0.05,
        unit: '',
        hint: 'How loud the audio is scaled to.',
        info: 'Higher makes the visualization bigger overall.',
    },
    {
        key: 'maxGain',
        label: 'Maximum boost',
        min: 1,
        max: 32,
        step: 1,
        unit: 'x',
        hint: 'Upper limit on amplification.',
        info: 'Lower it if quiet sources get too noisy.',
    },
    {
        key: 'peakHold',
        label: 'Peak memory',
        min: 0.5,
        max: 10,
        step: 0.5,
        unit: ' s',
        hint: 'How long a loud moment holds the volume down.',
        info: 'Longer is steadier; shorter reacts faster.',
    },
    {
        key: 'releaseTime',
        label: 'Recovery time',
        min: 0.05,
        max: 2,
        step: 0.05,
        unit: ' s',
        hint: 'How quickly the volume comes back up.',
        info: 'Applies after quiet passages. Shorter can sound pumpy.',
    },
    {
        key: 'noiseFloor',
        label: 'Noise floor',
        min: 0,
        max: 0.05,
        step: 0.001,
        unit: '',
        hint: 'Quieter input counts as silence.',
        info: 'Input quieter than this counts as silence and is not boosted.',
    },
];

// Slider steps are decimal fractions, so a value that reads the same as its default can differ in the last bits.
function isChanged(options: NormalizeOptions, key: keyof NormalizeOptions): boolean {
    return Math.abs(options[key] - DEFAULT_NORMALIZE_SETTINGS[key]) > 1e-9;
}

// How many tuning values differ from their defaults, for the Advanced header's count.
export function countChangedNormalizeOptions(options: NormalizeOptions): number {
    return SLIDERS.filter((slider) => isChanged(options, slider.key)).length;
}

// Tuning for the automatic gain control, saved by the engine. It has no disclosure of its own: the Advanced section in
// the source dialog hides it, and a disclosure inside a disclosure is hard to use. Like a visualizer's control panel,
// a changed value shows a count by the heading, its value in the accent color and a reset of its own; the
// "Reset to Defaults" in the Advanced header resets them all.
export function NormalizeSettings() {
    const engine = useAudio();
    const options = useNormalizeOptions();
    const idPrefix = useId();
    const changed = countChangedNormalizeOptions(options);

    return (
        <section>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-text">
                Volume tuning
                {changed > 0 && <Badge tone="warning">{changed} changed</Badge>}
            </h3>
            {/* A rule between settings, so each slider, its value and its hint read as one unit. */}
            <div className="divide-y divide-border/40">
                {SLIDERS.map((slider) => {
                    const id = `${idPrefix}-${slider.key}`;
                    const sliderChanged = isChanged(options, slider.key);
                    return (
                        <SettingRow
                            key={slider.key}
                            className="py-3"
                            label={slider.label}
                            controlId={id}
                            hint={slider.hint}
                            info={slider.info}
                            value={
                                <span className={sliderChanged ? 'text-accent-text' : undefined}>
                                    {`${options[slider.key]}${slider.unit}`}
                                </span>
                            }
                            action={
                                // Hidden rather than removed, so the row keeps its width when the reset appears.
                                <IconButton
                                    size="sm"
                                    title="Reset to default"
                                    aria-label={`Reset ${slider.label} to default`}
                                    style={{ visibility: sliderChanged ? 'visible' : 'hidden' }}
                                    onClick={() =>
                                        engine.updateNormalizeOptions({
                                            [slider.key]: DEFAULT_NORMALIZE_SETTINGS[slider.key],
                                        })
                                    }
                                >
                                    ↺
                                </IconButton>
                            }
                            stacked
                        >
                            <Range
                                id={id}
                                className="w-full"
                                aria-describedby={settingHintId(id)}
                                min={slider.min}
                                max={slider.max}
                                step={slider.step}
                                value={options[slider.key]}
                                onChange={(event) =>
                                    engine.updateNormalizeOptions({ [slider.key]: Number(event.currentTarget.value) })
                                }
                            />
                        </SettingRow>
                    );
                })}
            </div>
        </section>
    );
}
