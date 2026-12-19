import { HUB_BANDS } from '~/features/rhythm/rhythmConfig';

// The wall's three frequency zones, laid out along the funnel from its apex (u = 0) to its rim (u = 1), where u is a
// pin's square radius max(|x| / halfWidth, |y| / halfHeight): a ring of equal u is a square ring at one depth. The bass
// drives the center, the mids the middle of each wedge and the highs the edges, so every part of the wall moves
// visibly. Each zone also sends what is new in its band (its rise over a slower average) out as a ripple that travels
// both ways along u, so a hit in one zone passes through all the others.

// Index of each band in AudioHubSnapshot.bands, looked up once so a reordering of HUB_BANDS cannot shift them.
const SUB = HUB_BANDS.indexOf('sub');
const KICK = HUB_BANDS.indexOf('kick');
const BASS = HUB_BANDS.indexOf('bass');
const LOW_MID = HUB_BANDS.indexOf('lowMid');
const MID = HUB_BANDS.indexOf('mid');
const HIGHS = HUB_BANDS.indexOf('highs');

export const ZONE_LOW = 0;
export const ZONE_MID = 1;
export const ZONE_HIGH = 2;
export const ZONE_COUNT = 3;

// Where each zone sits along u and how wide its direct response is (a Gaussian's standard deviation in u).
export const ZONE_CENTERS = [0, 0.5, 1] as const;
export const ZONE_WIDTHS = [0.26, 0.17, 0.2] as const;
// How tall each zone's direct response is at full level, as a share of full height. The highs are a little weaker so
// the hats' constant chatter does not pin the rim at the top.
export const ZONE_GAINS = [0.7, 0.62, 0.5] as const;

// Band smoothing: quick to rise so a hit lands on time, slower to fall so the motion does not chatter (the hub
// signals' own constants).
export const ZONE_ATTACK_SECONDS = 0.03;
export const ZONE_RELEASE_SECONDS = 0.15;
// The slower average a band's rise is measured against: what is new in it starts a ripple.
export const ZONE_AVERAGE_SECONDS = 0.35;
// The hub scales each band by its own running peak, so on dense music every band sits near 1 and a plain level would
// hold the pins up. A zone is driven instead by a small share of its level plus its swing around a slow average, so the
// pins rise on what the band does now and fall back between hits.
export const ZONE_SLOW_SECONDS = 1.2;
export const DRIVE_LEVEL = 0.3;
export const DRIVE_SWING = 2.6;

// The ripples: travel speed in u per second (a center hit reaches the rim in under a quarter second, before the next beat's half: slower, and it lands on the offbeat), how much height a rise of 1
// adds at its source, how fast that fades with distance (e-folding length in u) and how the history is sampled.
export const RIPPLE_SPEED = 4.5;
export const RIPPLE_GAIN = 1.1;
export const RIPPLE_FALLOFF = 0.8;
export const RIPPLE_SAMPLE_HZ = 120;
// Enough history for a ripple to cross the whole wall (1 / RIPPLE_SPEED seconds) with room to spare.
export const RIPPLE_HISTORY = 128;

// The 0..1 height profile along u is evaluated at this many points per frame; pins read it by interpolation, so the
// per-pin cost does not grow with the number of zones.
export const ZONE_PROFILE_SIZE = 129;

export interface ZoneState {
    // Smoothed 0..1 level of each zone, its average for the ripples' rise, its slow average and the 0..1 drive the
    // profile uses.
    levels: Float32Array;
    averages: Float32Array;
    slow: Float32Array;
    drives: Float32Array;
    // A ring buffer of each zone's rise (level above its average), RIPPLE_HISTORY samples per zone at RIPPLE_SAMPLE_HZ;
    // `head` is the newest sample's slot.
    history: Float32Array;
    head: number;
    // Seconds not yet turned into history samples.
    pending: number;
    // The height profile along u, ZONE_PROFILE_SIZE points from u = 0 to u = 1.
    profile: Float32Array;
}

export function createZoneState(): ZoneState {
    return {
        levels: new Float32Array(ZONE_COUNT),
        averages: new Float32Array(ZONE_COUNT),
        slow: new Float32Array(ZONE_COUNT),
        drives: new Float32Array(ZONE_COUNT),
        history: new Float32Array(ZONE_COUNT * RIPPLE_HISTORY),
        head: 0,
        pending: 0,
        profile: new Float32Array(ZONE_PROFILE_SIZE),
    };
}

function unit(value: number | undefined): number {
    return value !== undefined && value > 0 ? (value < 1 ? value : 1) : 0;
}

function follow(current: number, target: number, dt: number, attack: number, release: number): number {
    const tau = target > current ? attack : release;
    return current + (target - current) * (1 - Math.exp(-dt / tau));
}

// The three zone inputs from the hub's band energies (each already scaled to 0..1 by its own running peak): the
// loudest of the sub, kick and bass bands for the center, the louder of the low mids and mids for the wedges' middles,
// the highs for the rim.
export function zoneInputs(bands: Readonly<ArrayLike<number>>, out: Float32Array): Float32Array {
    out[ZONE_LOW] = Math.max(unit(bands[SUB]), unit(bands[KICK]), unit(bands[BASS]));
    out[ZONE_MID] = Math.max(unit(bands[LOW_MID]), unit(bands[MID]));
    out[ZONE_HIGH] = unit(bands[HIGHS]);
    return out;
}

// A zone's rise `delay` seconds ago, linearly interpolated between history samples; 0 beyond the history.
function riseAt(state: ZoneState, zone: number, delay: number): number {
    const slots = delay * RIPPLE_SAMPLE_HZ;
    const back = Math.floor(slots);
    if (back >= RIPPLE_HISTORY - 1) return 0;
    const frac = slots - back;
    const base = zone * RIPPLE_HISTORY;
    const a = state.history[base + ((state.head - back + RIPPLE_HISTORY) % RIPPLE_HISTORY)];
    const b = state.history[base + ((state.head - back - 1 + RIPPLE_HISTORY) % RIPPLE_HISTORY)];
    return a + (b - a) * frac;
}

// Advances the zones by dt with this frame's inputs (zoneInputs), then rewrites the profile. `rippleScale` scales the
// ripples (reduced motion damps them). Allocation-free.
export function stepZones(state: ZoneState, inputs: Readonly<Float32Array>, dt: number, rippleScale = 1): void {
    const step = dt > 0 ? dt : 0;
    for (let z = 0; z < ZONE_COUNT; z++) {
        state.levels[z] = follow(state.levels[z], inputs[z], step, ZONE_ATTACK_SECONDS, ZONE_RELEASE_SECONDS);
        state.averages[z] = follow(
            state.averages[z],
            state.levels[z],
            step,
            ZONE_AVERAGE_SECONDS,
            ZONE_AVERAGE_SECONDS,
        );
        state.slow[z] = follow(state.slow[z], state.levels[z], step, ZONE_SLOW_SECONDS, ZONE_SLOW_SECONDS);
        const drive = DRIVE_LEVEL * state.levels[z] + DRIVE_SWING * (state.levels[z] - state.slow[z]);
        state.drives[z] = drive > 0 ? (drive < 1 ? drive : 1) : 0;
    }
    // One history sample per elapsed 1 / RIPPLE_SAMPLE_HZ, each holding the current rise; at most the whole buffer.
    state.pending += step;
    let samples = Math.floor(state.pending * RIPPLE_SAMPLE_HZ);
    state.pending -= samples / RIPPLE_SAMPLE_HZ;
    if (samples > RIPPLE_HISTORY) samples = RIPPLE_HISTORY;
    for (let s = 0; s < samples; s++) {
        state.head = (state.head + 1) % RIPPLE_HISTORY;
        for (let z = 0; z < ZONE_COUNT; z++) {
            const rise = state.levels[z] - state.averages[z];
            state.history[z * RIPPLE_HISTORY + state.head] = rise > 0 ? rise : 0;
        }
    }

    const profile = state.profile;
    const last = ZONE_PROFILE_SIZE - 1;
    for (let k = 0; k <= last; k++) {
        const u = k / last;
        let h = 0;
        for (let z = 0; z < ZONE_COUNT; z++) {
            const distance = Math.abs(u - ZONE_CENTERS[z]);
            const d = distance / ZONE_WIDTHS[z];
            h += ZONE_GAINS[z] * state.drives[z] * Math.exp(-0.5 * d * d);
            h +=
                rippleScale *
                RIPPLE_GAIN *
                riseAt(state, z, distance / RIPPLE_SPEED) *
                Math.exp(-distance / RIPPLE_FALLOFF);
        }
        profile[k] = h;
    }
}

// The profile at a pin's square radius u (clamped to 0..1), linearly interpolated.
export function sampleProfile(profile: Readonly<Float32Array>, u: number): number {
    const last = profile.length - 1;
    const x = (u <= 0 ? 0 : u >= 1 ? 1 : u) * last;
    const k = Math.min(last - 1, Math.floor(x));
    const frac = x - k;
    return profile[k] + (profile[k + 1] - profile[k]) * frac;
}
