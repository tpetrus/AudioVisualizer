import { describe, expect, it } from 'vitest';
import { drawLane, DOWNBEAT_MARK_COLOR, BEAT_MARK_COLOR, type LaneContext, type LaneTrace } from './laneDraw';
import type { RingView, SignalDef, SignalKind } from './scopeTypes';

type Call = [string, ...unknown[]];

// A recording stand-in for a 2D context: every method call and every style assignment is logged in order.
function recorder() {
    const calls: Call[] = [];
    const ctx: LaneContext = {
        clearRect: (...a) => void calls.push(['clearRect', ...a]),
        beginPath: () => void calls.push(['beginPath']),
        moveTo: (...a) => void calls.push(['moveTo', ...a]),
        lineTo: (...a) => void calls.push(['lineTo', ...a]),
        stroke: () => void calls.push(['stroke']),
        fillRect: (...a) => void calls.push(['fillRect', ...a]),
        strokeStyle: '',
        fillStyle: '',
        lineWidth: 0,
        globalAlpha: 1,
    };
    return { ctx, calls, of: (name: string) => calls.filter((c) => c[0] === name) };
}

function def(kind: SignalKind, range: [number, number] = [0, 1]): SignalDef {
    return { id: 'hub.x', group: 'Bands', label: 'x', kind, range, source: 'hub', clock: 'render', read: () => 0 };
}

// A ring with `capacity` slots holding `values` at the given times, oldest first, ending at `head`.
function ring(values: number[], times: number[], capacity = values.length, head = values.length % capacity): RingView {
    const data = new Float32Array(capacity).fill(NaN);
    const t = new Float64Array(capacity);
    for (let i = 0; i < values.length; i++) {
        const slot = (head - values.length + i + capacity * 2) % capacity;
        data[slot] = values[i];
        t[slot] = times[i];
    }
    return { data, times: t, head, length: values.length };
}

function trace(kind: SignalKind, view: RingView | undefined, range: [number, number] = [0, 1]): LaneTrace {
    return { def: def(kind, range), view, color: '#abc' };
}

// Window of 10 s over 100 px: x = 10 * t' where t' is seconds since the window start (now = 10).
const W = 100;
const H = 50;

describe('drawLane', () => {
    it('clears the lane and draws nothing for no traces', () => {
        const r = recorder();
        drawLane(r.ctx, W, H, [], undefined, 10, 10);
        expect(r.calls).toEqual([['clearRect', 0, 0, W, H]]);
    });

    it('maps time to x and stops at the window edge', () => {
        const r = recorder();
        const view = ring([0.5, 0.5, 0.5, 0.5], [-1, 0, 5, 10]);
        drawLane(r.ctx, W, H, [trace('level', view)], undefined, 10, 10);
        // Newest first: t=10 -> x=100, t=5 -> x=50, t=0 -> x=0; t=-1 is outside and ends the walk.
        expect(r.of('moveTo')).toEqual([['moveTo', 100, 25]]);
        expect(r.of('lineTo')).toEqual([
            ['lineTo', 50, 25],
            ['lineTo', 0, 25],
        ]);
        expect(r.ctx.strokeStyle).toBe('#abc');
    });

    it('reads a ring that has wrapped', () => {
        const r = recorder();
        // Capacity 4, head 1: the newest sample is in slot 0, the oldest of three in slot 2.
        const view = ring([0, 1, 0.5], [7, 8, 9], 4, 1);
        drawLane(r.ctx, W, H, [trace('level', view)], undefined, 10, 10);
        expect(r.of('moveTo')).toEqual([['moveTo', 90, 25]]);
        expect(r.of('lineTo')).toEqual([
            ['lineTo', 80, 0],
            ['lineTo', 70, 50],
        ]);
    });

    it('breaks a level line at NaN', () => {
        const r = recorder();
        const view = ring([0, 0, NaN, 1, 1], [6, 7, 8, 9, 10]);
        drawLane(r.ctx, W, H, [trace('level', view)], undefined, 10, 10);
        expect(r.of('moveTo')).toEqual([
            ['moveTo', 100, 0],
            ['moveTo', 70, 50],
        ]);
        expect(r.of('lineTo')).toEqual([
            ['lineTo', 90, 0],
            ['lineTo', 60, 50],
        ]);
    });

    it('draws a sawtooth with no line back at the wrap', () => {
        const r = recorder();
        const view = ring([0.8, 0.9, 0.1, 0.2], [7, 8, 9, 10]);
        drawLane(r.ctx, W, H, [trace('phase', view)], undefined, 10, 10);
        // 0.2 -> 0.1 is a normal step; 0.1 -> 0.9 drops the other way by more than half, so a new stroke starts.
        expect(r.of('moveTo')).toHaveLength(2);
        expect(r.of('lineTo')).toHaveLength(2);
        expect(r.of('moveTo')[1][1]).toBe(80);
        expect(r.of('moveTo')[1][2] as number).toBeCloseTo(5, 4);
    });

    it('draws an index as a step line', () => {
        const r = recorder();
        const view = ring([0, 1], [8, 9]);
        drawLane(r.ctx, W, H, [trace('index', view)], undefined, 10, 10);
        expect(r.of('moveTo')).toEqual([['moveTo', 90, 0]]);
        // Across at the older level, then to the older sample.
        expect(r.of('lineTo')).toEqual([
            ['lineTo', 90, 50],
            ['lineTo', 80, 50],
        ]);
    });

    it('draws event ticks from the baseline for values above zero, scaled by the value', () => {
        const r = recorder();
        const view = ring([0, 0.5, 0, 2], [7, 8, 9, 10]);
        drawLane(r.ctx, W, H, [trace('event', view)], undefined, 10, 10);
        // 2 clamps to the full scale; 0 draws nothing.
        expect(r.of('moveTo')).toEqual([
            ['moveTo', 100, 50],
            ['moveTo', 80, 50],
        ]);
        expect(r.of('lineTo')).toEqual([
            ['lineTo', 100, 0],
            ['lineTo', 80, 25],
        ]);
    });

    it('draws a counter step of 1 or more at full height and skips NaN', () => {
        const r = recorder();
        const view = ring([1, NaN, 0.1], [8, 9, 10]);
        drawLane(r.ctx, W, H, [trace('counter', view, [0, 4])], undefined, 10, 10);
        expect(r.of('lineTo')).toEqual([
            ['lineTo', 100, 0],
            ['lineTo', 80, 0],
        ]);
    });

    it('uses the scale minimum as the tick baseline when 0 is outside the range', () => {
        const r = recorder();
        const view = ring([5], [10]);
        drawLane(r.ctx, W, H, [trace('event', view, [2, 10])], undefined, 10, 10);
        expect(r.of('moveTo')).toEqual([['moveTo', 100, 50]]);
        expect(r.of('lineTo')).toEqual([['lineTo', 100, 50 - (3 / 8) * 50]]);
    });

    it('puts the baseline at 0 when the range spans it', () => {
        const r = recorder();
        const view = ring([1], [10]);
        drawLane(r.ctx, W, H, [trace('event', view, [-1, 1])], undefined, 10, 10);
        expect(r.of('moveTo')).toEqual([['moveTo', 100, 25]]);
    });

    it('shares one scale between two traces and clamps to it', () => {
        const r = recorder();
        const a = trace('level', ring([1], [10]), [0, 1]);
        const b = trace('level', ring([5, Infinity, -Infinity], [8, 9, 10]), [0, 10]);
        drawLane(r.ctx, W, H, [a, b], undefined, 10, 10);
        // Scale [0, 10]: the first trace's 1 sits at 10 percent height.
        expect(r.of('moveTo')[0]).toEqual(['moveTo', 100, 45]);
        // Second trace newest first: -Infinity -> min (bottom), Infinity -> max (top), 5 -> middle.
        expect(r.of('moveTo')[1]).toEqual(['moveTo', 100, 50]);
        expect(r.of('lineTo').slice(0, 2)).toEqual([
            ['lineTo', 90, 0],
            ['lineTo', 80, 25],
        ]);
    });

    it('widens a degenerate scale', () => {
        const r = recorder();
        drawLane(r.ctx, W, H, [trace('level', ring([3], [10]), [3, 3])], undefined, 10, 10);
        expect(r.of('moveTo')).toEqual([['moveTo', 100, 50]]);
    });

    it('draws beat and downbeat markers behind the traces, over the full height', () => {
        const r = recorder();
        const marks = ring([1, NaN, 2, 3], [4, 6, 8, 9.5]);
        drawLane(r.ctx, W, H, [trace('level', ring([0], [10]))], marks, 10, 10);
        const fills = r.of('fillRect');
        expect(fills).toEqual([
            ['fillRect', 79, 0, 2, H],
            ['fillRect', 40 - 0.5, 0, 1, H],
        ]);
        // Markers come before the first path of the trace.
        expect(r.calls.findIndex((c) => c[0] === 'fillRect')).toBeLessThan(
            r.calls.findIndex((c) => c[0] === 'beginPath'),
        );
        expect(r.ctx.globalAlpha).toBe(1);
        expect([DOWNBEAT_MARK_COLOR, BEAT_MARK_COLOR]).toContain(r.ctx.fillStyle);
    });

    it('draws nothing for a trace without a definition or a ring', () => {
        const r = recorder();
        const noDef: LaneTrace = { def: undefined, view: ring([1], [10]), color: '#abc' };
        const noView = trace('level', undefined);
        drawLane(r.ctx, W, H, [noDef, noView], undefined, 10, 10);
        expect(r.calls).toEqual([['clearRect', 0, 0, W, H]]);
    });

    it('still scales the other trace when one is unavailable', () => {
        const r = recorder();
        const noDef: LaneTrace = { def: undefined, view: undefined, color: '#abc' };
        drawLane(r.ctx, W, H, [noDef, trace('level', ring([1], [10]))], undefined, 10, 10);
        expect(r.of('moveTo')).toEqual([['moveTo', 100, 0]]);
    });
});
