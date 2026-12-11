import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { useLatestRef } from '~/hooks/useLatestRef';
import { drawLane, TRACE_COLORS, type LaneTrace } from './laneDraw';
import type { RingView, SignalClock, SignalDef } from './scopeTypes';

// DEV only: one lane of the dev scope. The header names each signal and the clock its value describes; the canvas is
// drawn imperatively from the rings on each scope frame, never from React state.

const DEFAULT_HEIGHT = 56;

// Inline styles only: a new Tailwind class name would grow the production stylesheet even though this is DEV-only.
const HEADER_STYLE: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    font: '11px monospace',
    color: '#ddd',
};
const SWATCH_STYLE: CSSProperties = { display: 'inline-block', width: 10, height: 10, borderRadius: 2 };
const BADGE_STYLE: CSSProperties = {
    padding: '0 4px',
    borderRadius: 3,
    border: '1px solid #666',
    color: '#aaa',
    fontSize: 10,
};
const TRACE_STYLE: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 4 };
const CANVAS_STYLE: CSSProperties = { display: 'block', width: '100%' };

// What each clock means, shown as the badge's tooltip (AC11), so a lane that runs ahead of another is not a mystery.
const CLOCK_TITLES: Record<SignalClock, string> = {
    render: 'Render clock: the hub time with the sync offset applied, the time the visuals are drawn at.',
    raw: 'Raw clock: the newest audio, not shifted by the sync offset, so it runs ahead of render signals.',
    probe: "Probe clock: the latest recorder row a visualizer wrote, in that visualizer's own frame (up to 250 ms old).",
};

export interface LaneCanvasProps {
    ids: readonly string[];
    defs: readonly (SignalDef | undefined)[];
    getView: (id: string) => RingView | undefined;
    getMarks: () => RingView;
    // Registers the lane's draw function with the scope's frame loop and returns the unregister.
    register: (draw: (nowSec: number, windowSec: number) => void) => () => void;
    height?: number;
    actions?: ReactNode;
}

export function LaneCanvas({
    ids,
    defs,
    getView,
    getMarks,
    register,
    height = DEFAULT_HEIGHT,
    actions,
}: LaneCanvasProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    // Rebuilt only when the ids or definitions change; draw() then updates each trace's view in place.
    const traces = useMemo<LaneTrace[]>(
        () =>
            ids.map((_, i) => ({
                def: defs[i],
                view: undefined,
                color: TRACE_COLORS[i % TRACE_COLORS.length],
            })),
        [ids, defs],
    );
    const tracesRef = useLatestRef(traces);
    const idsRef = useLatestRef(ids);
    const getViewRef = useLatestRef(getView);
    const getMarksRef = useLatestRef(getMarks);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // The backing store follows the CSS size times the device pixel ratio, so lines stay sharp on a dense screen.
        // It is only touched when the size changes, because assigning width clears the canvas and reallocates it.
        const setBackingSize = (cssWidth: number, cssHeight: number) => {
            const ratio = window.devicePixelRatio || 1;
            const width = Math.round(cssWidth * ratio);
            const heightPx = Math.round(cssHeight * ratio);
            if (width > 0 && canvas.width !== width) canvas.width = width;
            if (heightPx > 0 && canvas.height !== heightPx) canvas.height = heightPx;
        };
        setBackingSize(canvas.clientWidth, canvas.clientHeight);
        const observer = new ResizeObserver((entries) => {
            const rect = entries[entries.length - 1]?.contentRect;
            if (rect) setBackingSize(rect.width, rect.height);
        });
        observer.observe(canvas);

        const draw = (nowSec: number, windowSec: number) => {
            const current = tracesRef.current;
            const currentIds = idsRef.current;
            for (let i = 0; i < current.length; i++) current[i].view = getViewRef.current(currentIds[i]);
            drawLane(ctx, canvas.width, canvas.height, current, getMarksRef.current(), nowSec, windowSec);
        };
        const unregister = register(draw);
        return () => {
            unregister();
            observer.disconnect();
        };
    }, [register, tracesRef, idsRef, getViewRef, getMarksRef]);

    return (
        <div>
            <div style={HEADER_STYLE}>
                {ids.map((id, i) => {
                    const def = defs[i];
                    return (
                        <span key={id} style={{ ...TRACE_STYLE, opacity: def ? 1 : 0.4 }}>
                            <span style={{ ...SWATCH_STYLE, background: TRACE_COLORS[i % TRACE_COLORS.length] }} />
                            <span>{def ? `${def.group} · ${def.label}` : id}</span>
                            {def ? (
                                <span style={BADGE_STYLE} title={CLOCK_TITLES[def.clock]}>
                                    {def.clock}
                                </span>
                            ) : (
                                <span>unavailable</span>
                            )}
                        </span>
                    );
                })}
                {actions}
            </div>
            <canvas ref={canvasRef} style={{ ...CANVAS_STYLE, height }} />
        </div>
    );
}
