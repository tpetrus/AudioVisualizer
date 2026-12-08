// The constants of the bass stage lab (slice S7 of docs/plans/bass-isolation-r3). They live in one mutable table, not as
// exports, so `--set NAME=VALUE` can override them for a run, as the scorecard does for rhythmConfig.ts. Dev only: nothing
// under app/ imports this folder. Whatever ships moves into app/features/rhythm/bass/bassConfig.ts (contract C4) in S8.

export const LAB_DEFAULTS = {
    // The low band every stage works on: a 4th-order Butterworth low pass at LOW_BAND_HZ, decimated to about LOW_RATE_HZ.
    LOW_BAND_HZ: 300,
    LOW_RATE_HZ: 2000,
    // Presence gating, as a shipped tracker would apply it: events and envelope are weighed by presenceWeight(presence)
    // and an event is dropped under PRESENCE_GATE_MIN.
    PRESENCE_GATE_MIN: 0.25,
    // How long after raising an event the gate waits to read the presence (the event is delayed by that much when it passes).
    // 0 reads the presence at the moment of the event, as a live gate without a hold would; a stage whose event comes
    // before the presence has risen to the kick needs a hold, which costs that much latency (see the research doc). 0.03 is
    // the presence's own low-band time constant (BASS_PRESENCE_LOW_TAU_S), chosen by reasoning, not tuned; 0.06 gives the same.
    PRESENCE_GATE_DELAY_S: 0.03,

    // ---- crossover chain ----
    // Split between the kick band (below) and the bass band (above, up to LOW_BAND_HZ).
    XO_SPLIT_HZ: 110,
    XO_KICK_ATTACK_S: 0.002,
    XO_KICK_RELEASE_S: 0.03,
    XO_BASS_ATTACK_S: 0.005,
    XO_BASS_RELEASE_S: 0.06,
    // A kick fires when its band's fast envelope passes KICK_RATIO times the slow one and KICK_FLOOR of the running peak.
    XO_KICK_RATIO: 1.8,
    XO_KICK_FLOOR: 0.08,
    XO_KICK_REFRACTORY_S: 0.1,
    XO_NOTE_RATIO: 1.5,
    XO_NOTE_FLOOR: 0.1,
    XO_NOTE_REFRACTORY_S: 0.12,
    // Event times are compensated by each stage's own group delay (derived in stages.ts), not by tuned constants.
    // The slow followers the kick and note detectors compare against: short, so a sustained 808 does not hide the next kick.
    XO_KICK_SLOW_S: 0.04,
    XO_NOTE_SLOW_S: 0.08,
    // The slow follower both detectors compare against.
    SLOW_TAU_S: 0.15,
    // How fast the running peaks fall back, seconds.
    PEAK_TAU_S: 8,

    // ---- low-band HPSS (the descriptors.ts median split on decimated low-band frames) ----
    HPSS_WINDOW: 128,
    // Frames the time median spans (10 ms each), and the fewest it needs before splitting.
    HPSS_MEDIAN_FRAMES: 17,
    HPSS_MIN_FRAMES: 5,
    HPSS_KICK_RATIO: 1.8,
    HPSS_KICK_FLOOR: 0.06,
    HPSS_KICK_REFRACTORY_S: 0.1,
    HPSS_NOTE_RATIO: 1.4,
    HPSS_NOTE_FLOOR: 0.1,
    HPSS_NOTE_REFRACTORY_S: 0.12,

    // ---- kick template matching ----
    TEMPLATE_LENGTH_S: 0.05,
    TEMPLATE_THRESHOLD: 0.5,
    TEMPLATE_CONFIDENT: 0.85,
    TEMPLATE_RATE: 0.1,
    // The first hits above the plain threshold teach the template faster (this many, at this rate) because the starting
    // shape is only a guess at this track's kick.
    TEMPLATE_SEED_HITS: 4,
    TEMPLATE_SEED_RATE: 0.5,
    TEMPLATE_REFRACTORY_S: 0.08,
    // A window quieter than this share of the running RMS peak is not a kick.
    TEMPLATE_LEVEL_FLOOR: 0.1,

    // ---- sub-bass f0 (YIN) ----
    F0_WINDOW: 128,
    F0_MIN_HZ: 30,
    F0_MAX_HZ: 280,
    F0_THRESHOLD: 0.2,
    // Voiced under this CMNDF value; a note starts on a pitch step of at least F0_STEP_SEMITONES held for 2 frames.
    F0_VOICED: 0.3,
    F0_STEP_SEMITONES: 0.8,
    F0_LEVEL_FLOOR: 0.05,
    // A pitch glide within this long after a kick (from the stage before it in a set) is the kick's, not a note.
    F0_KICK_MASK_S: 0.06,
    F0_RESTRIKE_RATIO: 1.6,
    F0_REFRACTORY_S: 0.1,
} as const;

export type LabConfigName = keyof typeof LAB_DEFAULTS;
export type LabConfig = { -readonly [K in LabConfigName]: number };

export function defaultConfig(): LabConfig {
    return { ...LAB_DEFAULTS };
}

// `--set NAME=VALUE` into a config; an unknown name or a value that is not a number is an error.
export function applyOverride(config: LabConfig, text: string): void {
    const at = text.indexOf('=');
    const name = at < 0 ? text : text.slice(0, at);
    const value = Number(text.slice(at + 1));
    if (at < 0 || !(name in LAB_DEFAULTS) || !Number.isFinite(value)) {
        throw new Error(`--set needs NAME=VALUE with a known constant and a number, got "${text}"`);
    }
    config[name as LabConfigName] = value;
}
