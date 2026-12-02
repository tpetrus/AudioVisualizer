import type { ReactNode } from 'react';

export type BadgeTone = 'accent' | 'neutral' | 'warning';

export interface BadgeProps {
    children: ReactNode;
    tone?: BadgeTone;
    className?: string;
}

// A tinted fill instead of an outline, so a badge reads as a chip without a border.
const TONE_CLASSES: Record<BadgeTone, string> = {
    accent: 'bg-accent/20 text-accent-text',
    neutral: 'bg-surface-2 text-text-muted',
    warning: 'bg-warning/15 text-warning',
};

export function Badge({ children, tone = 'neutral', className }: BadgeProps) {
    return (
        <span
            className={['inline-block rounded-ui px-2 py-1 text-xs leading-none', TONE_CLASSES[tone], className]
                .filter(Boolean)
                .join(' ')}
        >
            {children}
        </span>
    );
}
