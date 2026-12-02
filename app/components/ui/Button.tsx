import type { ButtonHTMLAttributes, Ref } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant;
    size?: ButtonSize;
    ref?: Ref<HTMLButtonElement>;
};

// Hover styles sit behind enabled: so a disabled button keeps its resting look, as the contract asks. Buttons have no
// border: the fill alone shapes them, and hover lightens it (a ghost button gains a fill only on hover). A pressed ghost
// toggle (aria-pressed, such as the camera lock) keeps a blue tint, so its active state shows at rest.
const VARIANT_CLASSES: Record<ButtonVariant, string> = {
    primary: 'bg-accent text-white enabled:hover:bg-accent-hover',
    secondary: 'bg-surface-2 text-text enabled:hover:bg-border',
    ghost: 'bg-transparent text-text-muted enabled:hover:bg-border enabled:hover:text-text aria-pressed:bg-accent/20 aria-pressed:text-accent-text',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
    sm: 'px-2 py-1 text-xs',
    md: 'px-3 py-1.5 text-sm',
    // The roomier size for a dialog's actions.
    lg: 'px-4 py-2 text-sm',
};

// Square sizes for IconButton: the same height as the text sizes, with the width matching it.
const SQUARE_SIZE_CLASSES: Record<ButtonSize, string> = {
    sm: 'size-6 text-sm',
    md: 'size-8 text-base',
    lg: 'size-10 text-lg',
};

// Shared with IconButton so both stay on one set of variant colors. Not part of the public index.
export function buttonClasses(variant: ButtonVariant, size: ButtonSize, square: boolean, className?: string): string {
    const sizing = square ? SQUARE_SIZE_CLASSES[size] : SIZE_CLASSES[size];
    return [
        'inline-flex items-center justify-center gap-2 rounded-ui leading-none transition-colors disabled:opacity-50 motion-reduce:transition-none',
        VARIANT_CLASSES[variant],
        sizing,
        className,
    ]
        .filter(Boolean)
        .join(' ');
}

export function Button({ variant = 'secondary', size = 'md', type = 'button', className, ref, ...rest }: ButtonProps) {
    return <button ref={ref} type={type} className={buttonClasses(variant, size, false, className)} {...rest} />;
}
