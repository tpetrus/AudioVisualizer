import { audioHub } from '../audioHub';
import type { AudioHubReader } from '../types';
import { NO_DOMINANT_LAYER, type AudioHubLayersReader, type HubLayers, type LayerTracker } from './types';

// STUB frozen with the contracts so the scene tasks can build against it; task S1 replaces the body and keeps the
// exports (`LayerReader`, `audioHubLayers`). Every layer reads 0 and dominant -1.
export class LayerReader implements AudioHubLayersReader {
    readonly layers: HubLayers;
    private readonly hub: AudioHubReader;

    constructor(hub: AudioHubReader = audioHub) {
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

    public update(now?: number): void {
        this.hub.update(now);
    }

    public acquire(_tracker?: LayerTracker): () => void {
        return () => undefined;
    }
}

export const audioHubLayers = new LayerReader();
