// The tunables of the shared reactions: one place, read by every visualizer that uses them (bass-ink and the focused
// cubes), so retuning a value here changes them all on purpose. Nothing here is about how a visualizer draws. All times
// are scene-clock seconds.

export const reactionConfig = {
    energy: {
        // Fast follower: long enough to ignore a single kick, short enough to notice a build within a bar or two.
        fastTauSeconds: 0.4,
        // Slow follower: the "recent past" the fast one is compared with, a few bars of music.
        slowTauSeconds: 8,
        // Below this RMS the slow envelope is treated as silence, so a quiet gap does not turn into a huge ratio.
        silenceFloor: 0.005,
        // After the fast envelope has stayed under the silence floor this long, the tracker forgets its history: the slow
        // envelope has decayed by then, and music resuming would read as a surge or drop.
        reseedSilenceSeconds: 3,
        // The envelopes follow the bass below this frequency: a DJ builds tension by pulling the bass out and drops by
        // bringing it back, which shows far more clearly in the bass than in the full-band loudness. Same cutoff as
        // the debug harness's bassRaw column, so recordings can be replayed against these rules.
        bassCutoffHz: 120,
    },
    // How the dominant pitch class is followed (dominantPitch.ts).
    pitch: {
        // Pitch classes drift between notes; 3 s of smoothing keeps the palette from following single notes.
        smoothingTauSeconds: 3,
        // A challenger must beat the current class by this much (chroma is 0..1) ...
        hysteresisMargin: 0.08,
        // ... continuously for this long before the palette's pitch class changes.
        dwellSeconds: 4,
        // Below this smoothed strength there is no tonal content to follow (noise, silence).
        minEnergy: 0.05,
    },
    director: {
        // Bass at 1.6x its recent level, held, reads as a build. Set high because the bass staying up after a drop
        // also runs above its recent level for a while, and that is not a build. With a kick on top the same rise is
        // a surge drop (surgeRatio below), so in practice this path is the kickless riser.
        buildEnterRatio: 1.6,
        // The cue must hold this long without a break, so a loud bar or one missing kick is not a build.
        buildEnterSeconds: 2,
        // Novelty only confirms a build early; without it the cue must hold twice as long.
        noveltyConfirm: 0.5,
        // Kick onset below this (while there is sound) means a breakdown or riser.
        kickAbsentLevel: 0.15,
        // The energy fed in is the bass. Bass this far below its recent level means the DJ pulled it out (a breakdown
        // or the classic one-bar cut before a drop); held this long it is a build on its own, without novelty, because
        // novelty needs half a minute of history and lags the cut by seconds.
        dipRatio: 0.7,
        dipSeconds: 1,
        // A softer cut, held longer, is a breakdown where the DJ only thins the bass out for a phrase.
        softDipRatio: 0.85,
        softDipSeconds: 3,
        // No build or drop is read until there has been sound for this long: the slow envelope needs time to learn
        // the level, and a track fading in would otherwise look like a huge surge.
        warmupSeconds: 6,
        // Silence this long (the energy tracker reseeds at the same point) restarts the warm-up for the music after it.
        restartSilenceSeconds: 3,
        // A drop out of a quiet intro has no cut before it: the bass simply arrives at twice its level or more and
        // stays. Held this long it is a drop on its own, which also keeps one loud hit from counting.
        surgeRatio: 1.6,
        surgeSeconds: 1,
        // Energy floor for the breakdown cue, in line with the energy tracker's silence floor.
        silenceFloor: 0.005,
        // Tension climbs from 0 to 1 over this time during a build.
        buildRampSeconds: 12,
        // Extra tension per unit of ratio above 1, so louder builds tighten faster.
        buildRatioPush: 0.15,
        // A build with no drop for this long is given up.
        buildMaxSeconds: 40,
        // The drop needs the bass back well above its recent level and a real kick on the same frame. Tuned on the
        // local reference clips: after a cut the bass is back above its recent level within a few frames of the drop.
        dropRatio: 1.05,
        dropKickLevel: 0.4,
        // The drop must also rise this far above the lowest ratio of its build, so a loud build (already above
        // dropRatio) does not drop on the frame it starts, while the bass coming back after a cut easily does.
        dropRise: 0.4,
        // How long the drop phase lasts before the afterglow settles things.
        dropHoldSeconds: 1.5,
        // No new build can start during the afterglow, so one drop is not followed by an instant re-build.
        afterglowSeconds: 6,
        // Tension falls fast after a drop and slowly after an abandoned build.
        tensionFallAfterDropSeconds: 1,
        tensionFallAfterAbandonSeconds: 3,
        // Fixed length so a transition looks the same in every genre.
        transitionSeconds: 2,
        // A song change and a drop this close together are one event and share one transition.
        coalesceSeconds: 3,
        // Seed of the deterministic formation choice, so a given set of events always picks the same shapes.
        formationSeed: 7,
    },
    // The kill switch of the section phase (warm-up, build-up, peak, cool-down) scaling the core's pulse. Off, the phase
    // scale is 1 and the core always pulses to its full size.
    sectionPhase: { enabled: true },
    // How big the core's pulse (corePulse below) may get, by where the set is: the scene multiplies the pulse by this
    // scale in both looks. The shell keeps its own tuned swell.
    bounce: {
        // The pulse's size per section phase (warm-up, build-up, peak, cool-down): a set breathes small at the start and
        // end and hits full at the peak, so the same beat reads bigger in a drop than in an intro.
        phaseScale: [0.5, 0.75, 1, 0.5] as readonly number[],
        // The scale glides toward its phase's value with this time constant, so a phase change is a swell of the
        // core's size over a few seconds and never a step (the tracker's phase can change within one frame).
        phaseGlideSeconds: 1.5,
    },
    // The core's pulse on high-band hits (hats, claps) and sweeps, gated by loudness (corePulse.ts).
    corePulse: {
        // A hit needs the high-band onset strength (0..1, raised to a new peak on every onset) to be at least this, so
        // faint flutter in the high band never pulses the core.
        hitThreshold: 0.35,
        // The onset strength must also have risen by more than this since the last frame. Rapid hats may never fall back
        // under the threshold between hits, so a rise, not a re-arm below the threshold, tells hits apart.
        riseEpsilon: 0.02,
        // A hit drives the pulse to 1 in this long; the reduced-motion attack is slower so the flash is gentler.
        attackSeconds: 0.06,
        reducedAttackSeconds: 0.15,
        // Time constant of the exponential fall after a hit. Short enough that 8 hits per second each read separately.
        decaySeconds: 0.18,
        // How much of the bass swell the core follows loosely, so the core keeps breathing with the bass between hits.
        followWeight: 0.35,
        // The high level must rise this far above its own slow baseline before it counts as a sweep, so steady hats and
        // small level wobble lift nothing.
        sweepFloor: 0.08,
        // Further excess over the floor at which the sweep lift reaches 1 (a smoothstep between floor and floor + range).
        sweepRange: 0.15,
        // Time constant of the baseline the high level is compared with; slow, so a sweep lasting a second or more
        // stays above it while the level drifting between sections does not.
        sweepBaselineSeconds: 1.5,
        // Time constant smoothing the lift, so it rises and falls without snapping.
        sweepSmoothSeconds: 0.25,
        // The loudness gate reads EnergyTracker.fast (analyser RMS). Silence is under its silenceFloor of 0.005 and
        // ordinary music is well over 0.03, so the gate opens above 0.02 and closes under 0.01: a margin over the
        // silence floor, with a gap between the two so a level hovering near one number does not flicker.
        gateOn: 0.02,
        gateOff: 0.01,
        // The level must stay under gateOff this long before the gate closes, so the gap between two beats is not a pause.
        gateHoldSeconds: 0.35,
        // Reduced motion scales the whole output by this, so the core pulses less.
        reducedAmplitude: 0.6,
    },
    // The swell that sizes the cloud (swellFromBump). The glow, the Focused ripple and the spray still read the gate's
    // own bump, so these tunables move only the cloud's size.
    swell: {
        // The swell has its own bump envelope (createSwellBump). The gate's margin of 1.15 and gain of 1.5 are for
        // a loud bass: a soft bassline's fast level hardly clears that over its slow one, so the cloud stayed still. A
        // margin of 1.02 lets a rise of a couple of percent of the fast level over the slow one start a pulse (and keeps a
        // steady bass's own wobble from doing so), and the gain makes a small rise a large one: a soft bassline whose
        // notes lift its level by a third swings the swell by about 0.42.
        bumpMargin: 1.02,
        bumpGain: 4,
        // The swell is weighted by BassFrame.presence (the bass's share of the music, 1 at its usual share), with a
        // smooth step between these two. Below the lower one the swell is exactly 0, so silence and mids alone leave the
        // cloud at rest; the upper one is under the share a muted bass has, so it counts as really there.
        presenceLo: 0.06,
        presenceHi: 0.22,
        // Share of the swell a pulse of any size gives once the bass is there, so a soft note is a confident bounce and
        // not a twitch; the bump supplies the rest.
        floor: 0.1,
        // Exponent on the bump, below 1 so a mid-sized pulse already reaches most of the swell.
        curve: 0.8,
    },
    // The bands the section energy and the high-band pulse read their absolute levels from (readBandLevels).
    bands: {
        // The three bands the level is read from, in Hz. They equal the defaults of the trio visualizer's band controls
        // (a spec checks it), so "bass, mids and highs" mean the same thing in both.
        edges: { bassLow: 25, bassHigh: 140, midsHigh: 4000, highsHigh: 16000 },
        // Log-spaced samples per band. Few are enough: the level is a mean, not a picture, and it is read every frame.
        columns: 32,
    },
};

export type EnergyConfig = typeof reactionConfig.energy;
export type PitchConfig = typeof reactionConfig.pitch;
export type DirectorConfig = typeof reactionConfig.director;
export type CorePulseConfig = typeof reactionConfig.corePulse;
