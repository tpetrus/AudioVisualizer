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
    // Narrow enough that a moderate hit in a steady pattern (an unaccented kick, measured with debug:viz on drums-128)
    // still reads as a clear hit rather than half of one.
    span: 0.3,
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
    releaseTau: 0.4,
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

// Descriptors (lead, percussive, brightness), computed once per analyser hop.

// Hops of spectrum kept for the harmonic median, and the time window the median runs over. A window in seconds, not in
// frames, so the result does not depend on the render rate. The capacity is 24 hops, which covers about 128 ms at
// 192 kHz (hops of 1024 samples), the highest rate in use, so there the window is cut to the newest 24 hops; at 48 kHz
// 24 hops are about 512 ms and the whole 200 ms window fits.
export const DESCRIPTOR_HISTORY_HOPS = 24;
export const HARMONIC_WINDOW_SECONDS = 0.2;
// Fewer hops than this in the window cannot tell a steady partial from a hit: the percussive value then comes from the
// hub's onsets instead.
export const HARMONIC_MIN_HOPS = 3;

// The band the lead is looked for in, and the range the centroid is normalized over (on a log scale).
export const LEAD_MIN_HZ = 300;
export const LEAD_MAX_HZ = 4000;
export const BRIGHTNESS_MIN_HZ = 200;
export const BRIGHTNESS_MAX_HZ = 8000;

// A hop's mean power per bin, in dB, below which the descriptors read 0 (room hiss, silence) and above which, by
// LEVEL_SPAN_DB, they count in full. Music read from the analyser sits well above the floor.
export const LEVEL_FLOOR_DB = -90;
export const LEVEL_SPAN_DB = 20;

// Added to every power before the flatness's logarithm, so empty bins do not send the geometric mean to 0.
export const FLATNESS_EPSILON = 1e-14;

// Time constants, in seconds, of the descriptors' followers. The lead is held for a while after the tone stops; the
// percussive value follows hits quickly and falls slower; brightness is a slow shaping value.
export const LEAD_RISE_TAU = 0.1;
export const LEAD_FALL_TAU = 0.4;
export const PERCUSSIVE_RISE_TAU = 0.03;
export const PERCUSSIVE_FALL_TAU = 0.15;
export const BRIGHTNESS_TAU = 0.15;

// Hops kept, with their descriptors, for the read at the hub's render time (about a second at 48 kHz).
export const DESCRIPTOR_RING_HOPS = 96;

// The percussive fallback needs this much mean band energy to say anything: below it the hub is at rest.
export const FALLBACK_MIN_BAND_ENERGY = 0.02;

// The dominant layer. Each candidate's score is its layer value smoothed with a fast rise and a slow fall (a drum hit is
// a flash, so its score is a rate of hits, not a spike). The dominant layer changes only when another candidate leads
// the current one by DOMINANT_MARGIN, or the current one is under the floor, and that has held for DOMINANT_HOLD_SECONDS;
// it also stays at least that long once chosen. With every score under DOMINANT_FLOOR nothing is dominant.
export const DOMINANT_RISE_TAU = 0.12;
export const DOMINANT_FALL_TAU = 0.5;
export const DOMINANT_FLOOR = 0.12;
export const DOMINANT_MARGIN = 0.12;
export const DOMINANT_HOLD_SECONDS = 0.5;
