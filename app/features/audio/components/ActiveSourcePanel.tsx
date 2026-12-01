import { Button, SettingRow, SettingsDisclosure, Switch, settingHintId } from '~/components/ui';
import { useAudio } from '../audioEngineContext';
import { useAnalyser, useNormalize } from '../useAudioState';
import { METER_INTERVAL_MS, useLevelMeter } from '../useLevelMeter';
import { NormalizeSettings } from './NormalizeSettings';
import { SilenceWarning } from './SilenceWarning';
import { SyncOffsetSetting } from './SyncOffsetSetting';

interface ActiveSourcePanelProps {
    onChooseSource: () => void;
    onDone: () => void;
}

// The dialog shows one source panel at a time, so a fixed id is unique on the page.
const NORMALIZE_ID = 'normalize-volume';

// What's shown while a source is capturing: the live level, volume normalization and its settings.
export function ActiveSourcePanel({ onChooseSource, onDone }: ActiveSourcePanelProps) {
    const engine = useAudio();
    const analyser = useAnalyser();
    const normalize = useNormalize();
    const { level, silent, trackInfo } = useLevelMeter(analyser);
    const clampedLevel = Math.min(Math.max(level, 0), 1);

    return (
        <>
            <div className="mb-2 text-sm">
                <span className="text-text-muted">Using:</span> {trackInfo || 'active source'}
            </div>

            <div
                role="meter"
                aria-label="Output level"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(clampedLevel * 100)}
                className="mb-2 h-2 overflow-hidden rounded-ui bg-surface-2"
            >
                {/* A linear transition as long as the poll interval turns the 10 Hz steps into continuous motion
                    without a render per frame. The property and easing stay in classes so motion-reduce can switch
                    the transition off; an inline transition-property would beat it. */}
                <div
                    className={`h-full w-full origin-left transition-transform ease-linear motion-reduce:transition-none ${
                        silent ? 'bg-warning' : 'bg-success'
                    }`}
                    style={{
                        transform: `scaleX(${clampedLevel})`,
                        transitionDuration: `${METER_INTERVAL_MS}ms`,
                    }}
                />
            </div>

            {/* The row's label is the switch's accessible name; the switch's own text is hidden so it is not shown
                twice. */}
            <SettingRow
                className="mb-3"
                label="Normalize volume"
                controlId={NORMALIZE_ID}
                hint="Evens out quiet and loud audio."
            >
                <Switch
                    id={NORMALIZE_ID}
                    checked={normalize}
                    onCheckedChange={(checked) => engine.setNormalize(checked)}
                    label={<span className="sr-only">Normalize volume</span>}
                    aria-describedby={settingHintId(NORMALIZE_ID)}
                />
            </SettingRow>

            {/* The summary hint names timing, because the sync offset is only found by opening this section. */}
            <SettingsDisclosure
                kind="advanced"
                className="mb-3"
                summary="Advanced"
                summaryExtra="Volume tuning and sync timing"
            >
                <NormalizeSettings />
                <SyncOffsetSetting />
            </SettingsDisclosure>

            {silent && <SilenceWarning />}

            <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={onChooseSource}>
                    Choose a different source
                </Button>
                <Button variant="primary" onClick={onDone}>
                    Done
                </Button>
            </div>
        </>
    );
}
