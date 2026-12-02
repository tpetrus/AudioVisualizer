import type { ReactNode } from 'react';

export interface SwitchProps {
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    label: ReactNode;
    // Keeps the label for screen readers only, for a switch whose name is shown beside it. It is left out of the
    // layout, so the track sits centered in the switch's hover fill.
    hideLabel?: boolean;
    disabled?: boolean;
    id?: string;
    'aria-describedby'?: string;
    className?: string;
}

// A button rather than a checkbox because Enter must toggle it too, and a native button gives both Space and Enter.
export function Switch({
    checked,
    onCheckedChange,
    label,
    hideLabel = false,
    disabled,
    id,
    'aria-describedby': describedBy,
    className,
}: SwitchProps) {
    return (
        <button
            type="button"
            role="switch"
            id={id}
            aria-checked={checked}
            aria-describedby={describedBy}
            disabled={disabled}
            onClick={() => onCheckedChange(!checked)}
            className={[
                // No border: a light fill on hover shows the whole switch is the target.
                'inline-flex h-8 items-center gap-2 rounded-ui px-2 text-sm text-text disabled:opacity-50',
                'enabled:hover:bg-surface-2',
                className,
            ]
                .filter(Boolean)
                .join(' ')}
        >
            <span
                aria-hidden="true"
                className={`relative inline-block h-4 w-7 shrink-0 rounded-full transition-colors motion-reduce:transition-none ${
                    checked ? 'bg-accent' : 'bg-border'
                }`}
            >
                {/* The thumb slides with transform so the animation stays off the layout. */}
                <span
                    className={`absolute top-0.5 left-0.5 size-3 rounded-full bg-text transition-transform motion-reduce:transition-none ${
                        checked ? 'translate-x-3' : 'translate-x-0'
                    }`}
                />
            </span>
            {/* No On/Off words: the track's color and the thumb's side show the state, and aria-checked says it. */}
            <span className={hideLabel ? 'sr-only' : undefined}>{label}</span>
        </button>
    );
}
