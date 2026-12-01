import { type ReactNode, type SyntheticEvent, useState } from 'react';

export type SettingsDisclosureKind = 'section' | 'advanced' | 'info';

export interface SettingsDisclosureProps {
    summary: ReactNode;
    // Sits after the summary text, outside the chevron, for a badge such as the panel's "N changed".
    summaryExtra?: ReactNode;
    // Controlled when set: the parent owns the open state (the control panel remembers which sections are open).
    open?: boolean;
    onToggle?: (open: boolean) => void;
    defaultOpen?: boolean;
    // Written to data-settings-disclosure, so the e2e helpers can open sections and Advanced but leave info text shut.
    kind: SettingsDisclosureKind;
    children: ReactNode;
    className?: string;
}

// Sections and Advanced share the settings heading style, so a disclosure reads as the heading of what it hides; info
// is a small muted link-like toggle under a row's hint.
const SUMMARY_CLASSES: Record<SettingsDisclosureKind, string> = {
    section: 'py-1 text-xs font-medium tracking-wide text-text-muted uppercase',
    advanced: 'py-1 text-xs font-medium tracking-wide text-text-muted uppercase',
    info: 'text-xs text-text-muted underline-offset-2 hover:underline',
};

const BODY_CLASSES: Record<SettingsDisclosureKind, string> = {
    section: 'flex flex-col gap-3 pt-2',
    advanced: 'flex flex-col gap-3 pt-2',
    info: 'pt-1 text-xs text-text-muted',
};

// Native details/summary, so the browser announces the expanded state and handles Enter and Space without any script.
export function SettingsDisclosure({
    summary,
    summaryExtra,
    open,
    onToggle,
    defaultOpen = false,
    kind,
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

    return (
        <details
            data-settings-disclosure={kind}
            open={isOpen}
            onToggle={handleToggle}
            className={['group', className].filter(Boolean).join(' ')}
        >
            {/* list-none and the webkit marker rule hide the native triangle; the chevron below replaces it. */}
            <summary
                className={[
                    'flex w-fit list-none items-center gap-1.5 select-none [&::-webkit-details-marker]:hidden',
                    SUMMARY_CLASSES[kind],
                ].join(' ')}
            >
                <span
                    aria-hidden="true"
                    className="inline-block transition-transform group-open:rotate-90 motion-reduce:transition-none"
                >
                    ›
                </span>
                <span>{summary}</span>
                {/* Back to normal case and weight, so a badge does not shout with the heading around it. */}
                {summaryExtra && <span className="font-normal tracking-normal normal-case">{summaryExtra}</span>}
            </summary>
            <div className={BODY_CLASSES[kind]}>{children}</div>
        </details>
    );
}
