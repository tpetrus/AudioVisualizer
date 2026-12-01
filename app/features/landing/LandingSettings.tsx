import { useState } from 'react';
import { EnhancedGraphicsRow } from '~/components/EnhancedGraphicsToggle/EnhancedGraphicsToggle';
import { Button, SettingRow, SettingsGroup } from '~/components/ui';
import { AudioSourceDialog } from '../audio/components/AudioSourceDialog';
import { useCapturing } from '../audio/useAudioState';

// Same size in both states, so the row never changes height or width when a remembered source resumes on mount.
const AUDIO_BUTTON = 'min-h-11 min-w-36';

export interface LandingSettingsProps {
    // Lets the page keep other dialogs from opening over this one.
    onDialogOpenChange?: (open: boolean) => void;
}

// The landing page's one settings card: where the audio comes from and the graphics look.
export function LandingSettings({ onDialogOpenChange }: LandingSettingsProps) {
    const capturing = useCapturing();
    const [dialogOpen, setDialogOpen] = useState(false);

    const setOpen = (open: boolean) => {
        setDialogOpen(open);
        onDialogOpenChange?.(open);
    };

    return (
        <div className="px-2 pb-2">
            {dialogOpen && <AudioSourceDialog dismissible onClose={() => setOpen(false)} />}
            <SettingsGroup title="Settings">
                <SettingRow label="Audio" className="min-h-11">
                    <span className="flex shrink-0 items-center gap-2 text-sm whitespace-nowrap text-text">
                        {/* The word beside it carries the state; the dot is decoration. */}
                        <span
                            aria-hidden="true"
                            className={`size-2 rounded-full ${capturing ? 'bg-success' : 'border border-text-muted'}`}
                        />
                        {capturing ? 'Audio on' : 'No audio'}
                    </span>
                    <Button
                        variant={capturing ? 'secondary' : 'primary'}
                        className={AUDIO_BUTTON}
                        onClick={() => setOpen(true)}
                    >
                        {capturing ? 'Audio settings' : 'Connect audio'}
                    </Button>
                </SettingRow>
                <EnhancedGraphicsRow large />
            </SettingsGroup>
        </div>
    );
}
