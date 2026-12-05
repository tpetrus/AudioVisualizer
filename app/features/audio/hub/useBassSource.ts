import { createContext, useContext, useEffect } from 'react';
import { registerTelemetryProbe } from '~/features/audio/devTelemetry';
import { RhythmTrackerContext } from '~/features/rhythm/rhythmTrackerContext';
import { bassSource, type BassSourceProvider } from './bassSource';
import type { BassReaderId, BassSourceReader } from './bassTypes';
import { useAudioHubLayers } from './layers/useAudioHubLayers';

// Where readers get the bass source. It defaults to the app's singleton, so nothing needs to be provided in the app; a
// spec provides a fake (app/test/fakeBassSource.ts).
export const BassSourceContext = createContext<BassSourceProvider>(bassSource);

// The bass source's view for `reader`, held for as long as the calling component is mounted: the layer reader (which
// the legacy backing reads) is acquired and the source is bound to the tracker. Call `read` once per frame into a
// preallocated BassFrame; never copy the frame into React state.
export function useBassSource(reader: BassReaderId): BassSourceReader {
    const provider = useContext(BassSourceContext);
    const tracker = useContext(RhythmTrackerContext);
    // The layer hook acquires the layer reader the legacy backing updates.
    useAudioHubLayers();
    const view = provider.reader(reader);

    useEffect(() => provider.acquire(tracker ?? undefined), [provider, tracker]);
    // DEV: debug:viz records which backing each mounted reader uses (0 legacy, 1 tracker).
    useEffect(() => {
        if (!import.meta.env.DEV) return;
        return registerTelemetryProbe('bassSource', [reader], (out) => {
            out[0] = view.activeKind === 'tracker' ? 1 : 0;
        });
    }, [reader, view]);
    return view;
}
