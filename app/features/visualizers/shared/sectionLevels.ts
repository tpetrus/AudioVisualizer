import type { AnalyserSettings } from '~/features/audio/types';
import { createBandLevelState, readBandLevels, type BandLevels } from './bandLevels';

// The analyser node the section energy tracker (features/rhythm/sectionEnergy.ts) was tuned on: the Web Audio defaults,
// declared explicitly so a change to another node can never move these levels. A page asks the engine for a node of its
// own with `useAnalyser(SECTION_LEVELS_ANALYSER)`.
export const SECTION_LEVELS_ANALYSER: AnalyserSettings = {
    fftSize: 2048,
    smoothingTimeConstant: 0.8,
    minDecibels: -100,
    maxDecibels: -30,
};

// Where the bass level reads the spectrum up to, and the log bands of the mid and high levels. The tracker's thresholds
// were tuned against levels read exactly this way.
const BASS_CUTOFF_HZ = 120;
const BAND_COLUMNS = 32;
const BAND_EDGES = { bassLow: 25, bassHigh: 140, midsHigh: 4000, highsHigh: 16000 } as const;

// Absolute levels of the byte spectrum, 0..1 each, as SectionEnergyInput wants them.
export interface SectionLevels {
    bass: number;
    mid: number;
    high: number;
}

// Reads the section energy tracker's levels from an analyser. The buffer and the bin count are rebuilt only when the
// node, its size or its sample rate changes, never per frame.
export class SectionLevelReader {
    private readonly levels: SectionLevels = { bass: 0, mid: 0, high: 0 };
    private readonly bandState = createBandLevelState(BAND_COLUMNS);
    private readonly bands: BandLevels = { bass: 0, mids: 0, highs: 0, combined: 0 };
    private node: AnalyserNode | undefined;
    private fftSize = 0;
    private sampleRate = 0;
    private spectrum = new Uint8Array(0);
    private binHz = 0;
    private bassBins = 1;

    // The levels now (one reused object), or undefined without an analyser.
    read(analyser: AnalyserNode | undefined): Readonly<SectionLevels> | undefined {
        if (!analyser) {
            this.node = undefined;
            return undefined;
        }
        const { sampleRate } = analyser.context;
        if (analyser !== this.node || analyser.fftSize !== this.fftSize || sampleRate !== this.sampleRate) {
            this.node = analyser;
            this.fftSize = analyser.fftSize;
            this.sampleRate = sampleRate;
            this.spectrum = new Uint8Array(analyser.frequencyBinCount);
            this.binHz = sampleRate / analyser.fftSize;
            this.bassBins = Math.max(1, Math.floor(BASS_CUTOFF_HZ / this.binHz));
        }
        const { spectrum, levels, bands } = this;
        analyser.getByteFrequencyData(spectrum);
        readBandLevels(spectrum, this.binHz, BAND_EDGES, this.bandState, bands);
        // Bin 0 is the DC offset, so the bass is the mean of the bins after it.
        const last = Math.min(this.bassBins, spectrum.length - 1);
        let sum = 0;
        for (let i = 1; i <= last; i++) sum += spectrum[i];
        levels.bass = last > 0 ? sum / (last * 255) : 0;
        levels.mid = bands.mids;
        levels.high = bands.highs;
        return levels;
    }
}
