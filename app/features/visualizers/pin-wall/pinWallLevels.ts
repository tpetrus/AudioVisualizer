import type { AnalyserSettings } from '~/features/audio/types';
import {
    createBandLevelState,
    readBandLevels,
    type BandLevels,
    type BandLevelState,
} from '~/features/visualizers/shared/bandLevels';

// The analyser node the page asks the engine for: the Web Audio defaults the section energy tracker was tuned on
// (bass ink's and spinning vortex's), declared explicitly so another visualizer's node can never move these levels.
export const PIN_WALL_ANALYSER: AnalyserSettings = {
    fftSize: 2048,
    smoothingTimeConstant: 0.8,
    minDecibels: -100,
    maxDecibels: -30,
};

// Where the bass level reads the spectrum up to, and the log bands the mid and high levels use: bass ink's values, as
// the tracker's thresholds were tuned against levels read exactly this way.
export const PIN_WALL_BASS_CUTOFF_HZ = 120;
export const PIN_WALL_BAND_COLUMNS = 32;
export const PIN_WALL_BAND_EDGES = { bassLow: 25, bassHigh: 140, midsHigh: 4000, highsHigh: 16000 } as const;

// The analyser's absolute levels, 0..1 each. The byte scale is linear in dB, so a gain change is an offset.
export interface PinWallLevels {
    bass: number;
    mid: number;
    high: number;
}

// Mean 0..1 level of the bins from 1 up to the bass cutoff of a byte spectrum. Bin 0 is the DC offset.
export function bassLevelOf(spectrum: Uint8Array, binHz: number): number {
    const count = binHz > 0 ? Math.max(1, Math.floor(PIN_WALL_BASS_CUTOFF_HZ / binHz)) : 0;
    const last = Math.min(count, spectrum.length - 1);
    if (last < 1) return 0;
    let sum = 0;
    for (let i = 1; i <= last; i++) sum += spectrum[i];
    return sum / (last * 255);
}

// Reads the levels of whichever analyser it is handed. The spectrum buffer is rebuilt only when the analyser (or its
// size) changes, so a frame allocates nothing.
export class PinWallLevelReader {
    private readonly levels: PinWallLevels = { bass: 0, mid: 0, high: 0 };
    private readonly bands: BandLevels = { bass: 0, mids: 0, highs: 0, combined: 0 };
    private readonly state: BandLevelState = createBandLevelState(PIN_WALL_BAND_COLUMNS);
    private spectrum = new Uint8Array(0);

    // This frame's levels (one reused object), or undefined without an analyser.
    read(analyser: AnalyserNode | undefined): Readonly<PinWallLevels> | undefined {
        if (!analyser) return undefined;
        if (this.spectrum.length !== analyser.frequencyBinCount) {
            this.spectrum = new Uint8Array(analyser.frequencyBinCount);
        }
        analyser.getByteFrequencyData(this.spectrum as Uint8Array<ArrayBuffer>);
        const binHz = analyser.context.sampleRate / analyser.fftSize;
        readBandLevels(this.spectrum, binHz, PIN_WALL_BAND_EDGES, this.state, this.bands);
        this.levels.bass = bassLevelOf(this.spectrum, binHz);
        this.levels.mid = this.bands.mids;
        this.levels.high = this.bands.highs;
        return this.levels;
    }
}
