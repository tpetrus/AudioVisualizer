// Tunables of the aurora's mapping (auroraMapping.ts). The aurora is a slow, dim curtain behind the ink, so every
// time constant here is long: it should drift and swell with the music's mids and highs, never flash with a beat.

// The intensity with no music. The curtain is never fully dark, so switching the aurora on shows something at once
// and a quiet passage does not make it vanish.
export const AURORA_REST_INTENSITY = 0.25;
// Calm (revisions D12 and D12b). The hub layers' percussive balance (0..1) is averaged with a symmetric one-pole of this
// many seconds, so a single hit or a short fill barely moves it. It replaced the kick plus snare onset rate, which read
// beatless.wav as busier than a drum track because the onset kinds fire on any sharp level change.
export const AURORA_PERCUSSIVE_SECONDS = 2.5;
// The edges of the smoothstep from the averaged percussive balance to busy. Measured with debug:viz (contracts.md,
// D12b): beatless.wav averages about 0.34 and every drum track 0.58 to 0.78, so below 0.4 is fully calm and above 0.6
// fully busy.
export const AURORA_CALM_PERCUSSIVE = 0.4;
export const AURORA_BUSY_PERCUSSIVE = 0.6;
// Time constants of the calm follower. It falls quickly when drums arrive (about a bar or two) so the ink takes over,
// and rises slowly when they stop so a break of a bar or two does not bring the aurora back and forth.
export const AURORA_CALM_FALL_SECONDS = 1.2;
export const AURORA_CALM_RISE_SECONDS = 5;
// The intensity the song's energy reaches at its fullest. Energy raises the intensity from AURORA_REST_INTENSITY (dim,
// never off) toward this; the shader's luminance caps still bound what is drawn, so a loud section is brighter than a
// quiet one without ever reaching the bloom threshold.
export const AURORA_FULL_INTENSITY = 0.95;
// The energy curve shared by the intensity and the drift speed: energy^0.8 lifts the low and middle of the range a
// little, so a moderately loud passage already looks lively and only silence stays near rest.
export const AURORA_ENERGY_CURVE = 0.8;
// Share of the curtain's height taken from the smoothed mid band; the rest comes from calm, so a calm passage shows
// more sky.
export const AURORA_HEIGHT_MID_SHARE = 0.35;

// Weights of the mid and high bands in the energy that drives the intensity. Mids carry most of the music's body, the
// highs add shimmer; the bass is deliberately absent so the ink keeps it to itself.
export const AURORA_MID_WEIGHT = 0.6;
export const AURORA_HIGH_WEIGHT = 0.4;

// Song energy (auroraDrive.ts). The mid and high levels are absolute (the analyser's band means, 0..1), averaged with a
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

// Tempo (auroraDrive.ts): the BPM range that maps onto tempoRate 0..1. Slower than the low end reads as 0, faster than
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

// Smoothing of the mid band (curtain height) and the high band (ripple), in seconds. Short enough to follow a
// phrase, long enough that single notes do not bounce the curtain.
export const AURORA_HEIGHT_SECONDS = 0.6;
export const AURORA_RIPPLE_SECONDS = 0.5;

// Seconds for one sway cycle while the tracker has no bar position: slow enough to read as drifting air.
export const AURORA_FREE_SWAY_SECONDS = 8;
// While the bar phase is known, one sway cycle lasts this many bars, so a sway is long enough to stay calm at fast
// tempos and still lines up with the music's structure.
export const AURORA_SWAY_BARS_PER_CYCLE = 2;
// The fastest the sway may advance or retreat toward the bar-phase target, in cycles per second. It is above the
// steady rate at any plausible tempo (a bar per 1.5 s is 0.33 cycles/s), so the sway keeps up, yet a relock or a phase
// jump is walked off over a fraction of a second instead of snapping.
export const AURORA_SWAY_MAX_RATE = 0.5;

// The hue drift, in turns, reached at the extremes of the spectral tilt: a few degrees at most, so the palette's own
// hue stays recognizable.
export const AURORA_HUE_RANGE = 0.03;
// The tilt is smoothed over many seconds, so the hue follows a song's timbre and not its notes.
export const AURORA_HUE_SECONDS = 12;

// Seconds the tints take to cross-fade after a section change, and how much of the lift above rest is given up at the
// start of it (1 would dip fully to rest). The dip hides the moment the palette changes under the curtain.
export const AURORA_SECTION_FADE_SECONDS = 2;
export const AURORA_SECTION_DIP = 0.7;

// Luminance caps of the shader's summed colour. Bloom (bass-ink's post threshold, 0.55 in the standard look and 0.7 in
// the enhanced look) must never catch the aurora, or it would glow like the ink; these stay at least 0.15 below the
// thresholds, the enhanced one after the enhanced grade's contrast and saturation lift (see the spec).
export const AURORA_CAP_STANDARD = 0.3;
export const AURORA_CAP_ENHANCED = 0.38;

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
