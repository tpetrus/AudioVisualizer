import { type ReactNode, useId, useRef, useState } from 'react';
import { useAnchoredPosition } from './useAnchoredPosition';

export interface InfoTipProps {
    // The icon button's accessible name, for example "About enhanced graphics".
    label: string;
    // The explanation shown in the tip.
    children: ReactNode;
    // Which edge of the icon the tip lines up with: 'end' opens leftward (an icon at the right of a strip), 'start'
    // opens rightward (an icon beside a label at the left of a row).
    align?: 'start' | 'end';
    // A 24px button for dense rows; the default 44px suits touch on the landing page.
    compact?: boolean;
}

// An info icon whose explanation appears on hover, on keyboard focus and on a tap (touch screens have no hover). The
// tip sits inside the hover area so the pointer can move onto it without closing it, and Escape closes it, as WCAG
// 1.4.13 asks of content shown on hover or focus. The button points aria-describedby at the tip, so a screen reader
// reads the explanation on focus even while the tip is hidden.
export function InfoTip({ label, children, align = 'end', compact = false }: InfoTipProps) {
    const [open, setOpen] = useState(false);
    const tipId = useId();
    const buttonRef = useRef<HTMLButtonElement>(null);
    const position = useAnchoredPosition(open, buttonRef, align, 256);

    return (
        <span className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
            <button
                ref={buttonRef}
                type="button"
                aria-label={label}
                aria-describedby={tipId}
                onClick={() => setOpen((current) => !current)}
                onFocus={() => setOpen(true)}
                onBlur={() => setOpen(false)}
                onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                        setOpen(false);
                    }
                }}
                className={`inline-flex ${compact ? 'size-6' : 'size-11'} items-center justify-center rounded-ui text-text-muted hover:text-text`}
            >
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor">
                    <path
                        d="M8 1.25a6.75 6.75 0 1 0 0 13.5A6.75 6.75 0 0 0 8 1.25ZM8 7v4.5M8 4.5v.5"
                        strokeWidth="1.5"
                    />
                </svg>
            </button>
            {/* Fixed to the window under the icon, so the dialog's scrolling body cannot clip it, and lined up with one
                edge of the icon so it opens inward from whichever side of the screen the icon sits. It touches the icon,
                so the pointer can move onto it without leaving the hover area. */}
            <span
                role="tooltip"
                id={tipId}
                hidden={!open}
                style={position}
                className="fixed z-10 rounded-ui bg-surface-2 p-2 text-left text-sm font-normal text-text normal-case shadow-lg"
            >
                {children}
            </span>
        </span>
    );
}
