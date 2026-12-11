import { describe, expect, it, vi } from 'vitest';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import type { BassFrame } from '~/features/audio/hub/bassTypes';
import { createBassFrame } from '~/features/audio/hub/bassTypes';
import type { HubLayers } from '~/features/audio/hub/layers/types';
import type { TelemetryView } from '~/features/audio/devTelemetry';
import { ScopeSampler } from './scopeSampler';
import { PROBE_STALE_MS, SCOPE_RING_CAPACITY } from './scopeTypes';
import type { RingView, SignalDef, SignalKind, SignalSource } from './scopeTypes';

class FakeLayers {
    readonly layers = { bassline: 0.4 } as unknown as HubLayers;
    holders = 0;
    readonly acquire = vi.fn(() => {
        this.holders++;
        return this.release;
    });
    readonly release = vi.fn(() => {
        this.holders--;
    });
    readonly update = vi.fn();
}

class FakeBass {
    holders = 0;
    kickCount = 0;
    readonly current: BassFrame = { ...createBassFrame(), bassEnv: 0.7, kickOnset: 0 };
    hasSource = true;
    readonly fill = vi.fn((target: BassFrame) => {
        if (!this.hasSource) {
            return false;
        }
        target.bassEnv = 0.9;
        target.kickOnset = 5;
        return true;
    });
    readonly acquire = vi.fn(() => {
        this.holders++;
        return this.release;
    });
    readonly release = vi.fn(() => {
        this.holders--;
    });
}

function def(id: string, source: SignalSource, read: SignalDef['read'], kind: SignalKind = 'level'): SignalDef {
    return { id, group: 'Bands', label: id, kind, range: [0, 1], source, clock: 'render', read };
}

function setup(defs: SignalDef[] = []) {
    const hub = new FakeAudioHub();
    const layers = new FakeLayers();
    const bass = new FakeBass();
    let nowMs = 1000;
    let view: TelemetryView | undefined;
    const table = new Map(defs.map((d) => [d.id, d]));
    const tracker = {};
    const sampler = new ScopeSampler({
        hub,
        layers,
        bass,
        telemetry: () => view,
        resolve: (id) => table.get(id),
        tracker,
        now: () => nowMs,
    });
    return {
        hub,
        layers,
        bass,
        sampler,
        table,
        tracker,
        setNow: (ms: number) => (nowMs = ms),
        setView: (v: TelemetryView | undefined) => (view = v),
    };
}

function newest(ring: RingView): number {
    return ring.data[(ring.head - 1 + ring.times.length) % ring.times.length];
}

describe('ScopeSampler driving', () => {
    it('does not drive when the hub time moved since the last tick', () => {
        const t = setup([def('hub.a', 'hub', () => 1)]);
        t.sampler.setEnabled(['hub.a']);
        t.hub.snapshot.time = 1;
        t.sampler.tick();
        t.hub.snapshot.time = 2;
        t.sampler.tick();
        expect(t.hub.update).not.toHaveBeenCalled();
    });

    it('drives the hub when nobody else does, without an argument', () => {
        const t = setup([def('hub.a', 'hub', () => 1)]);
        t.sampler.setEnabled(['hub.a']);
        t.sampler.tick();
        expect(t.hub.update).toHaveBeenCalledWith();
    });

    it('drives through the owned layer reader, then fills an owned bass source first', () => {
        const t = setup([def('layers.bassline', 'layers', (c) => c.layers.bassline)]);
        t.sampler.setEnabled(['layers.bassline']);
        t.sampler.tick();
        t.sampler.tick();
        expect(t.layers.update).toHaveBeenCalledWith();
        expect(t.hub.update).not.toHaveBeenCalled();

        t.table.set(
            'bass.env',
            def('bass.env', 'bass', (c) => c.bass.bassEnv),
        );
        t.sampler.setEnabled(['layers.bassline', 'bass.env']);
        t.layers.update.mockClear();
        t.sampler.tick();
        expect(t.bass.fill).toHaveBeenCalledWith(expect.any(Object));
        expect(t.bass.fill.mock.calls[0]).toHaveLength(1);
        expect(t.layers.update).not.toHaveBeenCalled();
        expect(newest(t.sampler.view('bass.env')!)).toBeCloseTo(0.9);
        expect(newest(t.sampler.view('layers.bassline')!)).toBeCloseTo(0.4);
    });

    it('falls through to the layer reader when the bass source has no source', () => {
        const t = setup([
            def('bass.env', 'bass', (c) => c.bass.bassEnv),
            def('layers.bassline', 'layers', (c) => c.layers.bassline),
        ]);
        t.bass.hasSource = false;
        t.sampler.setEnabled(['bass.env', 'layers.bassline']);
        t.sampler.tick();
        t.sampler.tick();
        expect(t.layers.update).toHaveBeenCalledWith();
        expect(Number.isNaN(newest(t.sampler.view('bass.env')!))).toBe(true);
    });

    it('steps an owned layer reader at the hub time and leaves bass NaN while another drives', () => {
        const t = setup([
            def('layers.bassline', 'layers', (c) => c.layers.bassline),
            def('bass.env', 'bass', (c) => c.bass.bassEnv),
        ]);
        t.sampler.setEnabled(['layers.bassline', 'bass.env']);
        t.sampler.tick();
        t.layers.update.mockClear();
        t.bass.fill.mockClear();
        t.hub.snapshot.time = 3;
        t.sampler.tick();
        expect(t.layers.update).toHaveBeenCalledWith(3);
        expect(t.bass.fill).not.toHaveBeenCalled();
        expect(t.hub.update).not.toHaveBeenCalled();
        expect(newest(t.sampler.view('layers.bassline')!)).toBeCloseTo(0.4);
        expect(Number.isNaN(newest(t.sampler.view('bass.env')!))).toBe(true);
    });

    it('does not count its own drive as someone else advancing the hub', () => {
        const t = setup([def('hub.a', 'hub', () => 1)]);
        t.hub.update.mockImplementation(() => {
            t.hub.snapshot.time += 1;
        });
        t.sampler.setEnabled(['hub.a']);
        t.sampler.tick();
        t.sampler.tick();
        t.sampler.tick();
        expect(t.hub.update).toHaveBeenCalledTimes(3);
    });

    it('drives an owned layer reader with no time on the first tick of a stale snapshot', () => {
        const t = setup([def('layers.bassline', 'layers', (c) => c.layers.bassline)]);
        t.hub.snapshot.time = 123;
        const sampler = new ScopeSampler({
            hub: t.hub,
            layers: t.layers,
            bass: t.bass,
            telemetry: () => undefined,
            resolve: (id) => t.table.get(id),
        });
        sampler.setEnabled(['layers.bassline']);
        sampler.tick();
        expect(t.layers.update).toHaveBeenCalledTimes(1);
        expect(t.layers.update).toHaveBeenCalledWith();
        expect(t.layers.update).not.toHaveBeenCalledWith(123);
    });
});

describe('ScopeSampler leases', () => {
    it('acquires with the tracker only while a lane needs it and nobody holds it', () => {
        const t = setup([def('layers.bassline', 'layers', () => 1), def('hub.a', 'hub', () => 1)]);
        t.sampler.setEnabled(['hub.a']);
        expect(t.layers.acquire).not.toHaveBeenCalled();
        t.sampler.setEnabled(['hub.a', 'layers.bassline']);
        expect(t.layers.acquire).toHaveBeenCalledWith(t.tracker);
        t.sampler.setEnabled(['hub.a']);
        expect(t.layers.release).toHaveBeenCalledTimes(1);
        expect(t.layers.holders).toBe(0);
    });

    it('never acquires while someone else holds the reader and reads passively', () => {
        const t = setup([
            def('layers.bassline', 'layers', (c) => c.layers.bassline),
            def('bass.env', 'bass', (c) => c.bass.bassEnv),
            def('bass.kick', 'bass', (c) => c.bass.kickOnset),
        ]);
        t.layers.holders = 1;
        t.bass.holders = 1;
        t.bass.kickCount = 4;
        t.sampler.setEnabled(['layers.bassline', 'bass.env', 'bass.kick']);
        t.sampler.tick();
        t.hub.snapshot.time = 1;
        t.sampler.tick();
        t.bass.kickCount = 5;
        t.sampler.tick();
        expect(t.layers.acquire).not.toHaveBeenCalled();
        expect(t.bass.acquire).not.toHaveBeenCalled();
        expect(t.layers.update).not.toHaveBeenCalled();
        expect(t.bass.fill).not.toHaveBeenCalled();
        expect(newest(t.sampler.view('layers.bassline')!)).toBeCloseTo(0.4);
        expect(newest(t.sampler.view('bass.env')!)).toBeCloseTo(0.7);
        expect(newest(t.sampler.view('bass.kick')!)).toBe(1);
        t.sampler.tick();
        expect(newest(t.sampler.view('bass.kick')!)).toBe(0);
    });

    it('releases when another holder appears, and does not re-acquire while it stays', () => {
        const t = setup([def('layers.bassline', 'layers', () => 1), def('bass.env', 'bass', () => 1)]);
        t.sampler.setEnabled(['layers.bassline', 'bass.env']);
        expect(t.layers.holders).toBe(1);
        expect(t.bass.holders).toBe(1);
        t.layers.holders++;
        t.bass.holders++;
        t.sampler.tick();
        expect(t.layers.release).toHaveBeenCalledTimes(1);
        expect(t.bass.release).toHaveBeenCalledTimes(1);
        t.sampler.tick();
        expect(t.layers.acquire).toHaveBeenCalledTimes(1);
        expect(t.bass.acquire).toHaveBeenCalledTimes(1);
    });

    it('releases everything on dispose, twice safe, and later calls do nothing', () => {
        const t = setup([def('layers.bassline', 'layers', () => 1), def('bass.env', 'bass', () => 1)]);
        t.sampler.setEnabled(['layers.bassline', 'bass.env']);
        t.sampler.dispose();
        t.sampler.dispose();
        expect(t.layers.release).toHaveBeenCalledTimes(1);
        expect(t.bass.release).toHaveBeenCalledTimes(1);
        t.sampler.tick();
        t.sampler.setEnabled(['layers.bassline']);
        expect(t.layers.acquire).toHaveBeenCalledTimes(1);
        expect(t.layers.update).not.toHaveBeenCalled();
        expect(t.sampler.view('layers.bassline')).toBeUndefined();
    });

    it('balances leases across create, dispose, create', () => {
        const t = setup([def('layers.bassline', 'layers', () => 1), def('bass.env', 'bass', () => 1)]);
        const deps = {
            hub: t.hub,
            layers: t.layers,
            bass: t.bass,
            telemetry: () => undefined,
            resolve: (id: string) => t.table.get(id),
        };
        t.sampler.dispose();
        const first = new ScopeSampler(deps);
        first.setEnabled(['layers.bassline', 'bass.env']);
        first.dispose();
        const second = new ScopeSampler(deps);
        second.setEnabled(['layers.bassline', 'bass.env']);
        second.dispose();
        expect(t.layers.holders).toBe(0);
        expect(t.bass.holders).toBe(0);
        expect(t.layers.acquire).toHaveBeenCalledTimes(2);
        expect(t.layers.release).toHaveBeenCalledTimes(2);
    });
});

describe('ScopeSampler probes', () => {
    const probe = def('probe.v.x', 'probe', (c) => c.probeRows[c.probeRowStart]);

    it('reads the latest row while the row count grows and goes NaN after the stale limit', () => {
        const t = setup([probe]);
        const columns = ['a', 'x'];
        const rows = new Float32Array([1, 2, 3, 4, 5, 6]);
        t.setView({ columns, rows, rowCount: 3 });
        t.sampler.setEnabled(['probe.v.x']);
        t.sampler.tick();
        expect(newest(t.sampler.view('probe.v.x')!)).toBe(5);

        t.setNow(1000 + PROBE_STALE_MS);
        t.sampler.tick();
        expect(newest(t.sampler.view('probe.v.x')!)).toBe(5);

        t.setNow(1000 + PROBE_STALE_MS + 1);
        t.sampler.tick();
        expect(Number.isNaN(newest(t.sampler.view('probe.v.x')!))).toBe(true);

        t.setView({ columns, rows: new Float32Array([1, 2, 3, 4, 5, 6, 7, 0]), rowCount: 4 });
        t.sampler.tick();
        expect(newest(t.sampler.view('probe.v.x')!)).toBe(7);
    });

    it('is NaN with no recorder or no rows and fresh again when it comes back', () => {
        const t = setup([probe]);
        const columns = ['x'];
        t.setView({ columns, rows: new Float32Array(4), rowCount: 0 });
        t.sampler.setEnabled(['probe.v.x']);
        t.sampler.tick();
        expect(Number.isNaN(newest(t.sampler.view('probe.v.x')!))).toBe(true);
        t.setView({ columns, rows: new Float32Array([8]), rowCount: 1 });
        t.sampler.tick();
        expect(newest(t.sampler.view('probe.v.x')!)).toBe(8);
        t.setView(undefined);
        t.sampler.tick();
        expect(Number.isNaN(newest(t.sampler.view('probe.v.x')!))).toBe(true);
    });

    it('treats a new rows array with the same count as growth', () => {
        const t = setup([probe]);
        const columns = ['x'];
        t.setView({ columns, rows: new Float32Array([1]), rowCount: 1 });
        t.sampler.setEnabled(['probe.v.x']);
        t.sampler.tick();
        t.setNow(5000);
        t.setView({ columns, rows: new Float32Array([2]), rowCount: 1 });
        t.sampler.tick();
        expect(newest(t.sampler.view('probe.v.x')!)).toBe(2);
    });
});

describe('ScopeSampler probe column race', () => {
    it('writes NaN without reading when the columns changed since setEnabled, until it re-resolves', () => {
        const read = vi.fn((c: { probeRows: Float32Array; probeRowStart: number }) => c.probeRows[c.probeRowStart]);
        const t = setup([def('probe.v.x', 'probe', read, 'level')]);
        const first = ['x'];
        t.setView({ columns: first, rows: new Float32Array([4]), rowCount: 1 });
        t.sampler.setEnabled(['probe.v.x']);
        t.sampler.tick();
        expect(newest(t.sampler.view('probe.v.x')!)).toBe(4);

        read.mockClear();
        t.setView({ columns: ['y', 'x'], rows: new Float32Array([1, 2]), rowCount: 1 });
        t.sampler.tick();
        expect(read).not.toHaveBeenCalled();
        expect(Number.isNaN(newest(t.sampler.view('probe.v.x')!))).toBe(true);

        t.sampler.setEnabled(['probe.v.x']);
        t.sampler.tick();
        expect(newest(t.sampler.view('probe.v.x')!)).toBe(1);
    });

    it('keeps reading when the recorder rebuilds its columns with the same names', () => {
        // A visualizer that unregisters and registers its probe again (StrictMode's double mount) gives the recorder a
        // new array with the same names; the scope does not call setEnabled again then, so the lane must keep reading.
        const t = setup([probe0()]);
        t.setView({ columns: ['x'], rows: new Float32Array([4]), rowCount: 1 });
        t.sampler.setEnabled(['probe.v.x']);
        t.sampler.tick();

        t.setView({ columns: ['x'], rows: new Float32Array([6]), rowCount: 1 });
        t.sampler.tick();
        expect(newest(t.sampler.view('probe.v.x')!)).toBe(6);
        t.sampler.tick();
        expect(newest(t.sampler.view('probe.v.x')!)).toBe(6);
    });

    it('treats columns with the same length but other names as changed', () => {
        const t = setup([probe0()]);
        t.setView({ columns: ['x'], rows: new Float32Array([4]), rowCount: 1 });
        t.sampler.setEnabled(['probe.v.x']);
        t.setView({ columns: ['y'], rows: new Float32Array([5]), rowCount: 1 });
        t.sampler.tick();
        expect(Number.isNaN(newest(t.sampler.view('probe.v.x')!))).toBe(true);
    });

    it('treats the same array grown in place as changed', () => {
        const t = setup([probe0()]);
        const columns = ['x'];
        t.setView({ columns, rows: new Float32Array([4]), rowCount: 1 });
        t.sampler.setEnabled(['probe.v.x']);
        columns.push('z');
        t.sampler.tick();
        expect(Number.isNaN(newest(t.sampler.view('probe.v.x')!))).toBe(true);
    });
});

function probe0(): SignalDef {
    return def('probe.v.x', 'probe', (c) => c.probeRows[c.probeRowStart]);
}

describe('ScopeSampler rings', () => {
    it('uses performance.now when no clock is given', () => {
        const sampler = new ScopeSampler({
            hub: new FakeAudioHub(),
            layers: new FakeLayers(),
            bass: new FakeBass(),
            telemetry: () => undefined,
            resolve: () => undefined,
        });
        sampler.tick();
        expect(sampler.beatMarks().times[0]).toBeGreaterThan(0);
    });

    it('wraps past the capacity, clamps the length and survives a long stall', () => {
        const t = setup([def('hub.a', 'hub', () => 1)]);
        t.sampler.setEnabled(['hub.a']);
        const ring = t.sampler.view('hub.a')!;
        for (let i = 0; i < SCOPE_RING_CAPACITY + 5; i++) {
            t.setNow(1000 + i * 4);
            t.hub.snapshot.time = i;
            t.sampler.tick();
        }
        expect(ring.length).toBe(SCOPE_RING_CAPACITY);
        expect(ring.head).toBe(5);
        expect(ring.times[4]).toBeCloseTo((1000 + (SCOPE_RING_CAPACITY + 4) * 4) / 1000);
        t.setNow(1_000_000_000);
        t.hub.snapshot.time = 99999;
        t.sampler.tick();
        expect(ring.head).toBe(6);
        expect(ring.times[5]).toBe(1_000_000);
        expect(t.sampler.beatMarks().head).toBe(6);
        expect(t.sampler.beatMarks().length).toBe(SCOPE_RING_CAPACITY);
    });

    it('writes time even with no lanes and counts length up from 0', () => {
        const t = setup();
        const marks = t.sampler.beatMarks();
        expect(marks.length).toBe(0);
        t.sampler.tick();
        expect(marks.length).toBe(1);
        expect(marks.times[0]).toBe(1);
    });

    it('keeps view identity and rings for kept ids and counts duplicates once', () => {
        const t = setup([def('hub.a', 'hub', () => 1), def('hub.b', 'hub', () => 2)]);
        t.sampler.setEnabled(['hub.a', 'hub.a']);
        const a = t.sampler.view('hub.a')!;
        const data = a.data;
        const marks = t.sampler.beatMarks();
        t.sampler.tick();
        t.sampler.tick();
        t.sampler.setEnabled(['hub.a', 'hub.b']);
        t.sampler.tick();
        expect(t.sampler.view('hub.a')).toBe(a);
        expect(a.data).toBe(data);
        expect(t.sampler.beatMarks()).toBe(marks);
        const b = t.sampler.view('hub.b')!;
        expect(b.times).toBe(a.times);
        expect(b.length).toBe(a.length);
        expect(Number.isNaN(b.data[0])).toBe(true);
        expect(b.data[a.length - 1 + 0]).toBe(2);
        t.sampler.setEnabled(['hub.b']);
        expect(t.sampler.view('hub.a')).toBeUndefined();
        expect(t.sampler.view('hub.b')).toBe(b);
    });

    it('keeps unresolved ids at NaN and resolves them once they exist', () => {
        const t = setup();
        t.sampler.setEnabled(['probe.v.late']);
        t.sampler.tick();
        expect(Number.isNaN(newest(t.sampler.view('probe.v.late')!))).toBe(true);
        t.table.set(
            'probe.v.late',
            def('probe.v.late', 'hub', () => 3),
        );
        t.sampler.setEnabled(['probe.v.late']);
        t.sampler.tick();
        expect(newest(t.sampler.view('probe.v.late')!)).toBe(3);
    });

    it('stores non-counter values as they are, Infinity included', () => {
        const t = setup([def('hub.a', 'hub', () => Infinity)]);
        t.sampler.setEnabled(['hub.a']);
        t.sampler.tick();
        expect(newest(t.sampler.view('hub.a')!)).toBe(Infinity);
    });
});

describe('ScopeSampler counters and marks', () => {
    it('stores the step of a counter, 0 first, never negative, and recovers from NaN', () => {
        let count = 10;
        const t = setup([def('hub.c', 'hub', () => count, 'counter')]);
        t.sampler.setEnabled(['hub.c']);
        const out: number[] = [];
        const step = (value: number) => {
            count = value;
            t.hub.snapshot.time += 1;
            t.sampler.tick();
            out.push(newest(t.sampler.view('hub.c')!));
        };
        step(10);
        step(10);
        step(13);
        step(2);
        step(NaN);
        step(50);
        step(51);
        expect(out.slice(0, 4)).toEqual([0, 0, 3, 0]);
        expect(Number.isNaN(out[4])).toBe(true);
        expect(out.slice(5)).toEqual([0, 1]);
    });

    it('writes no kick onset for the kicks of a gap on the first valid read after it', () => {
        const t = setup([def('bass.kick', 'bass', (c) => c.bass.kickOnset)]);
        t.bass.holders = 1;
        t.bass.kickCount = 1;
        t.sampler.setEnabled(['bass.kick']);
        t.sampler.tick();
        t.bass.holders = 0;
        t.bass.kickCount = 4;
        t.hub.snapshot.time = 1;
        t.sampler.tick();
        expect(newest(t.sampler.view('bass.kick')!)).toBeNaN();
        // The scope owns the source now and nobody advances the hub, so it fills the frame itself.
        t.sampler.tick();
        expect(newest(t.sampler.view('bass.kick')!)).toBe(0);
        t.bass.kickCount = 5;
        t.sampler.tick();
        expect(newest(t.sampler.view('bass.kick')!)).toBe(1);
    });

    it('resets a counter after its source goes unavailable', () => {
        const t = setup([def('layers.n', 'layers', () => 7, 'counter')]);
        t.layers.holders = 1;
        t.sampler.setEnabled(['layers.n']);
        t.sampler.tick();
        t.layers.holders = 0;
        t.hub.snapshot.time = 1;
        t.sampler.tick();
        expect(newest(t.sampler.view('layers.n')!)).toBe(0);
    });

    it('marks beats with 1, downbeats with 2 and nothing on the first tick', () => {
        const t = setup();
        const marks = t.sampler.beatMarks();
        const beat = t.hub.snapshot.beat as { beatCount: number; downbeatCount: number };
        beat.beatCount = 5;
        beat.downbeatCount = 1;
        t.sampler.tick();
        expect(newest(marks)).toBeNaN();
        t.hub.snapshot.time = 1;
        t.sampler.tick();
        expect(newest(marks)).toBeNaN();
        beat.beatCount = 6;
        t.hub.snapshot.time = 2;
        t.sampler.tick();
        expect(newest(marks)).toBe(1);
        beat.beatCount = 7;
        beat.downbeatCount = 2;
        t.hub.snapshot.time = 3;
        t.sampler.tick();
        expect(newest(marks)).toBe(2);
    });
});
