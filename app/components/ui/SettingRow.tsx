import { type ReactNode, useId } from 'react';
import { InfoTip } from './InfoTip';

export interface SettingRowProps {
    // One to three words. Rendered as a <label for> when controlId is set, so clicking it focuses the control.
    label: ReactNode;
    controlId?: string;
    // One short muted line. Its id is settingHintId(controlId); the control sets aria-describedby to it.
    hint?: ReactNode;
    // Longer explanation, shown by an info icon beside the label on hover, focus or tap.
    info?: ReactNode;
    // A range's current value, after the control.
    value?: ReactNode;
    // A per-row action such as a reset button. Hide it with visibility rather than removing it, so the row keeps its
    // width when the action appears.
    action?: ReactNode;
    // Sits under the label, in the label column, for a small badge such as "Recommended".
    labelExtra?: ReactNode;
    // Styles the label as a title (white, semibold), for a row that is a section of its own, such as Normalize volume.
    prominent?: boolean;
    // Renders the label as plain text even with a controlId, so only the control itself reacts to hover and clicks. For
    // a switch, which carries its own accessible name.
    plainLabel?: boolean;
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
// screen. Labels are muted so they read below the white, larger titles of the groups and sections around them.
export function SettingRow({
    label,
    controlId,
    hint,
    info,
    value,
    action,
    labelExtra,
    plainLabel = false,
    prominent = false,
    stacked = false,
    children,
    className,
}: SettingRowProps) {
    const fallbackId = useId();
    const hintId = settingHintId(controlId ?? fallbackId);
    // Side by side, the hint goes under the label, so the control centers on the label and hint together.
    const hintBeside = Boolean(hint) && !stacked;
    const labelClass = prominent ? 'text-sm font-semibold text-text' : 'text-sm text-text-muted';

    return (
        <div data-setting-row="" className={className}>
            <div
                className={
                    stacked ? 'flex flex-col items-stretch gap-1' : 'flex flex-wrap items-center gap-x-3 gap-y-1'
                }
            >
                {/* The label column holds the name, the info icon right after it when there is more to say, and an
                    optional badge on the line below. */}
                <span className={`flex min-w-32 flex-col items-start gap-1 ${hintBeside ? 'flex-1' : 'shrink-0'}`}>
                    <span className="flex items-center gap-1">
                        {controlId && !plainLabel ? (
                            <label htmlFor={controlId} className={labelClass}>
                                {label}
                            </label>
                        ) : (
                            <span className={labelClass}>{label}</span>
                        )}
                        {info && (
                            <InfoTip
                                label={typeof label === 'string' ? `About ${label}` : 'More information'}
                                align="start"
                                compact
                            >
                                {info}
                            </InfoTip>
                        )}
                    </span>
                    {labelExtra}
                    {hintBeside && (
                        <p id={hintId} className="text-xs text-text-muted">
                            {hint}
                        </p>
                    )}
                </span>
                <div className={`flex items-center justify-end gap-2 ${hintBeside ? 'shrink-0' : 'min-w-32 flex-1'}`}>
                    {children}
                    {/* A minimum width, so a slider keeps the same length whether its value reads 1 or 0.85. */}
                    {value !== undefined && (
                        <span className="min-w-10 shrink-0 text-right text-sm tabular-nums">{value}</span>
                    )}
                    {action}
                </div>
            </div>
            {hint && !hintBeside && (
                <p id={hintId} className="mt-1 text-xs text-text-muted">
                    {hint}
                </p>
            )}
        </div>
    );
}
