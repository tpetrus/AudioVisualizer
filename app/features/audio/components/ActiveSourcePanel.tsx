import { Badge, Button, SettingRow, SettingsDisclosure, Switch, settingHintId, useDialogClose } from '~/components/ui';
import { useAudio } from '../audioEngineContext';
import { DEFAULT_SYNC_OFFSET_MS } from '../timingModel';
import { useAnalyser, useNormalize, useNormalizeOptions, useSyncOffset } from '../useAudioState';
import { METER_INTERVAL_MS, useLevelMeter } from '../useLevelMeter';
import { countChangedNormalizeOptions, NormalizeSettings } from './NormalizeSettings';
import { SilenceWarning } from './SilenceWarning';
import { SyncOffsetSetting } from './SyncOffsetSetting';

interface ActiveSourcePanelProps {
    onChooseSource: () => void;
    onDone: () => void;
}

// The dialog shows one source panel at a time, so a fixed id is unique on the page.
const NORMALIZE_ID = 'normalize-volume';

// One look for the settings blocks (normalize, Advanced), so each reads as its own section under the source.
const SECTION = 'rounded-ui bg-surface-2/40 p-3';

// What's shown while a source is capturing: the live level, volume normalization and its settings.
export function ActiveSourcePanel({ onChooseSource, onDone }: ActiveSourcePanelProps) {
    const engine = useAudio();
    const analyser = useAnalyser();
    const normalize = useNormalize();
    const { level, silent, trackInfo } = useLevelMeter(analyser);
    const clampedLevel = Math.min(Math.max(level, 0), 1);
    // Done closes the dialog with its leaving animation.
    const done = useDialogClose(onDone);
    const changedCount =
        countChangedNormalizeOptions(useNormalizeOptions()) + (useSyncOffset() !== DEFAULT_SYNC_OFFSET_MS ? 1 : 0);

    // Everything inside Advanced goes back to its default: the volume tuning and the sync timing.
    const resetAdvanced = () => {
        engine.resetNormalizeOptions();
        engine.setSyncOffsetMs(DEFAULT_SYNC_OFFSET_MS);
    };

    return (
        <div className="flex flex-col gap-3">
            {/* The source leads the dialog: no box around it, its name large and bold, a taller live meter, and the
                way to change it right beside it, so it is the first thing read. The settings below sit in boxes. */}
            <section aria-label="Source" className="pb-1">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-xs font-medium tracking-wide text-text-muted uppercase">Using</p>
                        {/* A slowly pulsing dot before the name says audio is arriving (green) or not (yellow, the same
                            yellow as the No signal tag beside the name). The dot is decoration: the tag and the meter
                            carry the state for screen readers. */}
                        <div className="flex flex-wrap items-center gap-2 text-lg font-semibold break-words text-text">
                            <span
                                aria-hidden="true"
                                className={`size-2.5 shrink-0 animate-pulse rounded-full motion-reduce:animate-none ${
                                    silent ? 'bg-warning' : 'bg-success'
                                }`}
                            />
                            {trackInfo || 'active source'}
                            {silent && <SilenceWarning />}
                        </div>
                    </div>
                    <Button variant="secondary" size="lg" onClick={onChooseSource}>
                        Choose a different source
                    </Button>
                </div>

                <div
                    role="meter"
                    aria-label="Output level"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(clampedLevel * 100)}
                    className="h-3 overflow-hidden rounded-ui bg-surface-2"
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
            </section>

            {/* The row's text is plain, so only the switch reacts to hover and clicks; the switch carries the same name,
                hidden, for screen readers. */}
            <SettingRow
                className={SECTION}
                label="Normalize volume"
                controlId={NORMALIZE_ID}
                plainLabel
                prominent
                hint="Evens out quiet and loud audio."
            >
                <Switch
                    id={NORMALIZE_ID}
                    checked={normalize}
                    onCheckedChange={(checked) => engine.setNormalize(checked)}
                    label="Normalize volume"
                    hideLabel
                    aria-describedby={settingHintId(NORMALIZE_ID)}
                />
            </SettingRow>

            {/* The summary hint names timing, because the sync offset is only found by opening this section. */}
            <SettingsDisclosure
                kind="advanced"
                summary="Advanced"
                summaryExtra="Volume tuning and sync timing"
                badge={changedCount > 0 && <Badge tone="warning">{changedCount} changed</Badge>}
                headerAction={
                    <Button variant="secondary" disabled={changedCount === 0} onClick={resetAdvanced}>
                        Reset to Defaults
                    </Button>
                }
            >
                {/* A rule and space between the two categories, so tuning and timing read as separate groups. */}
                <div className="flex flex-col gap-3 divide-y divide-border pt-2 [&>*+*]:pt-3">
                    <NormalizeSettings />
                    <SyncOffsetSetting />
                </div>
            </SettingsDisclosure>

            <div className="flex justify-end">
                <Button variant="primary" size="lg" onClick={done}>
                    Done
                </Button>
            </div>
        </div>
    );
}
