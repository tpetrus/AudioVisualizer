import { type ReactNode, type SyntheticEvent, useState } from 'react';

export type SettingsDisclosureKind = 'section' | 'advanced';

export interface SettingsDisclosureProps {
    summary: ReactNode;
    // A line under the title saying what is inside, such as Advanced's "Volume tuning and sync timing".
    summaryExtra?: ReactNode;
    // Beside the title, for a badge such as "N changed".
    badge?: ReactNode;
    // Controlled when set: the parent owns the open state (the control panel remembers which sections are open).
    open?: boolean;
    onToggle?: (open: boolean) => void;
    defaultOpen?: boolean;
    // Written to data-settings-disclosure, so the e2e helpers and the stylesheet can tell sections from Advanced.
    kind: SettingsDisclosureKind;
    // Advanced only: an action shown in the header, such as "Reset to Defaults". It sits outside <summary>, because a
    // button inside it would also toggle the disclosure, and interactive content may not nest in a summary.
    headerAction?: ReactNode;
    children: ReactNode;
    className?: string;
}

// Native details/summary, so the browser announces the expanded state and handles Enter and Space without any script.
export function SettingsDisclosure({
    summary,
    summaryExtra,
    badge,
    open,
    onToggle,
    defaultOpen = false,
    kind,
    headerAction,
    children,
    className,
}: SettingsDisclosureProps) {
    const [innerOpen, setInnerOpen] = useState(defaultOpen);
    const isOpen = open ?? innerOpen;

    // The toggle event also fires when React writes the open attribute, so only a real change is reported; otherwise
    // a controlled parent would hear its own update back.
    const handleToggle = (event: SyntheticEvent<HTMLDetailsElement>) => {
        const next = event.currentTarget.open;
        if (next === isOpen) {
            return;
        }
        setInnerOpen(next);
        onToggle?.(next);
    };

    // Sections and Advanced are accordions: a filled box whose full-width header puts the name over a line saying what is
    // inside, with the chevron at the right edge, so it reads as one control and the two lines never run together. The
    // header action is laid over the header's right side, left of the chevron, and the text leaves room for it.
    return (
        <div className={['relative', className].filter(Boolean).join(' ')}>
            <details
                data-settings-disclosure={kind}
                open={isOpen}
                onToggle={handleToggle}
                className="group rounded-ui bg-surface-2/40"
            >
                <summary className="flex min-h-14 list-none items-center gap-3 px-3 py-2 select-none [&::-webkit-details-marker]:hidden">
                    {/* Points up while closed and down while open. */}
                    <span
                        aria-hidden="true"
                        className="order-last ml-auto -rotate-90 text-lg leading-none text-text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none"
                    >
                        ›
                    </span>
                    <span className={`flex flex-1 flex-col gap-0.5 ${headerAction ? 'pr-36' : ''}`}>
                        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-text">
                            {summary}
                            {/* Normal weight, so the badge does not take the title's semibold. */}
                            {badge && <span className="font-normal">{badge}</span>}
                        </span>
                        {summaryExtra && <span className="text-xs text-text-muted">{summaryExtra}</span>}
                    </span>
                </summary>
                <div className="border-t border-border px-3 pt-1 pb-2">{children}</div>
            </details>
            {headerAction && <div className="absolute top-0 right-10 flex h-14 items-center">{headerAction}</div>}
        </div>
    );
}
