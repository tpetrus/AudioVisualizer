// Tunables of the aurora's song energy, tempo, section phase and drift (auroraDrift.ts). Bass ink's aurora and
// spinning vortex's travel both move at that drift, so the values live here rather than in either visualizer.

// The energy curve shared by the intensity and the drift speed: energy^0.8 lifts the low and middle of the range a
// little, so a moderately loud passage already looks lively and only silence stays near rest.
export const AURORA_ENERGY_CURVE = 0.8;

// Weights of the mid and high bands in the energy that drives the intensity. Mids carry most of the music's body, the
// highs add shimmer; the bass is deliberately absent so the ink keeps it to itself.
export const AURORA_MID_WEIGHT = 0.6;
export const AURORA_HIGH_WEIGHT = 0.4;

// Song energy (auroraDrift.ts). The mid and high levels are absolute (the analyser's band means, 0..1), averaged with a
// slow one-pole: it rises over this many seconds and falls over the next, so a phrase or a section moves it and a
// single beat or note does not.
export const AURORA_ENERGY_RISE_SECONDS = 3;
export const AURORA_ENERGY_FALL_SECONDS = 5;
// Below this weighted level the music is treated as silence or noise and the energy is 0, so a gap between songs (or a
// faint hiss) never reads as a song.
export const AURORA_ENERGY_NOISE_FLOOR = 0.03;
// The loudest weighted level seen, kept as a very slow reference: it jumps up at once and falls over this many seconds.
// The energy is the level between the noise floor and that reference, so a quiet song and a loud one both span the
// range over a long stretch, yet within a song a loud chorus sits well above a quiet verse.
export const AURORA_ENERGY_REFERENCE_SECONDS = 90;
// The reference never falls below this level (about a typical quiet song's level), so a gap or a very quiet passage is
// never stretched upward into a lively one.
export const AURORA_ENERGY_REFERENCE_FLOOR = 0.25;

// Tempo (auroraDrift.ts): the BPM range that maps onto tempoRate 0..1. Slower than the low end reads as 0, faster than
// the high end as 1.
export const AURORA_TEMPO_SLOW_BPM = 70;
export const AURORA_TEMPO_FAST_BPM = 150;
// The tracker's tempo confidence needed before the BPM is believed. Below it the last confident tempo is held, so a
// wobbling lock or a gap does not swing the drift speed.
export const AURORA_TEMPO_MIN_CONFIDENCE = 0.4;
// Seconds the tempo rate takes to settle on a new tempo, so a tempo change speeds the drift up gradually. It starts at
// 0.5 (a middle tempo) until the first confident reading.
export const AURORA_TEMPO_SECONDS = 4;
export const AURORA_TEMPO_START = 0.5;

// Drift: how fast the curtain's pattern flows along itself, in cycles per second (one cycle is a whole number of pattern
// periods, so the wrap is seamless). IDLE is the slow drift of a quiet passage or a gap: above 0, so the aurora never
// fully stops (about 1 min per cycle). MAX is the drift at full energy (about 6 s per cycle).
export const AURORA_DRIFT_IDLE = 0.016;
export const AURORA_DRIFT_MAX = 0.16;
// The tempo's share of the drift speed: a slow tempo multiplies the rate by the first, a fast one by the second.
export const AURORA_DRIFT_TEMPO_SLOW = 0.8;
export const AURORA_DRIFT_TEMPO_FAST = 1.25;

// Section phase (plan bass-ink-set-energy, C4). The rhythm tracker's section phase (0 warm-up, 1 build-up, 2 peak,
// 3 cool-down) steers the aurora's overall level and drift speed, so a set's arc shows even when the mid and high bands
// say little (a bass-cut build is quiet in the mids yet is rising). Each phase has a target level, 0..1.
// Warm-up and cool-down sit low because the room is not at full energy yet or is emptying; build-up is the middle, and
// a peak is the full level.
export const AURORA_PHASE_TARGETS: readonly [number, number, number, number] = [0.15, 0.55, 1, 0.2];
// The phase blend is a one-pole of this many seconds on both the target and the weight: about 3.6 s to 95% and 5.5 s
// to 99%, so a phase change reads as a swell (not a jump) and is done well inside the 6 s the plan allows.
export const AURORA_PHASE_SECONDS = 1.2;
// How much the phase target outweighs the band-driven level while a phase is known. Below 1 so the music's own
// mids and highs still show through.
export const AURORA_PHASE_WEIGHT = 0.7;
// The drift-speed multiplier at phase target 0 and at 1: slow in a warm-up or cool-down, fastest at a peak.
export const AURORA_PHASE_SPEED_SLOW = 0.6;
export const AURORA_PHASE_SPEED_FAST = 1.5;
// Off the peak (warm-up, build-up and cool-down) the drift runs at this share of the speed above, so the aurora crawls
// while the set is not at its peak and the speed-up into a drop is a real release (user request: half as fast off peak).
// The share rises to 1 between the build-up target and the peak target, so it glides with the phase and a peak is
// unchanged; it acts only as far as a phase is known (the phase weight), so with no phase nothing changes.
export const AURORA_OFF_PEAK_SPEED = 0.5;
