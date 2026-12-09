import { describe, expect, it, vi } from 'vitest';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { BassSource } from './bassSource';
import { createBassFrame } from './bassTypes';

const probe = vi.hoisted(() => {
    const unregister = vi.fn();
    return {
        unregister,
        register: vi.fn((_name: string, _columns: readonly string[], _read: (out: Float32Array) => void) => unregister),
    };
});
vi.mock('~/features/audio/devTelemetry', () => ({ registerTelemetryProbe: probe.register }));

describe('BassSource telemetry probe', () => {
    it('writes the held frame in its column order, registers on the first holder and unregisters on the last', () => {
        const hub = new FakeAudioHub();
        const layers = new FakeAudioHubLayers(hub);
        layers.set({ kick: 0.3, bassline: 0.4 });
        hub.setBassPresence(0.6);
        const source = new BassSource(hub, layers, undefined);
        const tracker = {
            audioNow: () => 2,
            getSource: () => ({}) as AnalyserNode,
            fillTiming: () => undefined,
        };
        const release = source.acquire(tracker);
        const second = source.acquire(tracker);
        expect(probe.register).toHaveBeenCalledTimes(1);
        const [name, columns, read] = probe.register.mock.calls[0];
        expect(name).toBe('bass');
        expect(columns).toEqual([
            'presence',
            'gateInput',
            'kickStrength',
            'bassEnv',
            'lowEnd',
            'trackerKicks',
            'trackerKickStrength',
        ]);
        source.reader('cubes').read(createBassFrame());
        const out = new Float32Array(7);
        read(out);
        expect(out[0]).toBeCloseTo(0.6, 6);
        expect(out[2]).toBeCloseTo(0.3, 6);
        expect(out[3]).toBeCloseTo(0.4, 6);
        expect(out[5]).toBe(0);
        expect(out[6]).toBe(0);
        release();
        expect(probe.unregister).not.toHaveBeenCalled();
        second();
        expect(probe.unregister).toHaveBeenCalledTimes(1);
    });
});
