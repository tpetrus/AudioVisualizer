// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useAnchoredPosition } from './useAnchoredPosition';

function anchorAt(left: number, right: number, bottom: number) {
    const element = document.createElement('button');
    element.getBoundingClientRect = () => ({ left, right, bottom, top: bottom - 20 }) as DOMRect;
    return { current: element };
}

describe('useAnchoredPosition', () => {
    const width = window.innerWidth;

    afterEach(() => {
        window.innerWidth = width;
    });

    it('places nothing while closed', () => {
        const closedAnchor = anchorAt(10, 30, 50);
        const { result } = renderHook(() => useAnchoredPosition(false, closedAnchor, 'start', 200));
        expect(result.current).toBeUndefined();
    });

    it("lines the popup up with the anchor's left or right edge, just under it", () => {
        window.innerWidth = 1000;
        const startAnchor = anchorAt(100, 140, 60);
        const start = renderHook(() => useAnchoredPosition(true, startAnchor, 'start', 200));
        expect(start.result.current).toEqual({ top: 60, left: 100, width: 200 });

        const endAnchor = anchorAt(500, 540, 60);
        const end = renderHook(() => useAnchoredPosition(true, endAnchor, 'end', 200));
        expect(end.result.current).toEqual({ top: 60, left: 340, width: 200 });
    });

    it('keeps the popup inside the window, narrowing it on a small screen', () => {
        window.innerWidth = 400;
        const rightEdgeAnchor = anchorAt(350, 380, 60);
        const nearRight = renderHook(() => useAnchoredPosition(true, rightEdgeAnchor, 'start', 200));
        expect(nearRight.result.current).toEqual({ top: 60, left: 192, width: 200 });

        const leftEdgeAnchor = anchorAt(0, 20, 60);
        const nearLeft = renderHook(() => useAnchoredPosition(true, leftEdgeAnchor, 'end', 200));
        expect(nearLeft.result.current).toEqual({ top: 60, left: 8, width: 200 });

        window.innerWidth = 150;
        const narrowAnchor = anchorAt(10, 30, 60);
        const tiny = renderHook(() => useAnchoredPosition(true, narrowAnchor, 'start', 200));
        expect(tiny.result.current).toEqual({ top: 60, left: 8, width: 134 });
    });

    it('follows the anchor when a container scrolls or the window resizes, and stops when closed', () => {
        window.innerWidth = 1000;
        let bottom = 60;
        const anchor = { current: document.createElement('button') };
        anchor.current.getBoundingClientRect = () => ({ left: 100, right: 140, bottom, top: bottom - 20 }) as DOMRect;
        const { result, rerender } = renderHook(({ open }) => useAnchoredPosition(open, anchor, 'start', 200), {
            initialProps: { open: true },
        });

        bottom = 90;
        act(() => {
            document.body.dispatchEvent(new Event('scroll'));
        });
        expect(result.current?.top).toBe(90);
        bottom = 120;
        act(() => {
            window.dispatchEvent(new Event('resize'));
        });
        expect(result.current?.top).toBe(120);

        rerender({ open: false });
        bottom = 200;
        act(() => {
            window.dispatchEvent(new Event('resize'));
        });
        expect(result.current?.top).toBe(120);
    });

    it('waits when there is no anchor element yet', () => {
        const { result } = renderHook(() => useAnchoredPosition(true, { current: null }, 'start', 200));
        expect(result.current).toBeUndefined();
    });
});
