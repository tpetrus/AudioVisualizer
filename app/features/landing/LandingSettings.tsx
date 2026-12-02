import { useState } from 'react';
import { EnhancedGraphicsInline } from '~/components/EnhancedGraphicsToggle/EnhancedGraphicsToggle';
import { Button } from '~/components/ui';
import { AudioSourceDialog } from '../audio/components/AudioSourceDialog';
import { useCapturing } from '../audio/useAudioState';

// Same size in both states, so the strip never changes width or height when a remembered source resumes on mount.
const AUDIO_BUTTON = 'min-h-11 min-w-36';

export interface LandingSettingsProps {
    // Lets the page keep other dialogs from opening over this one.
    onDialogOpenChange?: (open: boolean) => void;
}

// The landing page's settings: one compact, centered strip with the audio source and the graphics look side by side.
// It holds controls only; the longer explanation of enhanced graphics sits behind its info icon.
export function LandingSettings({ onDialogOpenChange }: LandingSettingsProps) {
    const capturing = useCapturing();
    const [dialogOpen, setDialogOpen] = useState(false);

    const setOpen = (open: boolean) => {
        setDialogOpen(open);
        onDialogOpenChange?.(open);
    };

    return (
        <div className="flex justify-center px-2 pt-2">
            {dialogOpen && <AudioSourceDialog dismissible onClose={() => setOpen(false)} />}
            {/* Named for screen readers; sighted users read the two controls themselves. Wraps to two centered lines on
                a phone. */}
            <div
                role="group"
                aria-label="Settings"
                className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 rounded-ui bg-surface-1 px-4 py-2"
            >
                <div className="flex items-center gap-3">
                    <Button
                        variant={capturing ? 'secondary' : 'primary'}
                        className={AUDIO_BUTTON}
                        onClick={() => setOpen(true)}
                    >
                        {capturing ? 'Audio settings' : 'Connect audio'}
                    </Button>
                    {/* A fixed width, so switching between the two words never moves the graphics control. */}
                    <span className="flex min-w-36 items-center gap-2 text-sm whitespace-nowrap text-text">
                        {/* The word beside it carries the state; the dot is decoration. */}
                        <span
                            aria-hidden="true"
                            className={`size-2 rounded-full ${capturing ? 'bg-success' : 'border border-text-muted'}`}
                        />
                        {capturing ? 'Audio connected' : 'Audio disconnected'}
                    </span>
                </div>
                {/* A thin rule between the two settings where they share a line; hidden on a phone, where they wrap. */}
                <span aria-hidden="true" className="hidden h-6 w-px bg-border sm:block" />
                <EnhancedGraphicsInline />
            </div>
        </div>
    );
}
