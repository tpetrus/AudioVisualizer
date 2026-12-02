import { useId } from 'react';
import { useAudio } from '../audioEngineContext';
import { DEFAULT_SYNC_OFFSET_MS, SYNC_OFFSET_MAX_MS, SYNC_OFFSET_MIN_MS, SYNC_OFFSET_STEP_MS } from '../timingModel';
import { Badge, IconButton, Range, SettingRow, settingHintId } from '~/components/ui';
import { useSyncOffset } from '../useAudioState';

// The words next to the slider spell the direction out, because a bare signed number does not say which way it moves.
function describeOffset(valueMs: number): string {
    if (valueMs > 0) {
        return `${valueMs} ms later`;
    }
    if (valueMs < 0) {
        return `${-valueMs} ms earlier`;
    }
    return '0 ms';
}

// Lets the user line beat-driven visuals up with what they hear, saved by the engine. It has no disclosure of its own:
// the Advanced section in the source dialog hides it, and the "Reset to Defaults" in that section's header resets it
// with the volume tuning.
export function SyncOffsetSetting() {
    const engine = useAudio();
    const offsetMs = useSyncOffset();
    const id = useId();

    const changed = offsetMs !== DEFAULT_SYNC_OFFSET_MS;

    return (
        <section>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-text">
                Sync timing
                {changed && <Badge tone="warning">1 changed</Badge>}
            </h3>
            <SettingRow
                className="py-3"
                label="Visual timing"
                controlId={id}
                hint="Raise it if the visuals feel ahead of the sound; lower it if they feel behind."
                info="Moves beat-driven visuals earlier or later to match what you hear."
                value={<span className={changed ? 'text-accent-text' : undefined}>{describeOffset(offsetMs)}</span>}
                action={
                    // Hidden rather than removed, so the row keeps its width when the reset appears.
                    <IconButton
                        size="sm"
                        title="Reset to default"
                        aria-label="Reset Visual timing to default"
                        style={{ visibility: changed ? 'visible' : 'hidden' }}
                        onClick={() => engine.setSyncOffsetMs(DEFAULT_SYNC_OFFSET_MS)}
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
                    min={SYNC_OFFSET_MIN_MS}
                    max={SYNC_OFFSET_MAX_MS}
                    step={SYNC_OFFSET_STEP_MS}
                    value={offsetMs}
                    aria-valuetext={describeOffset(offsetMs)}
                    onChange={(event) => engine.setSyncOffsetMs(Number(event.currentTarget.value))}
                />
            </SettingRow>
        </section>
    );
}
