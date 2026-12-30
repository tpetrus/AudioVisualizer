import { LAYER_FFT_SIZE, LAYER_HOP_SAMPLES } from './layerConfig';
import type { LayerSpectrumSource } from './types';

// The live layer analyser (contract C5): an AnalyserNode tapped from the source's analyser, with no smoothing so each
// hop is its own window, read as float decibels and converted to linear power. Allocates only in the constructor.
export class AnalyserSpectrumSource implements LayerSpectrumSource {
    public readonly binCount: number;
    public readonly binHz: number;
    private readonly source: AnalyserNode;
    private readonly analyser: AnalyserNode;
    private readonly context: BaseAudioContext;
    // Backed by a plain ArrayBuffer, which the Web Audio API requires (not a SharedArrayBuffer).
    private readonly decibels: Float32Array<ArrayBuffer>;
    private readonly hopSeconds: number;
    // Audio time of the last hop taken; -Infinity before the first.
    private lastHop = -Infinity;

    constructor(source: AnalyserNode) {
        this.source = source;
        this.context = source.context;
        this.analyser = this.context.createAnalyser();
        this.analyser.fftSize = LAYER_FFT_SIZE;
        this.analyser.smoothingTimeConstant = 0;
        this.binCount = this.analyser.frequencyBinCount;
        this.binHz = this.context.sampleRate / LAYER_FFT_SIZE;
        this.decibels = new Float32Array(this.binCount);
        this.hopSeconds = LAYER_HOP_SAMPLES / this.context.sampleRate;
        source.connect(this.analyser);
    }

    public poll(out: Float32Array): number | undefined {
        const time = this.context.currentTime;
        // A clock that went backwards (a new context) starts a new run of hops instead of waiting for the old time.
        if (time >= this.lastHop && time - this.lastHop < this.hopSeconds) {
            return undefined;
        }
        // The hop is stamped with the end of its window, not the center, so its content is about half a window (21 ms at
        // 48 kHz) older than the stamp. The layer tuning was measured with this bias, so it stays; moving the stamp means
        // measuring the delays again.
        this.lastHop = time;
        this.analyser.getFloatFrequencyData(this.decibels);
        const decibels = this.decibels;
        for (let i = 0; i < this.binCount; i++) {
            const db = decibels[i];
            // Silence reads -Infinity dB, which is power 0.
            out[i] = Number.isFinite(db) ? 10 ** (db / 10) : 0;
        }
        return time;
    }

    public dispose(): void {
        try {
            this.source.disconnect(this.analyser);
        } catch {
            // Already disconnected: the source's audio context was closed when the capture stopped.
        }
        this.analyser.disconnect();
    }
}
