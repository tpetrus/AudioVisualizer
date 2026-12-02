import { type CSSProperties, type RefObject, useLayoutEffect, useState } from 'react';

// The gap kept between a popup and the edge of the window.
const EDGE = 8;

// Places a popup just under its anchor in window coordinates, so a scrolling or overflow-hidden ancestor such as the
// dialog's body can never clip it. The popup must carry position: fixed in its own class, not only from this style:
// before the first placement it would otherwise sit in the layout flow, push its anchor elsewhere, and be placed
// against that wrong spot. 'start' lines its left edge up with the anchor's, 'end' its right edge; either way it is
// kept inside the window. It follows the anchor on scroll and resize while open.
export function useAnchoredPosition(
    open: boolean,
    anchor: RefObject<HTMLElement | null>,
    align: 'start' | 'end',
    width: number,
): CSSProperties | undefined {
    const [style, setStyle] = useState<CSSProperties>();

    useLayoutEffect(() => {
        if (!open) {
            return;
        }
        const place = () => {
            const element = anchor.current;
            if (!element) {
                return;
            }
            const rect = element.getBoundingClientRect();
            const fitted = Math.min(width, window.innerWidth - 2 * EDGE);
            const wanted = align === 'start' ? rect.left : rect.right - fitted;
            const left = Math.max(EDGE, Math.min(wanted, window.innerWidth - fitted - EDGE));
            setStyle({ top: rect.bottom, left, width: fitted });
        };
        place();
        // Capture, so a scroll inside any container (the dialog body) moves the popup too.
        window.addEventListener('scroll', place, true);
        window.addEventListener('resize', place);
        return () => {
            window.removeEventListener('scroll', place, true);
            window.removeEventListener('resize', place);
        };
    }, [open, anchor, align, width]);

    return style;
}
