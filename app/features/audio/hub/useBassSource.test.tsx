// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { FakeBassSource } from '~/test/fakeBassSource';
import { asTracker, FakeRhythmTracker } from '~/test/fakeEngines';
import { telemetryProbeCount } from '~/features/audio/devTelemetry';
import { RhythmTrackerContext } from '~/features/rhythm/rhythmTrackerContext';
import { bassSource } from './bassSource';
import { createBassFrame } from './bassTypes';
import { AudioHubLayersContext } from './layers/useAudioHubLayers';
import { BassSourceContext, useBassSource } from './useBassSource';

describe('useBassSource', () => {
    it('returns the app singleton view by default', () => {
        const { result } = renderHook(() => useBassSource('cubes'));
        expect(result.current).toBe(bassSource.reader('cubes'));
    });

    it('acquires the layers and the source with the tracker while mounted, and releases both on unmount', () => {
        const fake = new FakeBassSource();
        const layers = new FakeAudioHubLayers();
        const tracker = asTracker(new FakeRhythmTracker());
        fake.set({ bassEnv: 0.5 });
        const { result, unmount } = renderHook(() => useBassSource('bass-ink'), {
            wrapper: ({ children }) => (
                <RhythmTrackerContext.Provider value={tracker}>
                    <AudioHubLayersContext.Provider value={layers}>
                        <BassSourceContext.Provider value={fake}>{children}</BassSourceContext.Provider>
                    </AudioHubLayersContext.Provider>
                </RhythmTrackerContext.Provider>
            ),
        });
        const frame = createBassFrame();
        result.current.read(frame, 1);
        expect(frame.bassEnv).toBe(0.5);
        expect(fake.read).toHaveBeenCalledWith(frame, 1);
        expect(result.current.activeKind).toBe('legacy');
        expect(fake.acquire).toHaveBeenLastCalledWith(tracker);
        expect(layers.acquire).toHaveBeenCalled();
        expect(telemetryProbeCount()).toBeGreaterThan(0);
        unmount();
        expect(fake.release).toHaveBeenCalledTimes(fake.acquire.mock.calls.length);
        expect(layers.release).toHaveBeenCalledTimes(layers.acquire.mock.calls.length);
        expect(telemetryProbeCount()).toBe(0);
    });

    it('balances every acquire and probe under StrictMode, without a tracker', () => {
        const fake = new FakeBassSource();
        fake.activeKind = 'tracker';
        const { result, unmount } = renderHook(() => useBassSource('cubes'), {
            wrapper: ({ children }) => (
                <StrictMode>
                    <AudioHubLayersContext.Provider value={new FakeAudioHubLayers()}>
                        <BassSourceContext.Provider value={fake}>{children}</BassSourceContext.Provider>
                    </AudioHubLayersContext.Provider>
                </StrictMode>
            ),
        });
        expect(result.current.activeKind).toBe('tracker');
        expect(fake.acquire).toHaveBeenLastCalledWith(undefined);
        unmount();
        expect(fake.release).toHaveBeenCalledTimes(fake.acquire.mock.calls.length);
        expect(telemetryProbeCount()).toBe(0);
    });
});
