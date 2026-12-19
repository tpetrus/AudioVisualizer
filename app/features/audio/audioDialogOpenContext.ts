import { createContext, useContext } from 'react';

// True while RequireAudio's own audio source dialog is open over the page. After a deep link that dialog stays up on its
// live-source summary while the visualizer already runs under it, so a page with a dialog of its own waits for this.
export const AudioDialogOpenContext = createContext(false);

export function useAudioDialogOpen(): boolean {
    return useContext(AudioDialogOpenContext);
}
