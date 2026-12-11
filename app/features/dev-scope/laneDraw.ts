import type { RingView, SignalDef } from './scopeTypes';

// DEV only: draws one lane of the dev scope onto a 2D context. Pure and framework-free, and it allocates nothing per
// call (no closures, arrays or strings are built), because the scope draws every lane every animation frame.

// The first and second trace of a lane. Distinct hues that stay readable on the scope's dark background.
export const TRACE_COLORS: readonly string[] = ['#4fd1c5', '#f6ad55', '#b794f4'];
// Beat markers are faint and thin, downbeats brighter and thicker, so a bar reads at a glance.
export const BEAT_MARK_COLOR = '#ffffff';
export const DOWNBEAT_MARK_COLOR = '#fc8181';
export const BEAT_MARK_ALPHA = 0.15;
export const DOWNBEAT_MARK_ALPHA = 0.45;
export const BEAT_MARK_WIDTH = 1;
export const DOWNBEAT_MARK_WIDTH = 2;
export const TRACE_LINE_WIDTH = 1.5;

// The subset of CanvasRenderingContext2D that drawLane uses, so a spec can pass a recording fake.
export interface LaneContext {
    clearRect(x: number, y: number, w: number, h: number): void;
    beginPath(): void;
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    stroke(): void;
    fillRect(x: number, y: number, w: number, h: number): void;
    strokeStyle: string | CanvasGradient | CanvasPattern;
    fillStyle: string | CanvasGradient | CanvasPattern;
    lineWidth: number;
    globalAlpha: number;
}

export interface LaneTrace {
    def: SignalDef | undefined;
    view: RingView | undefined;
    color: string;
}

function clamp(value: number, lo: number, hi: number): number {
    // Infinity lands on `hi` and -Infinity on `lo` without a special case.
    return value > hi ? hi : value < lo ? lo : value;
}

// Beat (1) and downbeat (2) marks run behind the traces over the full lane height.
function drawMarks(
    ctx: LaneContext,
    width: number,
    height: number,
    marks: RingView,
    nowSec: number,
    windowSec: number,
): void {
    const { data, times, head, length } = marks;
    const capacity = times.length;
    const oldest = nowSec - windowSec;
    for (let i = 0; i < length; i++) {
        const index = (head - 1 - i + capacity) % capacity;
        const t = times[index];
        if (t < oldest) break;
        const value = data[index];
        if (value !== 1 && value !== 2) continue;
        const x = width * (1 - (nowSec - t) / windowSec);
        const strong = value === 2;
        const markWidth = strong ? DOWNBEAT_MARK_WIDTH : BEAT_MARK_WIDTH;
        ctx.fillStyle = strong ? DOWNBEAT_MARK_COLOR : BEAT_MARK_COLOR;
        ctx.globalAlpha = strong ? DOWNBEAT_MARK_ALPHA : BEAT_MARK_ALPHA;
        ctx.fillRect(x - markWidth / 2, 0, markWidth, height);
    }
    ctx.globalAlpha = 1;
}

// Walks the ring from the newest sample back to the edge of the window and strokes one path for the whole trace.
function drawTrace(
    ctx: LaneContext,
    width: number,
    height: number,
    trace: LaneTrace,
    def: SignalDef,
    view: RingView,
    lo: number,
    hi: number,
    nowSec: number,
    windowSec: number,
): void {
    const { data, times, head, length } = view;
    const capacity = times.length;
    const oldest = nowSec - windowSec;
    const span = hi - lo;
    const kind = def.kind;
    const ticks = kind === 'event' || kind === 'counter';
    // Ticks rise from 0 when the scale contains it, else from the scale's minimum.
    const baseline = lo <= 0 && hi >= 0 ? 0 : lo;
    const baseY = height - ((baseline - lo) / span) * height;
    const halfRange = (def.range[1] - def.range[0]) / 2;

    ctx.strokeStyle = trace.color;
    ctx.lineWidth = TRACE_LINE_WIDTH;
    ctx.globalAlpha = 1;
    ctx.beginPath();

    let penDown = false;
    let prevX = 0;
    let prevValue = 0;
    for (let i = 0; i < length; i++) {
        const index = (head - 1 - i + capacity) % capacity;
        const t = times[index];
        if (t < oldest) break;
        const value = data[index];
        // NaN is "no value": it breaks the line and draws no tick.
        if (value !== value) {
            penDown = false;
            continue;
        }
        const x = width * (1 - (nowSec - t) / windowSec);
        if (ticks) {
            if (value > 0) {
                // A counter's step of 1 or more is a whole beat, so it is full height whatever the range says.
                const top = kind === 'counter' ? hi : clamp(value, lo, hi);
                ctx.moveTo(x, baseY);
                ctx.lineTo(x, height - ((top - lo) / span) * height);
            }
            continue;
        }
        const y = height - ((clamp(value, lo, hi) - lo) / span) * height;
        if (!penDown) {
            ctx.moveTo(x, y);
            penDown = true;
        } else if (kind === 'phase' && Math.abs(value - prevValue) > halfRange) {
            // The wrap of a sawtooth: start a new stroke instead of drawing a line back across the lane.
            ctx.moveTo(x, y);
        } else if (kind === 'index') {
            // A step: the older value holds until the newer sample, so go across at the older level, then up or down.
            ctx.lineTo(prevX, y);
            ctx.lineTo(x, y);
        } else {
            ctx.lineTo(x, y);
        }
        prevX = x;
        prevValue = value;
    }
    ctx.stroke();
}

// Draws one lane: beat marks, then each trace on one shared scale. A trace without a definition or a ring draws
// nothing (the component dims the lane).
export function drawLane(
    ctx: LaneContext,
    width: number,
    height: number,
    traces: readonly LaneTrace[],
    marks: RingView | undefined,
    nowSec: number,
    windowSec: number,
): void {
    ctx.clearRect(0, 0, width, height);
    if (marks) drawMarks(ctx, width, height, marks, nowSec, windowSec);

    // Two pinned signals share one scale (AC3): the widest of their ranges.
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < traces.length; i++) {
        const def = traces[i].def;
        if (!def || !traces[i].view) continue;
        if (def.range[0] < lo) lo = def.range[0];
        if (def.range[1] > hi) hi = def.range[1];
    }
    if (lo === Infinity) return;
    if (!(hi > lo)) hi = lo + 1;

    for (let i = 0; i < traces.length; i++) {
        const trace = traces[i];
        const def = trace.def;
        const view = trace.view;
        if (!def || !view) continue;
        drawTrace(ctx, width, height, trace, def, view, lo, hi, nowSec, windowSec);
    }
}
