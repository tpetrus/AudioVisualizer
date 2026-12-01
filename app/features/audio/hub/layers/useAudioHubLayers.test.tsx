// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { asTracker, FakeRhythmTracker } from '~/test/fakeEngines';
import { RhythmTrackerContext } from '~/features/rhythm/rhythmTrackerContext';
import { audioHubLayers } from './layerReader';
import { NO_DOMINANT_LAYER } from './types';
import { AudioHubLayersContext, useAudioHubLayers } from './useAudioHubLayers';

describe('useAudioHubLayers', () => {
    it('returns the app singleton by default', () => {
        const { result } = renderHook(() => useAudioHubLayers());
        expect(result.current).toBe(audioHubLayers);
    });

    it('acquires the provided reader with the tracker while mounted and releases it on unmount', () => {
        const fake = new FakeAudioHubLayers();
        const tracker = asTracker(new FakeRhythmTracker());
        const { result, unmount } = renderHook(() => useAudioHubLayers(), {
            wrapper: ({ children }) => (
                <RhythmTrackerContext.Provider value={tracker}>
                    <AudioHubLayersContext.Provider value={fake}>{children}</AudioHubLayersContext.Provider>
                </RhythmTrackerContext.Provider>
            ),
        });
        expect(result.current).toBe(fake);
        expect(fake.acquire).toHaveBeenLastCalledWith(tracker);
        expect(fake.release).not.toHaveBeenCalled();
        unmount();
        expect(fake.release).toHaveBeenCalledTimes(fake.acquire.mock.calls.length);
    });

    it('acquires without a tracker outside the providers', () => {
        const fake = new FakeAudioHubLayers();
        renderHook(() => useAudioHubLayers(), {
            wrapper: ({ children }) => (
                <AudioHubLayersContext.Provider value={fake}>{children}</AudioHubLayersContext.Provider>
            ),
        });
        expect(fake.acquire).toHaveBeenLastCalledWith(undefined);
    });
});

describe('FakeAudioHubLayers', () => {
    it('forwards update to its hub, sets layers by hand and rests them', () => {
        const fake = new FakeAudioHubLayers();
        expect(fake.layers.beat).toBe(fake.hub.snapshot.beat);
        fake.update(2);
        expect(fake.hub.update).toHaveBeenCalledWith(2);
        expect(fake.hub.snapshot.time).toBe(2);
        fake.set({ bassline: 0.5, dominant: 1 });
        expect(fake.layers.bassline).toBe(0.5);
        expect(fake.layers.dominant).toBe(1);
        fake.rest();
        expect(fake.layers.bassline).toBe(0);
        expect(fake.layers.dominant).toBe(NO_DOMINANT_LAYER);
    });
});
