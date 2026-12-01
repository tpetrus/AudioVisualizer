import { type ReactNode, useId } from 'react';
import { SettingsDisclosure } from './SettingsDisclosure';

export interface SettingRowProps {
    // One to three words. Rendered as a <label for> when controlId is set, so clicking it focuses the control.
    label: ReactNode;
    controlId?: string;
    // One short muted line. Its id is settingHintId(controlId); the control sets aria-describedby to it.
    hint?: ReactNode;
    // Longer explanation, shut behind an info disclosure under the hint.
    info?: ReactNode;
    // A range's current value, after the control.
    value?: ReactNode;
    // A per-row action such as a reset button. Hide it with visibility rather than removing it, so the row keeps its
    // width when the action appears.
    action?: ReactNode;
    // Puts the control under the label at full width, for a control that is too wide to share the row.
    stacked?: boolean;
    children: ReactNode;
    className?: string;
}

// The id SettingRow gives its hint, so the control can point aria-describedby at it without a render prop.
export function settingHintId(controlId: string): string {
    return `${controlId}-hint`;
}

// One setting: label on the left, the control (plus value and action) on the right. The row wraps on its own when the
// container is too narrow for both, so it never depends on the viewport width; the control panel is narrow on a wide
// screen.
export function SettingRow({
    label,
    controlId,
    hint,
    info,
    value,
    action,
    stacked = false,
    children,
    className,
}: SettingRowProps) {
    const fallbackId = useId();
    const hintId = settingHintId(controlId ?? fallbackId);

    return (
        <div data-setting-row="" className={className}>
            <div
                className={
                    stacked ? 'flex flex-col items-stretch gap-1' : 'flex flex-wrap items-center gap-x-3 gap-y-1'
                }
            >
                {controlId ? (
                    <label htmlFor={controlId} className="w-32 shrink-0 text-sm text-text">
                        {label}
                    </label>
                ) : (
                    <span className="w-32 shrink-0 text-sm text-text">{label}</span>
                )}
                <div className="flex min-w-32 flex-1 items-center justify-end gap-2">
                    {children}
                    {/* A minimum width, so a slider keeps the same length whether its value reads 1 or 0.85. */}
                    {value !== undefined && (
                        <span className="min-w-10 shrink-0 text-right text-sm tabular-nums">{value}</span>
                    )}
                    {action}
                </div>
            </div>
            {hint && (
                <p id={hintId} className="mt-1 text-xs text-text-muted">
                    {hint}
                </p>
            )}
            {info && (
                <SettingsDisclosure
                    kind="info"
                    className="mt-1"
                    summary={
                        <>
                            More<span className="sr-only"> about {label}</span>
                        </>
                    }
                >
                    {info}
                </SettingsDisclosure>
            )}
        </div>
    );
}
