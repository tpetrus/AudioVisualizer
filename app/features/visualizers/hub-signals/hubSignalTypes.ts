// The hub signals every visualizer reads each frame, and the limits that go with them.

// What a visualizer reads each frame. One preallocated object per canvas, written in place by
// HubSignalReader.read once per frame after the layer reader's update. Hold on to it; never copy it into React state.
//
// Dominant motion (decision D12) comes from the ungated `sub` and `bass` bands and the beat and bar phases; the
// salience-gated layers (`bassline`, `kickStrength`, `snareStrength`, `hats`, `lead`) read 0 on a steady part and are
// accents only.
export interface HubSignals {
    // 0..1, the hub's sub band (20-60 Hz) and bass band (130-300 Hz, HUB_BAND_EDGES_HZ), lightly smoothed. Ungated, so
    // a steady bassline keeps them up.
    sub: number;
    bass: number;
    // 0..1, the layer reader's gated bassline.
    bassline: number;
    // 0..1, the gated kick and snare layers (they rise on a hit and decay by its age). Local accents only: a
    // scene-wide brightness change must use `flash`.
    kickStrength: number;
    snareStrength: number;
    // Seconds since the newest kick and snare onset; SIGNAL_NEVER before the first one.
    kickAge: number;
    snareAge: number;
    // 0..1, gated hats and lead layers.
    hats: number;
    lead: number;
    // 0..1 hue for the lead's color: a slow walk that speeds up with `lead`, offset by the spectral brightness.
    leadHue: number;
    // 0..1 spectral centroid (0 dark, 1 bright). A slow shaping signal.
    brightness: number;
    // 0..1 position in the beat and in the bar. While the tracker is not locked they come from `beatPosition`, so they
    // still move at a plausible rate.
    beatPhase: number;
    barPhase: number;
    // Held tempo in BPM, 0 while unknown.
    tempo: number;
    // True when the tracker has a tempo and a beat position.
    locked: boolean;
    // Beats travelled since the reader started: always increases, about tempo / 60 per second (120 BPM while the tempo
    // is unknown) and pulled toward the tracker's phase while locked. For motion locked to the beat, such as one rib per
    // beat.
    beatPosition: number;
    // The hub's song-change counter, and seconds since it last changed (SIGNAL_NEVER until the first change seen after the
    // reader started, so mounting mid-song never plays a section transition).
    sectionCount: number;
    sectionAge: number;
    // 0..1, the one scene-wide flash level (the shared flash cap, AC9): rises only when the cap grants a kick,
    // snare or section flash, at most MAX_FLASHES_PER_SECOND times in any one-second window, then decays within
    // about a quarter second. Every visualizer drives any global brightness change from this and nothing else.
    flash: number;
    // Flashes the cap would still grant in the current one-second window, 0..MAX_FLASHES_PER_SECOND.
    flashBudget: number;
    // Seconds since the reader started (the sum of the clamped frame deltas). For shader time and slow drifts.
    time: number;
}

// Seconds used for "never happened" ages, so shaders and maths get a finite number.
export const SIGNAL_NEVER = 1e3;
// The largest frame delta the host passes on: a hidden tab or a breakpoint must not make a simulation jump.
export const SIGNAL_MAX_DT = 1 / 30;
// The shared flash cap (AC9).
export const MAX_FLASHES_PER_SECOND = 3;
