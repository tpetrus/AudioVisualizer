import { useEffect, useId, useRef, useState } from 'react';
import { Button, IconButton } from '~/components/ui';
import { useAnchoredPosition } from '~/components/ui/useAnchoredPosition';

// A small warning button that appears beside the source while it is silent. The steps to fix it open on a click
// instead of filling the dialog with a wall of text, and close with their × button, Escape or a click anywhere else.
// The status line keeps announcing the problem to screen readers, as the old full-width warning did.
export function SilenceWarning() {
    const [open, setOpen] = useState(false);
    const panelId = useId();
    const buttonRef = useRef<HTMLButtonElement>(null);
    // Fixed to the window, so the dialog's scrolling body cannot clip the steps.
    const position = useAnchoredPosition(open, buttonRef, 'start', 320);
    const rootRef = useRef<HTMLSpanElement>(null);

    // While open, Escape and a press outside close the steps. Escape is caught in the capture phase and stopped, so
    // the dialog's own Escape handler (on the document, in the bubble phase) does not close the whole dialog with it.
    useEffect(() => {
        if (!open) {
            return;
        }
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                setOpen(false);
            }
        };
        const onPointerDown = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('keydown', onKeyDown, true);
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => {
            document.removeEventListener('keydown', onKeyDown, true);
            document.removeEventListener('pointerdown', onPointerDown, true);
        };
    }, [open]);

    return (
        <span ref={rootRef} className="relative inline-flex">
            <span role="status" className="sr-only">
                No audio signal detected.
            </span>
            <Button
                ref={buttonRef}
                variant="ghost"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpen((current) => !current)}
            >
                {/* The color sits on the content, because the ghost variant sets its own muted text color. */}
                <span className="text-warning">
                    <span aria-hidden="true">⚠</span> No signal
                </span>
            </Button>
            <div
                id={panelId}
                hidden={!open}
                style={position}
                className="fixed z-10 rounded-ui bg-surface-2 p-3 text-sm font-normal text-text shadow-lg"
            >
                <div className="mb-1 flex items-start justify-between gap-2">
                    <p className="font-semibold">Make sure something is playing, then check:</p>
                    <IconButton
                        size="sm"
                        aria-label="Close troubleshooting steps"
                        className="-mt-1 -mr-1 shrink-0"
                        onClick={() => setOpen(false)}
                    >
                        ×
                    </IconButton>
                </div>
                <ul className="list-disc space-y-1 pl-4">
                    <li>
                        Windows Sound settings → Recording → Stereo Mix → Properties → <b>Levels</b>: volume should not
                        be 0 or muted.
                    </li>
                    <li>Settings → Privacy & security → Microphone: allow microphone access and desktop apps.</li>
                    <li>Your browser may be using a different "Stereo Mix" entry; try the others in the list.</li>
                    <li>
                        Stereo Mix can't capture a device that is its own sound device (USB/HDMI/Bluetooth). Use
                        Voicemeeter Banana instead; see the setup guide under "Choose a different source".
                    </li>
                </ul>
            </div>
        </span>
    );
}
