// Every tunable of the Bass Ink visualizer in one place, so tuning never means hunting through modules. All times are
// scene-clock seconds. The values are starting points chosen from the design; tuning happens against real tracks.

export const bassInkConfig = {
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
    motion: {
        // Lock only when the tempo is trusted, and release at a lower value so the lock does not chatter.
        enterConfidence: 0.6,
        exitConfidence: 0.4,
        // Blending between free and locked motion takes this long, so a lock change never looks like a cut.
        weightEaseSeconds: 1.5,
        // One breath every 4 s when no tempo is known.
        freeBreathingSeconds: 4,
        // How strongly a locked clock is pulled toward the real bar position (per second, times the phase error).
        correctionRate: 1.5,
        // The pull never changes the phase step by more than this fraction of the base step, so it cannot stall or jump.
        maxCorrectionFraction: 0.5,
        // The beat punch reaches its peak this far into the beat (a fraction of it): fast enough to read as the hit,
        // slow enough that it never snaps ...
        punchAttack: 0.06,
        // ... and decays at this rate per beat, so it is mostly gone by the next eighth note.
        punchDecay: 5,
    },
    chroma: {
        // Pitch classes drift between notes; 3 s of smoothing keeps the palette from following single notes.
        smoothingTauSeconds: 3,
        // A challenger must beat the current class by this much (chroma is 0..1) ...
        hysteresisMargin: 0.08,
        // ... continuously for this long before the palette's pitch class changes.
        dwellSeconds: 4,
        // Below this smoothed strength there is no tonal content to follow (noise, silence).
        minEnergy: 0.05,
        // Palette look: saturated bright core, darker edge shifted along the hue circle.
        coreSaturation: 0.85,
        coreLightness: 0.6,
        edgeSaturation: 0.7,
        edgeLightness: 0.3,
        edgeHueShiftDegrees: 40,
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
    brightness: {
        // Peak of a kick flash at full strength; small so a kick train never washes the screen out.
        kickFlash: 0.35,
        // A drop is the one big flash.
        dropBurst: 1,
        // Tension levels that each give the core one brighter step on the way up a build.
        coreStepTension: [0.25, 0.5, 0.75, 1] as readonly number[],
        // At most this many kick flashes per second, so a fast kick train always leaves one of the governor's three
        // slots free for a drop burst or a core step.
        kickFlashMaxPerSecond: 2,
        // Size of one core step; small, since up to four of them happen over a whole build.
        coreStepGain: 0.3,
        // How fast the level falls back to 0 after a flash.
        decayTauSeconds: 0.35,
    },
    formations: {
        // Inner radius of the sphere shell (the outer one is 1). A thin shell reads as a solid surface at rest instead of
        // a fuzzy ball.
        sphereInnerRadius: 0.85,
        // Lissajous knot: the center line is x = sin(fx t + px), y = sin(fy t + py), z = sin(fz t + pz) with small coprime
        // whole frequencies (3, 2, 5), so it closes on itself and has depth along all three axes. The phases are the
        // ones (searched on a grid) that keep the curve's farthest point from the center closest in, and the radius
        // times that farthest point plus the tube radius stays under 1. The tube is thick so the knot reads as a soft
        // volume rather than a wire.
        knotFreqX: 3,
        knotFreqY: 2,
        knotFreqZ: 5,
        knotPhaseX: 1.2,
        knotPhaseY: 6,
        knotPhaseZ: 0.9,
        // How strongly the curve's distance from the center is evened out: each point is divided by its raw distance
        // from the center raised to this power (formations.ts). 0 is the raw curve, which reaches the cube's corners
        // (about 1.49 of its radius) and leaves a knot too small in the view, and 1 puts every point of the center line
        // on a sphere of radius 1; the tube's thickness is added on top of that.
        knotRoundness: 1,
        knotRadius: 0.82,
        knotTubeRadius: 0.16,
        // Armillary rings: three rings in the three orthogonal planes (the count is fixed by the axes, which is what
        // keeps the shape from being dominated by one axis). Ring radius plus tube radius stays under 1, and the tube
        // is thin so the rings read as crisp hoops at rest.
        armillaryRadius: 0.85,
        armillaryTubeRadius: 0.07,
        // Nested shells: the radii of three concentric skins (inner to outer), far enough apart that they read as
        // separate layers and not as one thick sphere (the sphere's own shell is 0.85 to 1). The outer one, with its thickness, stays under 1.
        shellRadii: [0.42, 0.69, 0.95] as readonly number[],
        // Each skin's radial thickness as a share of its radius, so the skins are soft and not mathematically thin.
        shellThickness: 0.08,
        // Each skin is squashed along y and tipped about x by its own amount, so the three do not read as one ball.
        shellSquash: [1, 0.82, 0.92] as readonly number[],
        shellTilt: [0.5, -0.35, 0.2] as readonly number[],
    },
    // The kill switch of the section phase (warm-up, build-up, peak, cool-down) scaling the standard look's bounce. Off,
    // the phase scale is 1 and the bounce is only the beat-trusted one below.
    sectionPhase: { enabled: true },
    // The bass presence that gates the standard look's shell, smoothed (presenceShaper.ts) so the shape follows the
    // bass without frame-to-frame jitter.
    presenceShaper: {
        // The shell's own gate starts at presenceLo (0.06): under it the shell is at rest anyway, so the shaper treats it
        // as no bass and the trough stays flat at 0.
        floor: 0.06,
        // Fast enough that a bass entry reaches the shell within two or three frames, so the peaks stay on the music.
        attackSeconds: 0.03,
        // About a sixteenth note at 128 bpm: the small dips inside a held bass note are bridged instead of shown.
        holdSeconds: 0.1,
        // The fall after a peak is a smooth curve that reaches a flat 0 about half a second after the bass goes (a beat
        // at 128 bpm), not a ripple and not a tail that drags into the next note.
        releaseSeconds: 0.2,
    },
    // The standard look's beat bounce, given to the core (the inner sphere): a pulse on every tracked beat, the beat
    // phase, and the bass swell blended by the trust weights, scaled by where the set is. The shell keeps the tuned
    // presence-gated swell instead.
    bounce: {
        // The bounce's size per section phase (warm-up, build-up, peak, cool-down): a set breathes small at the start and
        // end and hits full at the peak, so the same beat reads bigger in a drop than in an intro.
        phaseScale: [0.5, 0.75, 1, 0.5] as readonly number[],
        // The scale glides toward its phase's value with this time constant, so a phase change is a swell of the
        // bounce over a few seconds and never a step (the tracker's phase can change within one frame).
        phaseGlideSeconds: 1.5,
        beatPulse: {
            // An eased attack of about three frames, so the core visibly expands on the beat instead of jumping a size in
            // one frame, while its peak still lands well within a beat's first tenth.
            attackSeconds: 0.05,
            // Exponential decay time constant, at most this ...
            decaySeconds: 0.16,
            // ... and at most this share of the beat period, so the core is back under 5% before the next beat and each
            // beat reads as its own expand and fall, even at 175 bpm.
            decayShare: 0.22,
        },
        // Sharpness of the phase pulse, a raised cosine around the beat: higher is a narrower hit.
        phasePulseSharpness: 3,
        trust: {
            // Tempo confidence to start trusting the beat counter, and the lower one to keep trusting it (hysteresis, so
            // a confidence that hovers near one number does not flip the mode).
            enterConfidence: 0.35,
            exitConfidence: 0.15,
            // The beat counter must advance within this many expected beat periods, or it has stalled.
            stallPeriods: 1.5,
            // A trusted counter that has not advanced for this many expected periods stops being trusted at once, because a
            // beats weight on a silent counter is a dead bounce; the hold below is only for confidence and interval dips.
            // 3 rather than 2: at 2 the tracker's ordinary late beats flipped fredagain1 and fredagain2 2.5 to 3 times a
            // minute (phase:check --bounce), over the 2 per minute the plan allows; at 3 they stay at 1.5 and 1.2.
            stallExitPeriods: 3,
            // The recent gaps between beat increments must each be within this share of the period 60 / bpm.
            intervalTolerance: 0.4,
            // How many recent gaps are checked (a ring), and the fewest known before the counter is trusted.
            intervalWindow: 4,
            minIntervals: 3,
            // A change of mode takes this many beat periods (the middle of 0.8 to 1.2), and this many seconds per beat
            // while the tempo is unknown.
            // A trusted counter that turns untrusted must stay so this long before the bounce leaves the beats, so the
            // tracker's tempo corrections (it often drifts between half and double time for several seconds) do not flip the
            // mode back and forth. Measured on fredagain1 and fredagain2: 2 s gave 3 changes a minute, 8 s gives under 2.
            exitHoldSeconds: 8,
            crossfadeBeats: 1,
            fallbackPeriodSeconds: 0.5,
        },
    },
    // The core's pulse on high-band hits (hats, claps) and sweeps, gated by loudness (bassInkCorePulse.ts).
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
};

export type EnergyConfig = typeof bassInkConfig.energy;
export type MotionConfig = typeof bassInkConfig.motion;
export type ChromaConfig = typeof bassInkConfig.chroma;
export type DirectorConfig = typeof bassInkConfig.director;
export type BrightnessConfig = typeof bassInkConfig.brightness;
export type FormationsConfig = typeof bassInkConfig.formations;
export type BeatTrustConfig = typeof bassInkConfig.bounce.trust;
export type CorePulseConfig = typeof bassInkConfig.corePulse;
