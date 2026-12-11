// Contract C4 of docs/plans/bass-isolation-r3: the constants of the bass analysis. Provisional until S8. Every constant
// is declared on one line so `--set NAME=VALUE` can override it in the scorecard (scripts/scorecard/setOverrides.ts
// bundles this file with the override applied, as it does rhythmConfig.ts).

// ---- BassPresence (S5) ----
// How much of the music the bass is, 0..1: the low end's level over a partial power of the loudness above it, mapped by a
// long-term reference. The hub's bands are each scaled by their own running peak, so a quiet bass fills its range and a
// loud pad or riser moves it just as much; this share does not depend on those scalings.

// The first this many of HUB_BANDS are the low end (sub, kick and bass: 20 to 300 Hz), the rest the upper bands. The bass
// band (130 to 300 Hz) belongs to the low end because a bass note's first harmonics sit there; the kick's fundamental and
// the sub are below it. Both sides use their loudest band, as hubLowEnd does, because a kick sits in one band.
export const BASS_PRESENCE_LOW_BAND_COUNT = 3;
// Time constant, in seconds, of the low end's follower (short, so a kick registers within a few frames, yet long enough that
// the gaps between the beats of a sparse bass do not read as the bass leaving), of the upper bands' loudness (slow, so a hit
// above does not read as the bass falling) and of the reference's fall (long, so the bass of a few seconds ago is still what
// "full" means while the music changes). Both were tuned on tapped real sets (see "Presence retune on tapped real sets" in
// docs/agents/bass-isolation-research.md): at 0.03 s a pulsing bass read as leaving between its notes, and with the weight
// full at 0.5 a 40 s reference keeps the kicks of bassless passages out.
export const BASS_PRESENCE_LOW_TAU_S = 0.1;
export const BASS_PRESENCE_UPPER_TAU_S = 5;
export const BASS_PRESENCE_REFERENCE_TAU_S = 40;
// The power of the upper loudness the low end is divided by. Below 1 on purpose: a full power would make the share
// invariant to every gain (a plus 6 dB on non-bass bands alone would then halve it), a small one keeps most of the low
// end's own level and removes only part of the gain it shares with the rest. 0.15 rather than 0.25 since the 40 s
// reference: at 0.25, 6 dB more on the non-bass bands alone lowered the share by over the 15% AC7 allows.
export const BASS_PRESENCE_EXPONENT = 0.15;
// Floors that keep silence and a room's hiss from being stretched to 1, in the units of the linear-ish power
// (expm1(energy) squared; 0.011 is HUB_MIN_PEAK's 0.1) and of the strength. A low end under the first reads 0.
export const BASS_PRESENCE_SILENCE_POWER = 0.0025;
export const BASS_PRESENCE_UPPER_FLOOR = 0.011;
export const BASS_PRESENCE_REFERENCE_FLOOR = 0.01;
// The presence at which a consumer's weight reaches 1 (below it the weight falls linearly to 0): the share a reaction
// needs before the bass counts as really there. A real bass is rarely at its own peak: a pulsing or decaying bass sits at
// about half of its reference for most of the time it is audible.
export const BASS_PRESENCE_FULL = 0.5;
// Time constant, in seconds, of the follower the bassline layer weights by: a bass note is held for a good part of a second,
// a kick is over in about 0.1 s, so the presence averaged over this long stays high under a bassline and low under drums
// alone, where the fast presence would read the same at both.
export const BASS_PRESENCE_SUSTAIN_TAU_S = 1;
// The largest step, in seconds, the followers integrate; a longer one is a stall or a seek.
export const BASS_PRESENCE_MAX_STEP_S = 0.25;

// ---- Stretch flags (all off; the stretch modules live in stretch/ and are not part of the core) ----
export const PREDICTED_KICK_ENABLED = false;
export const SECTION_ENABLED = false;
export const BEAT_FEED_ENABLED = false;

// ---- BassTracker (S8a) ----
// The tracker's own analysis of the low band, from the audio itself rather than from the hub's 10 ms band frames. Every
// constant is on one line so `--set NAME=VALUE` can override it in the scorecard.

// The low band: a 4th-order low pass at BASS_LOW_BAND_HZ over the audio, decimated to about BASS_LOW_RATE_HZ.
export const BASS_LOW_BAND_HZ = 300;
export const BASS_LOW_RATE_HZ = 2000;
// Kick: a normalized matched filter of a fixed kick shape (a sine sweeping from BASS_KICK_SWEEP_FROM_HZ to the _TO_ value
// under the two decays), one correlation per low-rate sample. The shape is fixed on purpose: a template that learned the
// track's own kick swung from 13% to 88% recall on one clip for a 0.05 change of its threshold (see "BassTracker (S8a)" in
// docs/agents/bass-isolation-research.md). A local maximum of the correlation at or above the threshold, with enough level
// against the running peak, is a kick.
export const BASS_KICK_LENGTH_S = 0.035;
export const BASS_KICK_THRESHOLD = 0.55;
export const BASS_KICK_SWEEP_FROM_HZ = 120;
export const BASS_KICK_SWEEP_TO_HZ = 55;
export const BASS_KICK_SWEEP_TAU_S = 0.02;
export const BASS_KICK_DECAY_TAU_S = 0.035;
// The least time between two kicks. Most extra kicks came 100 to 250 ms after a real one: the matcher firing again on
// the kick's own ringing or on a bass note right behind it. 0.15 s kept every real kick of the tuning mixes and the tapped
// clips and cut a third of the extra ones; 0.2 s and more began to drop real kicks.
export const BASS_KICK_REFRACTORY_S = 0.15;
// A window quieter than this share of the running RMS peak (which falls back with BASS_PEAK_TAU_S) is not a kick.
export const BASS_KICK_LEVEL_FLOOR = 0.1;
export const BASS_PEAK_TAU_S = 8;
// A kick is dropped when the presence's weight (presenceWeight) at the moment it is reported is under this.
export const BASS_GATE_MIN_WEIGHT = 0.25;
// kickStrength jumps to at least BASS_KICK_STRENGTH_FLOOR on a kick (so every detected kick is visible to a reader) and
// falls back with this time constant.
export const BASS_KICK_STRENGTH_FLOOR = 0.6;
export const BASS_KICK_STRENGTH_TAU_S = 0.12;
// Bass envelope: the harmonic part of the low band's short spectrum (the hub's causal median split on a Hann-windowed
// window of this many low-rate samples, a median over this many frames), followed fast and read against its running peak.
export const BASS_HPSS_WINDOW = 128;
export const BASS_HPSS_MEDIAN_FRAMES = 17;
export const BASS_HPSS_MIN_FRAMES = 5;
export const BASS_ENV_ATTACK_S = 0.02;
export const BASS_ENV_RELEASE_S = 0.06;
// After a start or a reset the bass level eases in over this long, while its running peak learns how loud the bass is.
export const BASS_ENV_WARMUP_S = 0.5;
// The kick hold (bassKickHold.ts), chosen on the tuning mixes: how long after a kick the bass level may not rise above what
// was heard between kicks, the release of that between-kicks level, the rise after falling that is a new note, and how long
// the level must hold at what share of its peak to be a held note.
export const BASS_ENV_KICK_HOLD_S = 0.45;
export const BASS_ENV_BETWEEN_RELEASE_S = 0.6;
export const BASS_ENV_NOTE_RISE = 0.05;
export const BASS_ENV_SUSTAIN_S = 0.1;
export const BASS_ENV_SUSTAIN_SHARE = 0.95;
