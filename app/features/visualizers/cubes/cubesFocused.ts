import { NO_DOMINANT_LAYER, type HubLayers } from '~/features/audio/hub/layers/types';

// The focused grid: the columns follow the hub's salience-gated layers instead of the full spectrum, so a partial or a
// reverb tail that is not an event moves nothing. Everything here is pure and allocation-free.

// The focused grid reads like bass-ink: every layer has one job, so the eye always knows what moved and why.
//  - The bassline is the body: one mound in the middle that grows taller and wider with it (bass-ink's swell).
//  - A kick sends a ripple from the middle out to the edges (bass-ink's kick ring); a snare sends one from the edges
//    in, so a kick-snare pattern reads as out, in, out, in.
//  - The hats only make the raised cubes spin faster (bass-ink's glints): they are busy all the time, and as heights
//    they kept the edges shimmering whatever the music did.
// Positions are fractions of the half-width, 0 in the middle column and 1 at the edge. Everything is pure and
// allocation-free; the scene owns the state (createCubesFocusedState).

// The mound's half-width at a quiet and at a full bassline, as a fraction of the half-width.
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
}

// Clears every ring, in place, as if no hit had come yet.
export function resetCubesFocusedState(state: CubesFocusedState): void {
    resetRippleSet(state.kicks);
    resetRippleSet(state.snares);
}

// Layers are 0..1, but a bad value (NaN or infinite) must never reach the levels: the fall filter would keep it forever.
function clamp01(value: number): number {
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

// Ages the ripples of one kind and starts one on a new hit of `value`.
function stepRipples(set: RippleSet, value: number, seconds: number): void {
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
        set.next = (slot + 1) % MAX_RIPPLES;
    } else if (!set.armed && value < RIPPLE_REARM) {
        set.armed = true;
    }
    const newest = set.newest;
    if (newest >= 0 && set.strength[newest] > 0 && set.age[newest] <= RIPPLE_FOLLOW_SECONDS) {
        set.strength[newest] = Math.max(set.strength[newest], value);
    }
}

// The tallest ripple of one kind at `position`; an inward ripple starts at the edge.
function rippleHeight(set: RippleSet, position: number, inward: boolean): number {
    let height = 0;
    for (let slot = 0; slot < MAX_RIPPLES; slot++) {
        const strength = set.strength[slot];
        if (strength === 0) continue;
        const age = set.age[slot];
        const travelled = age * RIPPLE_SPEED;
        const radius = inward ? 1 - travelled : travelled;
        const offset = (position - radius) / RIPPLE_WIDTH;
        height = Math.max(height, strength * Math.exp(-age / RIPPLE_DECAY_SECONDS - offset * offset));
    }
    return height;
}

// The whole-grid lift of the newest hit of one kind, 0 when there is none.
function newestThump(set: RippleSet, share: number): number {
    const newest = set.newest;
    if (newest < 0 || set.strength[newest] === 0) return 0;
    return share * set.strength[newest] * Math.exp(-set.age[newest] / THUMP_SECONDS);
}

// Fills `levels` (one value per column from the center outward) from the layers: the bassline's mound, the kicks'
// outward and the snares' inward ripples and the newest hit's thump, whichever is tallest at each column. `seconds` is the frame's step. The hats
// never change a height (see focusedSpin), and lead, brightness and the dominant layer never do either.
export function stepCubesFocused(
    levels: Float32Array,
    layers: Pick<HubLayers, 'bassline' | 'kick' | 'snare'>,
    { sensitivity, smoothing }: FocusedResponse,
    state: CubesFocusedState,
    seconds: number,
): void {
    const step = Number.isFinite(seconds) ? Math.min(Math.max(seconds, 0), MAX_STEP_SECONDS) : 0;
    const bassline = clamp01(layers.bassline);
    stepRipples(state.kicks, clamp01(layers.kick), step);
    stepRipples(state.snares, clamp01(layers.snare), step);

    const count = levels.length;
    const gain = sensitivity / SENSITIVITY_REFERENCE;
    const fall = smoothing * FOCUSED_SMOOTHING_SCALE;
    const bloomWidth = BLOOM_MIN_WIDTH + BLOOM_WIDTH_GAIN * bassline;
    const thump = Math.max(newestThump(state.kicks, KICK_THUMP), newestThump(state.snares, SNARE_THUMP));
    for (let column = 0; column < count; column++) {
        const position = count > 1 ? column / (count - 1) : 0;
        // A smooth mound: full in the middle, 0 at its width.
        const t = Math.min(1, position / bloomWidth);
        const bloom = bassline * (1 - t * t * (3 - 2 * t));
        const kick = rippleHeight(state.kicks, position, false);
        const snare = rippleHeight(state.snares, position, true) * SNARE_RIPPLE_SCALE;
        const target = Math.min(1, Math.max(0, Math.max(bloom, kick, snare, thump) * gain));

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
