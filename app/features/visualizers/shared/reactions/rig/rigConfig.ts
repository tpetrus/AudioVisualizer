import { reactionConfig } from '~/features/visualizers/shared/reactions/reactionConfig';

// The tunables of the reaction rig (reactionRig.ts) that the older shared reactions do not already keep in
// reactionConfig.ts. They were bass ink's, and its config refers to these same values, so there is one definition and a
// change here changes bass ink and every lab concept together. All times are scene-clock seconds.

export const rigConfig = {
    // A long stall (tab switch, debugger) must not make the clock, the envelopes or the fades jump.
    maxFrameDeltaSeconds: 0.1,
    // How long things ease after a switch between the focused and the full-spectrum mode: a few of the spectrum's release
    // times, so what is shown moves to its new shape over a moment rather than in one frame.
    switchEaseSeconds: 0.5,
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
    // The bass presence that gates the full-spectrum shell swell, smoothed (presenceShaper.ts) so a shape follows the bass
    // without frame-to-frame jitter.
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
    // The focused kicks (LayerKicks): a kick starts when the hub's kick layer rises through kickArm, once it has fallen
    // below kickRearm since the last, and at most every kickMinIntervalSeconds (5 a second). The levels are the cubes' ring
    // trigger's. A kick may move things; a flash it asks for still goes through the visualizer's flash limit.
    kicks: {
        kickArm: 0.25,
        kickRearm: 0.15,
        kickMinIntervalSeconds: 0.2,
        kickFollowSeconds: 0.06,
    },
    texture: {
        // The mid band is followed with these time constants, so motion grows over a busy passage and settles in a quiet
        // one rather than jumping on each snare or clap.
        midAttackSeconds: 0.3,
        midReleaseSeconds: 1.2,
        // The high band is followed the same way: glints shimmer with the hats' density, not flicker per hat.
        highAttackSeconds: 0.15,
        highReleaseSeconds: 0.6,
    },
    spectrum: {
        // 48 log-spaced frequencies from the sub-bass to the air band: enough for distinct waves, few enough to blur.
        columns: 48,
        lowHz: 35,
        highHz: 12000,
        // Gaussian blur across neighboring frequencies (in columns), so a single bin becomes a rounded hill.
        blurSigma: 1.2,
        // Each frequency is measured between its running average (over this many seconds) and its recent peak, so the
        // highs move as much as the bass and every band shows its own rhythm. The peak falls about 15 percent a second.
        meanSeconds: 1.5,
        peakDecay: 0.997,
        // A frequency below this byte level (near the analyser's floor) never moves, so silence stays flat ...
        peakFloor: 40,
        // ... and a frequency that barely varies is not blown up into big jumps by a tiny peak-to-average range.
        minRange: 25,
        // Levels this little above a frequency's average do not move, so the steady part of a sound stays still and
        // only what changes makes a wave.
        knee: 0.1,
        // A frequency rises within a frame or two of getting louder and falls back more slowly, like the trio bars.
        attackSeconds: 0.03,
        releaseSeconds: 0.22,
    },
    // The bands behind the texture, the section energy and the orbit, shared with the other reactions.
    bands: reactionConfig.bands,
};

export type MotionConfig = typeof rigConfig.motion;
export type SpectrumLevelsConfig = typeof rigConfig.spectrum;
