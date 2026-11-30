// Constants of the hub layer reader. They live here and not in hubConfig.ts or rhythmConfig.ts because only the layers
// read them.

// How one salience gate follows its input. A gate keeps a slow running mean and mean absolute deviation of the input
// and opens only when the input clears `mean + k * deviation + floor`.
export interface SalienceGateConfig {
    // Time constants, in seconds, of the running mean and of the running deviation. Long, so a layer that has been busy
    // for a while stops standing out and only a change shows.
    meanTau: number;
    deviationTau: number;
    // How many deviations above the mean the input must be.
    k: number;
    // Added to the threshold: input differences smaller than this are noise, however still the history was.
    floor: number;
    // How far above the threshold (in input units) the output reaches 1.
    span: number;
    // Time constants of the rise (fast) and the fall (slow) of the output.
    attackTau: number;
    releaseTau: number;
}

// The layers that go through a gate.
export type GatedLayer = 'bassline' | 'kick' | 'snare' | 'hats' | 'low' | 'mid' | 'high' | 'lead';

// The largest step, in seconds, a gate integrates. A frame that arrives after a stall (a hidden tab, a debugger) would
// otherwise move the mean and the output by far more than one frame's worth.
export const SALIENCE_GATE_MAX_DT = 0.1;

// An output below this reads exactly 0, so "at rest" is a true 0 and not a long tail.
export const SALIENCE_GATE_REST = 0.005;

// Band layers follow the hub's 0..1 band levels, which are already scaled to each band's recent loudest, so a sustained
// note sits at one level and stops standing out after a few seconds; a new note or a hit rises above it.
const BAND_GATE: SalienceGateConfig = {
    meanTau: 2.5,
    deviationTau: 2.5,
    k: 1.5,
    floor: 0.08,
    span: 0.35,
    attackTau: 0.012,
    releaseTau: 0.3,
};

// Onset layers follow a decayed onset strength. A steady drum pattern is the signal itself, so the deviation weighs
// less than for a band: otherwise a regular kick would hide itself.
const ONSET_GATE: SalienceGateConfig = {
    meanTau: 4,
    deviationTau: 4,
    k: 0.5,
    floor: 0.05,
    span: 0.4,
    attackTau: 0.008,
    releaseTau: 0.16,
};

// The lead follows a slow, already-smoothed value, and a held lead is what it should show for long: its mean is slow.
const LEAD_GATE: SalienceGateConfig = {
    meanTau: 8,
    deviationTau: 8,
    k: 1,
    floor: 0.06,
    span: 0.3,
    attackTau: 0.05,
    releaseTau: 0.6,
};

export const LAYER_GATES: Readonly<Record<GatedLayer, SalienceGateConfig>> = {
    bassline: BAND_GATE,
    kick: ONSET_GATE,
    snare: ONSET_GATE,
    hats: ONSET_GATE,
    low: BAND_GATE,
    mid: BAND_GATE,
    high: BAND_GATE,
    lead: LEAD_GATE,
};

// The decay, in seconds, of an onset's strength with its age: the onset layers show a hit as a quick flash that falls
// as the hit gets older.
export const ONSET_DECAY_TAU = 0.12;

// The largest forward step of the hub's time the reader integrates, in seconds. A bigger step (or any step back) is a
// seek, a stall or a new source: the gates restart.
export const LAYER_MAX_STEP_SECONDS = 0.25;

// The layer analyser: the window, and the hop in samples of audio time after which the next one is taken.
export const LAYER_FFT_SIZE = 2048;
export const LAYER_HOP_SAMPLES = LAYER_FFT_SIZE / 2;
