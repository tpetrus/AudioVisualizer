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
// The intensity at calm 0 (a busy groove) and at calm 1, before the mid and high breathing is added.
export const AURORA_BUSY_FLOOR = 0.3;
export const AURORA_CALM_LEVEL = 0.95;
// How far the normalized mid and high energy swings the intensity around the calm mix (energy 0.5 adds nothing).
export const AURORA_BREATHE = 0.25;
// Share of the curtain's height taken from the smoothed mid band; the rest comes from calm, so a calm passage shows
// more sky.
export const AURORA_HEIGHT_MID_SHARE = 0.35;

// Weights of the mid and high bands in the energy that drives the intensity. Mids carry most of the music's body, the
// highs add shimmer; the bass is deliberately absent so the ink keeps it to itself.
export const AURORA_MID_WEIGHT = 0.6;
export const AURORA_HIGH_WEIGHT = 0.4;

// The energy is divided by a slow peak so a quiet source and a loud one both move the curtain. The peak falls with this
// time constant after a loud passage, so a quiet one regains its range within a minute or so.
export const AURORA_PEAK_DECAY_SECONDS = 20;
// The peak never falls below this, so near-silence (noise, a faint hiss) is not stretched into a full-scale swell and
// stays close to rest.
export const AURORA_PEAK_FLOOR = 0.2;

// Time constants of the asymmetric one-pole follower of the normalized energy: a swell builds in about a second and
// fades more slowly, which reads as light settling rather than a strobe.
export const AURORA_RISE_SECONDS = 0.8;
export const AURORA_FALL_SECONDS = 2;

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
