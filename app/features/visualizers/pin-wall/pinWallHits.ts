import { FlashCap } from '~/features/visualizers/hub-signals/flashCap';
import { MAX_FLASHES_PER_SECOND, SIGNAL_MAX_DT, SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';

// The wall's two hits. The bass bursts from the apex: the center is thrown out and a ring runs to the rim. The snare
// answers from the other end: the rim snaps out in teeth and a thin ring runs inward. Everything that answers a hit (the
// pins, their light, the core behind the plates and the enhanced look) reads this one state, so it all lands on the
// same frame. Movement and light that follow a hit at different speeds read as syncopated.
//
// A bass hit is a rise of the low end itself (BassFrame.gateInput, the RMS below 120 Hz) over where it just was, or a
// kick the hub reports. The rise finds bass notes and most kicks within a few frames; the hub's kicks add the ones a
// sustained bass hides. A snare is a hub snare onset that stands out among the recent ones.

export const pinWallHitsConfig = {
    // The low end's peak is remembered for seconds (at least peakFloor, so a quiet room has no hits) and its floor for a
    // moment: a hit is a rise of `riseStart` of the peak over the floor, and the rise must fall back before the next.
    peakSeconds: 4,
    peakFloor: 0.01,
    floorRiseSeconds: 0.25,
    floorFallSeconds: 0.03,
    riseStart: 0.2,
    riseRearm: 0.1,
    // The least seconds between two bass hits: shorter than a beat's third at any tempo, longer than a kick's own body.
    bassSpacingSeconds: 0.17,
    // A hub kick at least this strong counts as well.
    kickStart: 0.5,
    // A smooth step of BassFrame.presence between these two sizes a bass hit, so mids alone never make one.
    presenceLo: 0.06,
    presenceHi: 0.22,
    presenceStart: 0.1,
    // A hit's size: this much for any hit, the rest by how far the low end rises within sizeSeconds of it.
    sizeFloor: 0.5,
    sizeSeconds: 0.1,
    // A snare must reach this strength and this share of the strongest recent one.
    snareStart: 0.5,
    snareShare: 0.6,
    snarePeakSeconds: 5,
    snareSpacingSeconds: 0.16,
    // Thrown out within a few frames, then eased back: the return is slow on purpose, since a wall that snaps back reads
    // as a second hit between the beats.
    bassThrowSeconds: 0.02,
    bassHoldSeconds: 0.07,
    bassEaseSeconds: 0.19,
    snareThrowSeconds: 0.012,
    snareHoldSeconds: 0.035,
    snareEaseSeconds: 0.13,
    // The light rises with the throw and fades before the pins are back.
    bassGlowSeconds: 0.15,
    snareGlowSeconds: 0.1,
    // A held note keeps this share of a hit's throw.
    holdShare: 0.15,
    holdRiseSeconds: 0.06,
    holdFallSeconds: 0.25,
    // The bass: the share of its throw the rim gets (the apex gets all of it), and its ring, in square radius per second.
    rimShare: 0.6,
    bassRingSpeed: 5,
    bassRingWidth: 0.13,
    bassRingHeight: 0.5,
    bassRingFadeSeconds: 0.2,
    // The snare: where its throw starts along the square radius, and its ring, which runs inward.
    snareFrom: 0.35,
    snareRingSpeed: 4.5,
    snareRingWidth: 0.07,
    snareRingHeight: 0.55,
    // How long the wall remembers that the bass is playing.
    activityRiseSeconds: 0.15,
    activityFallSeconds: 2.5,
    // A light within this of the last one is the same flash to the eye, so it spends no second slot of the flash cap.
    sharedFlashSeconds: 0.07,
    // The cap's clock runs this much slow, so its one-second window is a little over a second: a light takes a few frames to
    // peak, and three hits just inside a second could otherwise show as four.
    flashClock: 0.9,
} as const;

// What the hits are found in, read once per animation frame at the render time.
export interface PinWallHitInput {
    // BassFrame.gateInput and BassFrame.presence.
    gateInput: number;
    presence: number;
    // The hub's newest kick and snare onsets: their counters and strengths.
    kickCount: number;
    kickStrength: number;
    snareCount: number;
    snareStrength: number;
}

export function createPinWallHitInput(): PinWallHitInput {
    return { gateInput: 0, presence: 0, kickCount: 0, kickStrength: 0, snareCount: 0, snareStrength: 0 };
}

export interface PinWallHit {
    // Seconds since it landed, its size 0..1, how far it has the pins out now and how brightly it lights them, 0..1.
    age: number;
    size: number;
    out: number;
    light: number;
    // Whether the flash cap let this one light up. Without it the pins still move.
    lit: boolean;
    // How far the hit reaches along the square radius, from the apex to the rim.
    profile: Float32Array;
}

export interface PinWallHits {
    bass: PinWallHit;
    snare: PinWallHit;
    // 0..1: whether the bass has been hitting lately.
    activity: number;
    hold: number;
    peak: number;
    floor: number;
    armed: boolean;
    snarePeak: number;
    // The hub's counters as last seen; -1 before the first frame, whose counts are old news.
    kickCount: number;
    snareCount: number;
    time: number;
    lastLit: number;
    cap: FlashCap;
}

function createHit(profileSize: number): PinWallHit {
    return { age: SIGNAL_NEVER, size: 0, out: 0, light: 0, lit: false, profile: new Float32Array(profileSize) };
}

export function createPinWallHits(profileSize: number): PinWallHits {
    return {
        bass: createHit(profileSize),
        snare: createHit(profileSize),
        activity: 0,
        hold: 0,
        peak: pinWallHitsConfig.peakFloor,
        floor: 0,
        armed: true,
        snarePeak: 0,
        kickCount: -1,
        snareCount: -1,
        time: 0,
        lastLit: -SIGNAL_NEVER,
        cap: new FlashCap(MAX_FLASHES_PER_SECOND),
    };
}

const clamp01 = (value: number): number => (value > 0 ? (value < 1 ? value : 1) : 0);
const finite = (value: number): number => (Number.isFinite(value) ? value : 0);

function smoothstep(lo: number, hi: number, value: number): number {
    const t = clamp01((value - lo) / (hi - lo));
    return t * t * (3 - 2 * t);
}

const closing = (dt: number, seconds: number): number => 1 - Math.exp(-dt / seconds);

// Whether a hit may light up. The bass may always ask; the snare leaves the last slot to the bass. At most three flashes
// in any second, whatever the tempo; a kick and a clap struck together are one.
function mayLight(hits: PinWallHits, reserve: number): boolean {
    if (hits.time - hits.lastLit <= pinWallHitsConfig.sharedFlashSeconds) return true;
    const now = hits.time * pinWallHitsConfig.flashClock;
    if (hits.cap.remaining(now) <= reserve || hits.cap.request(1, now) <= 0) return false;
    hits.lastLit = hits.time;
    return true;
}

function land(hit: PinWallHit, size: number, lit: boolean): void {
    hit.age = 0;
    hit.size = size;
    hit.lit = lit;
}

// Moves the pins' throw and the light of one hit on by dt.
function stepHit(hit: PinWallHit, dt: number, throwS: number, holdS: number, easeS: number, glowS: number): void {
    if (hit.age <= holdS) {
        const k = closing(dt, throwS);
        if (hit.size > hit.out) hit.out += (hit.size - hit.out) * k;
        if (hit.lit && hit.size > hit.light) hit.light += (hit.size - hit.light) * k;
        else hit.light *= Math.exp(-dt / glowS);
    } else {
        hit.out *= Math.exp(-dt / easeS);
        hit.light *= Math.exp(-dt / glowS);
    }
    if (hit.out < 1e-4) hit.out = 0;
    if (hit.light < 1e-4) hit.light = 0;
}

const bell = (distance: number, width: number): number => Math.exp(-0.5 * (distance / width) * (distance / width));

// One frame: finds the hits in `input`, then moves both on and rewrites their profiles. Allocation-free.
export function stepPinWallHits(hits: PinWallHits, input: Readonly<PinWallHitInput>, dtSeconds: number): void {
    const c = pinWallHitsConfig;
    const dt = dtSeconds > 0 ? Math.min(SIGNAL_MAX_DT, dtSeconds) : 0;
    const { bass, snare } = hits;
    hits.time += dt;
    bass.age = Math.min(SIGNAL_NEVER, bass.age + dt);
    snare.age = Math.min(SIGNAL_NEVER, snare.age + dt);

    const level = Math.max(0, finite(input.gateInput));
    // Mounted mid-song, the bass already playing is no hit.
    if (hits.kickCount < 0) hits.floor = level;
    hits.peak = Math.max(level, c.peakFloor, hits.peak * Math.exp(-dt / c.peakSeconds));
    hits.floor += (level - hits.floor) * closing(dt, level > hits.floor ? c.floorRiseSeconds : c.floorFallSeconds);
    const rise = clamp01((level - hits.floor) / hits.peak);
    if (rise < c.riseRearm) hits.armed = true;
    const weight = smoothstep(c.presenceLo, c.presenceHi, finite(input.presence));
    const kicked = hits.kickCount >= 0 && input.kickCount > hits.kickCount && input.kickStrength >= c.kickStart;
    hits.kickCount = input.kickCount;
    const rose = hits.armed && rise > c.riseStart;
    // The size grows with the low end for a moment after the hit, since most of a kick's body comes after its start.
    const size = weight * (c.sizeFloor + (1 - c.sizeFloor) * rise);
    if (weight > c.presenceStart && (rose || kicked) && bass.age > c.bassSpacingSeconds) {
        land(bass, size, mayLight(hits, 0));
    } else if (bass.age <= c.sizeSeconds && size > bass.size) {
        bass.size = size;
    }
    // The presence takes a few frames to catch up when the bass comes back, so a rise it does not back yet stays armed:
    // otherwise a drop would miss its first hit.
    if (rose && weight > c.presenceStart) hits.armed = false;

    const struck = hits.snareCount >= 0 && input.snareCount > hits.snareCount;
    hits.snareCount = input.snareCount;
    hits.snarePeak *= Math.exp(-dt / c.snarePeakSeconds);
    if (struck) {
        const strength = clamp01(input.snareStrength);
        const stands = strength >= c.snareStart && strength >= c.snareShare * hits.snarePeak;
        if (stands && snare.age > c.snareSpacingSeconds) land(snare, strength, mayLight(hits, 1));
        hits.snarePeak = Math.max(hits.snarePeak, strength);
    }

    stepHit(bass, dt, c.bassThrowSeconds, c.bassHoldSeconds, c.bassEaseSeconds, c.bassGlowSeconds);
    stepHit(snare, dt, c.snareThrowSeconds, c.snareHoldSeconds, c.snareEaseSeconds, c.snareGlowSeconds);
    const held = weight * clamp01(level / hits.peak);
    hits.hold += (held - hits.hold) * closing(dt, held > hits.hold ? c.holdRiseSeconds : c.holdFallSeconds);
    hits.activity +=
        (bass.out - hits.activity) *
        closing(dt, bass.out > hits.activity ? c.activityRiseSeconds : c.activityFallSeconds);

    const thrown = Math.max(bass.out, c.holdShare * hits.hold);
    const bassRing = c.bassRingHeight * bass.size * Math.exp(-bass.age / c.bassRingFadeSeconds);
    const bassFront = bass.age * c.bassRingSpeed;
    const snareFront = 1 - snare.age * c.snareRingSpeed;
    const snareRing = c.snareRingHeight * snare.size * smoothstep(0, c.snareFrom, snareFront);
    const last = bass.profile.length - 1;
    for (let k = 0; k <= last; k++) {
        const u = k / last;
        const ring = bassRing > 1e-3 ? bassRing * bell(u - bassFront, c.bassRingWidth) : 0;
        bass.profile[k] = clamp01(thrown * (c.rimShare + (1 - c.rimShare) * (1 - u)) + ring);
        const edge = smoothstep(c.snareFrom, 1, u);
        snare.profile[k] = clamp01(
            snare.out * edge + (snareRing > 0 ? snareRing * bell(u - snareFront, c.snareRingWidth) : 0),
        );
    }
}
