import { useId } from 'react';
import { useAudio } from '../audioEngineContext';
import type { NormalizeSettings as NormalizeOptions } from '../types';
import { Button, Range, SettingRow, settingHintId } from '~/components/ui';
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

// Tuning for the automatic gain control, saved by the engine. It has no disclosure of its own: the Advanced section in
// the source dialog hides it, and a disclosure inside a disclosure is hard to use.
export function NormalizeSettings() {
    const engine = useAudio();
    const options = useNormalizeOptions();
    const idPrefix = useId();

    return (
        <div className="flex flex-col gap-3">
            <h3 className="text-xs font-medium text-text-muted">Volume tuning</h3>
            {SLIDERS.map((slider) => {
                const id = `${idPrefix}-${slider.key}`;
                return (
                    <SettingRow
                        key={slider.key}
                        label={slider.label}
                        controlId={id}
                        hint={slider.hint}
                        info={slider.info}
                        value={`${options[slider.key]}${slider.unit}`}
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
            <div>
                <Button variant="secondary" size="sm" onClick={() => engine.resetNormalizeOptions()}>
                    Reset to defaults
                </Button>
            </div>
        </div>
    );
}
