import { createContext, useContext, useEffect } from 'react';
import { RhythmTrackerContext } from '~/features/rhythm/rhythmTrackerContext';
import { bassSource, type BassSourceProvider } from './bassSource';
import type { BassReaderId, BassSourceReader } from './bassTypes';

// Where readers get the bass source. It defaults to the app's singleton, so nothing needs to be provided in the app; a
// spec provides a fake (app/test/fakeBassSource.ts).
export const BassSourceContext = createContext<BassSourceProvider>(bassSource);

// The bass source's view for `reader`, held for as long as the calling component is mounted: the source is bound to the
// tracker. It does not acquire the layer reader, so no layer analyser is built for a page that only reads the bass; the
// source steps the layer reader's hub update, which needs no analyser. Call `read` once per frame into a
// preallocated BassFrame; never copy the frame into React state.
export function useBassSource(reader: BassReaderId): BassSourceReader {
    const provider = useContext(BassSourceContext);
    const tracker = useContext(RhythmTrackerContext);
    const view = provider.reader(reader);

    useEffect(() => provider.acquire(tracker ?? undefined), [provider, tracker]);
    return view;
}
