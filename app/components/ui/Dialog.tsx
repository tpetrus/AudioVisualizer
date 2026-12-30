import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { IconButton } from './IconButton';
import { animates } from './motion';

export interface DialogProps {
    title: ReactNode;
    onClose: () => void;
    // Id of the text a screen reader reads after the title, for a dialog whose message must not be missed (a warning).
    describedBy?: string;
    closable?: boolean;
    children: ReactNode;
    className?: string;
}

const FOCUSABLE =
    'summary, a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// A control inside a closed <details> or a hidden subtree cannot take focus, so wrapping to it would strand focus.
// The summary of a closed <details> is still reachable.
function reachable(element: HTMLElement): boolean {
    if (element.closest('[hidden]')) {
        return false;
    }
    const closedDetails = element.closest('details:not([open])');
    return closedDetails === null || (element.tagName === 'SUMMARY' && element.parentElement === closedDetails);
}

// How long the leaving animation runs (--animate-dialog-out in app.css).
const CLOSE_MS = 140;

// The open dialogs, oldest first. Every one listens on the document, so without this one Escape would close them all.
const openDialogs: symbol[] = [];

const DialogCloseContext = createContext<(() => void) | undefined>(undefined);

// For a button inside a dialog that closes it (Done, Not now): returns the dialog's animated close, which ends by
// calling the dialog's onClose. Outside a dialog it returns the fallback, so a component rendered alone still works.
export function useDialogClose(fallback: () => void): () => void {
    return useContext(DialogCloseContext) ?? fallback;
}

// Mounted means open, so callers render it conditionally and there is no open prop.
export function Dialog({ title, onClose, describedBy, closable = true, children, className }: DialogProps) {
    const titleId = useId();
    const dialogRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const [stackKey] = useState(() => Symbol('dialog'));
    const [closing, setClosing] = useState(false);
    const [height, setHeight] = useState<number>();
    const [scrollable, setScrollable] = useState(false);

    // Only the newest dialog answers the keyboard; the ones under it wait.
    const isTopmost = useCallback(() => openDialogs[openDialogs.length - 1] === stackKey, [stackKey]);

    useEffect(() => {
        openDialogs.push(stackKey);
        return () => {
            openDialogs.splice(openDialogs.indexOf(stackKey), 1);
        };
    }, [stackKey]);

    // Plays the leaving animation, then reports the close; the caller unmounts the dialog in onClose.
    const close = useCallback(() => {
        if (!closable) {
            return;
        }
        if (!animates()) {
            onClose();
            return;
        }
        setClosing(true);
    }, [closable, onClose]);

    useEffect(() => {
        if (!closing) {
            return;
        }
        const timer = window.setTimeout(onClose, CLOSE_MS);
        return () => window.clearTimeout(timer);
    }, [closing, onClose]);

    useEffect(() => {
        const onKeyDown = (event: globalThis.KeyboardEvent) => {
            if (event.key === 'Escape' && isTopmost()) {
                close();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [close, isTopmost]);

    // The panel's height follows its content through a CSS transition, so switching views or opening a section
    // resizes the dialog smoothly instead of jumping. Padding is included because the panel is border-box.
    useLayoutEffect(() => {
        const content = contentRef.current;
        const panel = dialogRef.current;
        if (!content || !panel || typeof ResizeObserver === 'undefined') {
            return;
        }
        // It scrolls only when the content is taller than the panel may grow (90% of the window). Otherwise its
        // overflow is hidden, so the moment the height lags growing content (opening a section) shows no scrollbar,
        // which would narrow the content and flash a horizontal one.
        const measure = () => {
            const style = getComputedStyle(panel);
            const total = content.offsetHeight + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
            setHeight(total);
            setScrollable(total > window.innerHeight * 0.9);
        };
        const observer = new ResizeObserver(measure);
        observer.observe(content);
        window.addEventListener('resize', measure);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', measure);
        };
    }, []);

    // Move keyboard focus into the dialog so Tab starts inside it and screen readers announce it, then give it back
    // on unmount. The opener may have been removed meanwhile, so only restore focus to one still in the document.
    useEffect(() => {
        const previous = document.activeElement;
        dialogRef.current?.focus();
        return () => {
            if (previous instanceof HTMLElement && previous.isConnected) {
                previous.focus();
            }
        };
    }, []);

    // The backdrop hides the page but does not stop Tab from leaving, so the first and last controls wrap here.
    const trapTab = (event: KeyboardEvent<HTMLDivElement>) => {
        // A dialog opened from inside this one bubbles its keys here, but its focus is not ours to wrap.
        if (event.key !== 'Tab' || !isTopmost()) {
            return;
        }
        const dialog = event.currentTarget;
        const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(reachable);
        if (focusable.length === 0) {
            event.preventDefault();
            return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || active === dialog)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
        }
    };

    return (
        // The backdrop click is a mouse convenience only; keyboard users close the dialog with Escape (handled above).
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- backdrop dismissal has a keyboard equivalent
        <div
            className={`fixed inset-0 z-[1050] flex items-center justify-center bg-black/75 p-4 motion-reduce:animate-none ${
                closing ? 'animate-fade-out' : 'animate-fade-in'
            }`}
            onMouseDown={(event) => {
                // Pressing the backdrop would move focus to the page behind, where Tab is no longer trapped.
                if (event.target === event.currentTarget) {
                    event.preventDefault();
                }
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    close();
                }
            }}
        >
            {/* The key handler only wraps Tab inside the modal; it adds no action a pointer user would miss. */}
            {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- focus trap for a modal dialog */}
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={describedBy}
                tabIndex={-1}
                onKeyDown={trapTab}
                style={{ height }}
                className={[
                    'max-h-[90vh] w-full overflow-x-hidden rounded-ui bg-surface-1 p-5 text-text outline-none',
                    scrollable ? 'overflow-y-auto' : 'overflow-y-hidden',
                    'transition-[height] duration-200 ease-out motion-reduce:animate-none motion-reduce:transition-none',
                    closing ? 'animate-dialog-out' : 'animate-dialog-in',
                    // Which of two max-w utilities wins depends on the stylesheet, not the class order, so a caller's
                    // width replaces the default instead of competing with it.
                    className?.includes('max-w-') ? undefined : 'max-w-[780px]',
                    className,
                ]
                    .filter(Boolean)
                    .join(' ')}
            >
                {/* Measured for the height transition; the panel's padding sits outside it. */}
                <div ref={contentRef}>
                    {/* A rule under the title sets it apart from the content below. */}
                    <div className="mb-4 flex items-start justify-between gap-3 border-b border-border pb-3">
                        <h2 id={titleId} className="text-xl font-medium">
                            {title}
                        </h2>
                        {closable && (
                            <IconButton aria-label="Close" onClick={close}>
                                ×
                            </IconButton>
                        )}
                    </div>
                    <DialogCloseContext.Provider value={close}>{children}</DialogCloseContext.Provider>
                </div>
            </div>
        </div>
    );
}
