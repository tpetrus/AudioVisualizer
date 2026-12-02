import type { InputHTMLAttributes, ReactNode } from 'react';

export interface CheckboxProps {
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    label: ReactNode;
    id?: string;
    disabled?: boolean;
    className?: string;
}

export type CheckboxInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

// The bare box, for a control labelled elsewhere (a settings row's label). The native input keeps role, keyboard and
// form behavior; appearance-none drops the browser's bordered box for a filled one, and the check is drawn over it.
export function CheckboxInput({ className, ...rest }: CheckboxInputProps) {
    return (
        <span className={['relative inline-flex size-4 shrink-0', className].filter(Boolean).join(' ')}>
            <input
                type="checkbox"
                className="peer size-4 appearance-none rounded-[3px] bg-border checked:bg-accent disabled:opacity-50"
                {...rest}
            />
            <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className="pointer-events-none absolute inset-0 hidden text-white peer-checked:block"
            >
                <path d="M4 8.5l2.5 2.5L12 5.5" />
            </svg>
        </span>
    );
}

// A box with its label, which toggles it when clicked.
export function Checkbox({ checked, onCheckedChange, label, id, disabled, className }: CheckboxProps) {
    return (
        <label
            className={['inline-flex items-center gap-2 text-sm text-text', disabled && 'opacity-50', className]
                .filter(Boolean)
                .join(' ')}
        >
            <CheckboxInput
                id={id}
                checked={checked}
                disabled={disabled}
                onChange={(event) => onCheckedChange(event.target.checked)}
            />
            <span>{label}</span>
        </label>
    );
}
