import { type ReactNode, useId } from 'react';

export type SettingsGroupVariant = 'card' | 'flush';

export interface SettingsGroupProps {
    title: ReactNode;
    children: ReactNode;
    // A row of actions under the settings, set off by a rule.
    footer?: ReactNode;
    // 'flush' drops the surface, border and padding, for use inside something already surfaced (the control panel).
    variant?: SettingsGroupVariant;
    headingLevel?: 2 | 3;
    // Keeps the heading for screen readers only, where the surrounding UI already names the group visibly.
    hideTitle?: boolean;
    className?: string;
}

// The one settings container: a heading that names the group, then its rows with even spacing. role=group with
// aria-labelledby makes screen readers announce the group's name on entering it.
export function SettingsGroup({
    title,
    children,
    footer,
    variant = 'card',
    headingLevel = 2,
    hideTitle = false,
    className,
}: SettingsGroupProps) {
    const headingId = useId();
    const Heading = headingLevel === 2 ? 'h2' : 'h3';

    return (
        <div
            role="group"
            aria-labelledby={headingId}
            className={[variant === 'card' ? 'rounded-ui border border-border bg-surface-1 p-3 sm:p-4' : '', className]
                .filter(Boolean)
                .join(' ')}
        >
            <Heading
                id={headingId}
                className={hideTitle ? 'sr-only' : 'mb-3 text-xs font-medium tracking-wide text-text-muted uppercase'}
            >
                {title}
            </Heading>
            <div className="flex flex-col gap-3">{children}</div>
            {footer && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">{footer}</div>
            )}
        </div>
    );
}
