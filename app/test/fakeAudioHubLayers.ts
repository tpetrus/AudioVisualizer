import { vi } from 'vitest';
import { NO_DOMINANT_LAYER, type AudioHubLayersReader, type HubLayers } from '~/features/audio/hub/layers/types';
import { FakeAudioHub } from './fakeAudioHub';

// A stand-in for the layer reader, for specs of visualizers that read `useAudioHubLayers()`. It does no analysis: the
// spec writes the values the scene should see straight into `layers` (or with `set`), and `update` and `acquire` are
// spies. `update` forwards to the fake hub, as the real reader updates the hub first.
//
//   const hub = new FakeAudioHub();
//   const layers = new FakeAudioHubLayers(hub);
//   layers.set({ bassline: 0.8, kick: 1 });
//   render(<AudioHubLayersContext.Provider value={layers}>...</AudioHubLayersContext.Provider>);

export type HubLayerValues = Omit<HubLayers, 'beat'>;

export class FakeAudioHubLayers implements AudioHubLayersReader {
    readonly layers: HubLayers;
    readonly hub: FakeAudioHub;
    readonly release = vi.fn();
    readonly update = vi.fn((now?: number) => {
        this.hub.update(now);
    });
    readonly acquire = vi.fn(() => this.release);

    constructor(hub: FakeAudioHub = new FakeAudioHub()) {
        this.hub = hub;
        this.layers = {
            bassline: 0,
            kick: 0,
            snare: 0,
            hats: 0,
            low: 0,
            mid: 0,
            high: 0,
            lead: 0,
            percussive: 0,
            brightness: 0,
            dominant: NO_DOMINANT_LAYER,
            beat: hub.snapshot.beat,
        };
    }

    // Sets some layers; the others keep their values.
    set(values: Partial<HubLayerValues>): void {
        Object.assign(this.layers, values);
    }

    // Puts every layer back at rest (0, dominant -1).
    rest(): void {
        this.set({
            bassline: 0,
            kick: 0,
            snare: 0,
            hats: 0,
            low: 0,
            mid: 0,
            high: 0,
            lead: 0,
            percussive: 0,
            brightness: 0,
            dominant: NO_DOMINANT_LAYER,
        });
    }
}
