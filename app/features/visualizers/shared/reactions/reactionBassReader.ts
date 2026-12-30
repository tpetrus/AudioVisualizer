import { bassBinCount, bassLevel } from './energyEnvelope';
import { reactionConfig } from './reactionConfig';

// Reads the 0..1 bass level the set director's energy follows from an analyser with the REACTION_ANALYSER settings.
export class ReactionBassReader {
    private source: AnalyserNode | undefined;
    private spectrum = new Uint8Array(0);
    private bins = 1;

    // Follows the page's analyser. Returns true when it changed, which means other music: the caller forgets what it
    // learned from the old one.
    bind(source: AnalyserNode | undefined): boolean {
        if (source === this.source) return false;
        this.source = source;
        if (source) {
            this.spectrum = new Uint8Array(source.frequencyBinCount);
            this.bins = bassBinCount(source.context.sampleRate, source.fftSize, reactionConfig.energy.bassCutoffHz);
        }
        return true;
    }

    // The level now; 0 without a source.
    read(): number {
        if (!this.source) return 0;
        this.source.getByteFrequencyData(this.spectrum);
        return bassLevel(this.spectrum, this.bins);
    }
}
