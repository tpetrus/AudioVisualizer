import { type RefObject, useEffect, useId, useRef } from 'react';
import { Button, Dialog, useDialogClose } from '~/components/ui';

export interface StrobePromptProps {
    // Called once with the visitor's choice. Escape, the close button and the backdrop all count as keeping it off.
    onAnswer: (on: boolean) => void;
}

// The photosensitivity warning that offers the strobe. Mounted means open.
export function StrobePrompt({ onAnswer }: StrobePromptProps) {
    const warningId = useId();
    const keepOffRef = useRef<HTMLButtonElement>(null);
    // Set by the button; reported when the dialog has finished closing, so there is one way out for every answer.
    const answerRef = useRef(false);

    // The dialog focuses itself on mount; this moves focus on to the safe answer, so a stray Enter never starts a strobe.
    useEffect(() => {
        keepOffRef.current?.focus();
    }, []);

    return (
        <Dialog
            title="Photosensitivity warning"
            describedBy={warningId}
            onClose={() => onAnswer(answerRef.current)}
            className="max-w-md"
        >
            <div id={warningId} className="flex flex-col gap-2 text-sm text-text-muted">
                <p>
                    This visualizer has an optional strobe that flashes up to 8 times a second at drops and peaks. It
                    may trigger seizures in people with photosensitive epilepsy.
                </p>
                <p>
                    With the strobe off, the lights still pulse with the music. You can change this any time with Strobe
                    in Settings.
                </p>
            </div>
            <PromptActions keepOffRef={keepOffRef} answerRef={answerRef} />
        </Dialog>
    );
}

interface PromptActionsProps {
    keepOffRef: RefObject<HTMLButtonElement | null>;
    answerRef: RefObject<boolean>;
}

// The prompt's buttons, inside the dialog so they close it with its leaving animation.
function PromptActions({ keepOffRef, answerRef }: PromptActionsProps) {
    const close = useDialogClose(() => {});
    const answer = (on: boolean) => {
        answerRef.current = on;
        close();
    };

    return (
        <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" size="lg" onClick={() => answer(true)}>
                Turn on strobe
            </Button>
            <Button ref={keepOffRef} variant="primary" size="lg" onClick={() => answer(false)}>
                Keep strobe off
            </Button>
        </div>
    );
}
