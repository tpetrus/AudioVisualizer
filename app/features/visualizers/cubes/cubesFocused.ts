import { NO_DOMINANT_LAYER } from '~/features/audio/hub/layers/types';

// The focused grid: the columns follow the hub's salience-gated layers instead of the full spectrum, so a partial or a
// reverb tail that is not an event moves nothing. Everything here is pure and allocation-free.

// The focused grid reads like bass-ink: every layer has one job, so the eye always knows what moved and why.
//  - The bass swell is the body: one mound in the middle that grows taller and wider with it. It is the very swell that
//    sizes bass-ink's cloud (shared/reactions/bassSwell.ts).
//  - The high band's hits and sweeps pulse the middle columns, as they pulse bass-ink's core.
//  - A kick sends a ripple from the middle out to the edges (bass-ink's kick ring); a snare sends one from the edges
//    in, so a kick-snare pattern reads as out, in, out, in.
//  - The hats only make the raised cubes spin faster (bass-ink's glints): they are busy all the time, and as heights
//    they kept the edges shimmering whatever the music did.
//  - A build's tension draws everything together: a narrower mound, and rings that turn back before the edge.
// The glints (cubesGlints.ts) and the patterns (cubesPatterns.ts) are drawn by the grid and change no level here.
// Positions are fractions of the half-width, 0 in the middle column and 1 at the edge. Everything is pure and
// allocation-free; the scene owns the state (createCubesFocusedState).

// The mound alone reaches this share of a full column, so a hat or clap always has room to show above a loud bass: the
// pulse adds the rest on top of it. With a quiet bass the pulse stands alone, up to PULSE_HEIGHT.
const MOUND_HEIGHT = 0.8;
const PULSE_ON_MOUND = 0.2;
const PULSE_HEIGHT = 0.6;
// The pulse stays inside this part of the half-width, so busy hats move a small spot and never the whole grid.
const PULSE_WIDTH = 0.2;
// How much of the mound's width and of the rings' reach a full build takes away.
const TENSION_SHRINK = 0.4;
// The mound's half-width at a quiet and at a full swell, as a fraction of the half-width.
const BLOOM_MIN_WIDTH = 0.2;
const BLOOM_WIDTH_GAIN = 0.5;
// A ripple crosses the half-width in about 0.45 s, a beat at 130 bpm, so one has left before the next kick comes. It
// is a Gaussian ring this wide (a fraction of the half-width), and fades with this time constant as it travels.
const RIPPLE_SPEED = 2.2;
const RIPPLE_WIDTH = 0.15;
const RIPPLE_DECAY_SECONDS = 0.5;
// A snare's ripple is a little lower than a kick's, so the kick stays the main beat.
const SNARE_RIPPLE_SCALE = 0.75;
// A hit is a layer rising through TRIGGER after it fell below REARM, so one hit sends one ripple. For the first
// frames the ripple follows the layer up, so its strength is the hit's peak rather than its first frame.
const RIPPLE_TRIGGER = 0.25;
const RIPPLE_REARM = 0.15;
const RIPPLE_FOLLOW_SECONDS = 0.06;
// A kick also lifts the whole grid by this share of its strength for a moment (bass-ink's beat punch): the ring alone
// moves only a few columns at a time, and the kick is the beat a dancer follows. It fades with this time constant, so
// it is gone long before the next kick.
// A snare lifts it a little less, so the kick stays the main beat and the snare's ring, which starts at the edges, still
// lands as a hit.
const KICK_THUMP = 0.3;
const SNARE_THUMP = 0.2;
const THUMP_SECONDS = 0.1;
// At most this many ripples of each kind at once. A ring lives about 0.6 s, so sixteenths at 180 bpm (83 ms apart) keep
// 7 alive; when more come, the oldest, already at the far side, gives way.
const MAX_RIPPLES = 8;
// newestKickAge reports no kick after this long.
const KICK_AGE_SECONDS = 1;
// How much faster a fully raised cube spins at full hats.
const HATS_SPIN_GAIN = 1.5;
// The longest step a frame may take: a stall must not jump a ripple across the grid.
const MAX_STEP_SECONDS = 0.1;
// The panel's default Sensitivity, which the focused grid treats as "1:1": a full layer reaches a full column there.
const SENSITIVITY_REFERENCE = 0.6;
// The same fast rise as the spectrum grid; the fall follows Smoothing, scaled down. The layers already fall at their own
// release, so the grid's own smoothing only needs to soften that: at the spectrum grid's full Smoothing a column was
// still a third of the way up when the next beat came, so beats blurred into one another (measured on drums-128 with
// debug:viz). A ripple leaves a short wake behind it for the same reason.
const RISE = 0.6;
const FOCUSED_SMOOTHING_SCALE = 0.6;
// Levels below this are snapped to 0, so the grid is exactly at rest rather than decaying forever.
const REST_EPSILON = 1e-4;

// The accent color style of each dominant layer (DOMINANT_LAYERS order: drums, bassline, lead). The accent tint is a
// style only: it never changes a height or the bass pulse.
export const CUBES_ACCENT_TINTS = [0xffd27a, 0xff4d2e, 0x5ac8fa] as const;
// How much of the tint the raised cubes take at most, and how fast it eases in and out (per second, so a flickering
// dominant layer cannot flash the color; the reader's hysteresis already keeps it steady).
const ACCENT_MIX = 0.4;
const ACCENT_EASE_PER_SECOND = 2;

export interface FocusedResponse {
    sensitivity: number;
    // 0..1: how slowly levels fall.
    smoothing: number;
}

// The ripples of one kind (kick or snare): a ring of slots, and the trigger that starts them.
interface RippleSet {
    // Seconds since each slot's hit, and its strength (0 for a free slot).
    readonly age: Float32Array;
    readonly strength: Float32Array;
    // The slot the next hit takes, and the slot of the newest hit (-1 before the first).
    next: number;
    newest: number;
    armed: boolean;
    // Hits since the state was created. Only telemetry reads it, so a reset keeps it.
    count: number;
    // Seconds since the newest hit, Infinity before the first. Apart from the slots, which are freed once a ring has left.
    sinceHit: number;
}

export interface CubesFocusedState {
    readonly kicks: RippleSet;
    readonly snares: RippleSet;
}

function createRippleSet(): RippleSet {
    return {
        age: new Float32Array(MAX_RIPPLES),
        strength: new Float32Array(MAX_RIPPLES),
        next: 0,
        newest: -1,
        armed: true,
        count: 0,
        sinceHit: Infinity,
    };
}

export function createCubesFocusedState(): CubesFocusedState {
    return { kicks: createRippleSet(), snares: createRippleSet() };
}

function resetRippleSet(set: RippleSet): void {
    set.age.fill(0);
    set.strength.fill(0);
    set.next = 0;
    set.newest = -1;
    set.armed = true;
    set.sinceHit = Infinity;
}

// Clears every ring, in place, as if no hit had come yet.
export function resetCubesFocusedState(state: CubesFocusedState): void {
    resetRippleSet(state.kicks);
    resetRippleSet(state.snares);
}

// Seconds since the newest kick ring set off, or null before the first one and once it is long over.
export function newestKickAge(state: CubesFocusedState): number | null {
    const age = state.kicks.sinceHit;
    return age <= KICK_AGE_SECONDS ? age : null;
}

// What moves the columns, each 0..1: the bass swell, the high band's pulse and the build's tension from the reactions
// (cubesFocusedReactions.ts), the kick and the snare from the hub's layers.
export interface FocusedLevelsInput {
    swell: number;
    pulse: number;
    tension: number;
    kick: number;
    snare: number;
}

// Layers are 0..1, but a bad value (NaN or infinite) must never reach the levels: the fall filter would keep it forever.
function clamp01(value: number): number {
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

// Ages the ripples of one kind and starts one on a new hit of `value`.
function stepRipples(set: RippleSet, value: number, seconds: number): void {
    set.sinceHit += seconds;
    for (let slot = 0; slot < MAX_RIPPLES; slot++) {
        if (set.strength[slot] === 0) continue;
        set.age[slot] += seconds;
        // Past the far side (with its width) it can no longer be seen: free the slot.
        if (set.age[slot] * RIPPLE_SPEED > 1 + 2 * RIPPLE_WIDTH) set.strength[slot] = 0;
    }
    if (set.armed && value >= RIPPLE_TRIGGER) {
        set.armed = false;
        const slot = set.next;
        set.age[slot] = 0;
        set.strength[slot] = value;
        set.newest = slot;
        set.count++;
        set.sinceHit = 0;
        set.next = (slot + 1) % MAX_RIPPLES;
    } else if (!set.armed && value < RIPPLE_REARM) {
        set.armed = true;
    }
    const newest = set.newest;
    if (newest >= 0 && set.strength[newest] > 0 && set.age[newest] <= RIPPLE_FOLLOW_SECONDS) {
        set.strength[newest] = Math.max(set.strength[newest], value);
    }
}

// The tallest ripple of one kind at `position`; an inward ripple starts at the edge. During a build it runs over a
// smaller part of the grid, and an outward one fades as it comes to the end of it, so it never piles up there.
function rippleHeight(set: RippleSet, position: number, inward: boolean, tension: number): number {
    const reach = 1 - TENSION_SHRINK * tension;
    let height = 0;
    for (let slot = 0; slot < MAX_RIPPLES; slot++) {
        const strength = set.strength[slot];
        if (strength === 0) continue;
        const age = set.age[slot];
        const travelled = age * RIPPLE_SPEED;
        const radius = reach * (inward ? 1 - travelled : travelled);
        const end = Math.min(1, travelled);
        const fade = inward ? 1 : 1 - tension * end * end;
        const offset = (position - radius) / RIPPLE_WIDTH;
        height = Math.max(height, strength * fade * Math.exp(-age / RIPPLE_DECAY_SECONDS - offset * offset));
    }
    return height;
}

// The whole-grid lift of the newest hit of one kind, 0 when there is none.
function newestThump(set: RippleSet, share: number): number {
    const newest = set.newest;
    if (newest < 0 || set.strength[newest] === 0) return 0;
    return share * set.strength[newest] * Math.exp(-set.age[newest] / THUMP_SECONDS);
}

// 1 in the middle, easing to 0 at `width`.
function mound(position: number, width: number): number {
    const t = Math.min(1, position / width);
    return 1 - t * t * (3 - 2 * t);
}

// Fills `levels` (one value per column from the center outward): the swell's mound with the pulse in its middle, the
// kicks' outward and the snares' inward ripples and the newest hit's thump, whichever is tallest at each column.
// `seconds` is the frame's step. The layers behind the glints and the spin never change a height.
export function stepCubesFocused(
    levels: Float32Array,
    input: Readonly<FocusedLevelsInput>,
    { sensitivity, smoothing }: FocusedResponse,
    state: CubesFocusedState,
    seconds: number,
): void {
    const step = Number.isFinite(seconds) ? Math.min(Math.max(seconds, 0), MAX_STEP_SECONDS) : 0;
    const swell = clamp01(input.swell);
    const pulse = clamp01(input.pulse);
    const tension = clamp01(input.tension);
    stepRipples(state.kicks, clamp01(input.kick), step);
    stepRipples(state.snares, clamp01(input.snare), step);

    const count = levels.length;
    const gain = sensitivity / SENSITIVITY_REFERENCE;
    const fall = smoothing * FOCUSED_SMOOTHING_SCALE;
    const bloomWidth = (BLOOM_MIN_WIDTH + BLOOM_WIDTH_GAIN * swell) * (1 - TENSION_SHRINK * tension);
    const thump = Math.max(newestThump(state.kicks, KICK_THUMP), newestThump(state.snares, SNARE_THUMP));
    for (let column = 0; column < count; column++) {
        const position = count > 1 ? column / (count - 1) : 0;
        const spot = pulse * mound(position, PULSE_WIDTH);
        const body = Math.max(
            MOUND_HEIGHT * swell * mound(position, bloomWidth) + PULSE_ON_MOUND * spot,
            PULSE_HEIGHT * spot,
        );
        const kick = rippleHeight(state.kicks, position, false, tension);
        const snare = rippleHeight(state.snares, position, true, tension) * SNARE_RIPPLE_SCALE;
        const target = Math.min(1, Math.max(0, Math.max(body, kick, snare, thump) * gain));

        const level = levels[column];
        const next = target > level ? level + (target - level) * RISE : level * fall + target * (1 - fall);
        levels[column] = next < REST_EPSILON ? 0 : next;
    }
}

// The spin of the raised cubes: the panel's Spin, faster with the hats. The grid already spins only raised cubes, so
// the hats add life to what the bass and drums raised without raising anything themselves.
export function focusedSpin(spin: number, hats: number): number {
    return spin * (1 + HATS_SPIN_GAIN * clamp01(hats));
}

// The accent's color state: which tint is shown and how strongly. `index` keeps the last dominant layer while the tint
// fades out, so it fades in its own color.
export interface AccentTintState {
    index: number;
    mix: number;
}

export function createAccentTintState(): AccentTintState {
    return { index: NO_DOMINANT_LAYER, mix: 0 };
}

// Eases the tint toward the dominant layer's style. A different layer fades the old tint out before the new one comes
// in, so the color never jumps. Touches nothing but `state`.
export function stepAccentTint(state: AccentTintState, dominant: number, seconds: number): void {
    // A non-finite step counts as no time, so `mix` can never become NaN and stick there.
    const step = ACCENT_EASE_PER_SECOND * Math.min(Number.isFinite(seconds) ? seconds : 0, 0.1);
    const wanted = dominant >= 0 && dominant < CUBES_ACCENT_TINTS.length ? dominant : NO_DOMINANT_LAYER;
    if (wanted !== NO_DOMINANT_LAYER && (wanted === state.index || state.mix <= 0)) {
        state.index = wanted;
        state.mix = Math.min(ACCENT_MIX, state.mix + step * ACCENT_MIX);
    } else {
        state.mix = Math.max(0, state.mix - step * ACCENT_MIX);
    }
}
