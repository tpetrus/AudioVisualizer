import { useId } from 'react';
import { useAudio } from '../audioEngineContext';
import { DEFAULT_SYNC_OFFSET_MS, SYNC_OFFSET_MAX_MS, SYNC_OFFSET_MIN_MS, SYNC_OFFSET_STEP_MS } from '../timingModel';
import { Button, Range, SettingRow, settingHintId } from '~/components/ui';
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
// the Advanced section in the source dialog hides it.
export function SyncOffsetSetting() {
    const engine = useAudio();
    const offsetMs = useSyncOffset();
    const id = useId();

    return (
        <div className="flex flex-col gap-3">
            <h3 className="text-xs font-medium text-text-muted">Sync timing</h3>
            <SettingRow
                label="Visual timing"
                controlId={id}
                hint="Raise it if the visuals feel ahead of the sound; lower it if they feel behind."
                info="Moves beat-driven visuals earlier or later to match what you hear."
                value={describeOffset(offsetMs)}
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
            <div>
                <Button variant="secondary" size="sm" onClick={() => engine.setSyncOffsetMs(DEFAULT_SYNC_OFFSET_MS)}>
                    Reset
                </Button>
            </div>
        </div>
    );
}
