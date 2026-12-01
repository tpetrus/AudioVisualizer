import { createContext, useContext, useEffect } from 'react';
import { RhythmTrackerContext } from '~/features/rhythm/rhythmTrackerContext';
import { audioHubLayers } from './layerReader';
import type { AudioHubLayersReader } from './types';

// Where visualizers get the layer reader. It defaults to the app's singleton, so nothing needs to be provided in the
// app; a spec provides a fake (app/test/fakeAudioHubLayers.ts) to drive the layers by hand.
export const AudioHubLayersContext = createContext<AudioHubLayersReader>(audioHubLayers);

// The layer reader, acquired for as long as the calling component is mounted: the layer analyser is bound only while
// some consumer holds it, and each mount restarts the gates. Hold the returned `layers` in a ref or a local and call
// `update()` once per frame; never copy the layers into React state.
export function useAudioHubLayers(): AudioHubLayersReader {
    const reader = useContext(AudioHubLayersContext);
    const tracker = useContext(RhythmTrackerContext);
    useEffect(() => reader.acquire(tracker ?? undefined), [reader, tracker]);
    return reader;
}
