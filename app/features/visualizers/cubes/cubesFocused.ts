import { NO_DOMINANT_LAYER, type HubLayers } from '~/features/audio/hub/layers/types';

// The focused grid: the columns follow the hub's salience-gated layers instead of the full spectrum, so a partial or a
// reverb tail that is not an event moves nothing. Everything here is pure and allocation-free.

// Where each layer's columns end, as a fraction of the grid's columns counted from the center (low to high): the
// bassline takes the first 30%, then the kick, the snare and the hats. The same order as the spectrum it replaces, so
// the skyline still reads low to high.
const BASSLINE_END = 0.3;
const KICK_END = 0.55;
const SNARE_END = 0.8;
// A group's columns rise from this fraction of its layer to the full value in the middle of the group and fall back,
// so a layer is a hill, not a flat block.
const GROUP_EDGE = 0.4;
// A kick or a snare also lifts every column by this share of its value, on top of its own group: the drum hit is the
// most obvious rhythm in most music, and confined to a quarter of the columns a softer hit barely moved the skyline
// (debug:viz on drums-128 missed the unaccented kicks). The hats stay in their group: they are too busy to move it all.
const DRUM_SPREAD = 0.5;
// The bassline lifts every column too, by a larger share than the drums: DJ sets are bass-forward, and with the
// bassline confined to the center columns the outer skyline did not move with it at all. A new or louder bass note
// raises the whole grid; the center still rises highest, so the skyline keeps reading low to high.
const BASS_SPREAD = 0.6;
// The panel's default Sensitivity, which the focused grid treats as "1:1": a full layer reaches a full column there.
const SENSITIVITY_REFERENCE = 0.6;
// The same fast rise as the spectrum grid; the fall follows Smoothing, scaled down. The layers already fall at their own
// release (an onset layer within about a quarter of a second), so the grid's own smoothing only needs to soften that:
// at the spectrum grid's full Smoothing a column was still a third of the way up when the next beat came, so beats
// blurred into one another and a hit barely rose above the last one (measured on drums-128 with debug:viz).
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

// Layers are 0..1, but a bad value (NaN or infinite) must never reach the levels: the fall filter would keep it forever.
function clamp01(value: number): number {
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

// Fills `levels` (one value per column from the center outward) from the layers. Only bassline, kick, snare and hats
// shape the heights (the bassline, a kick or a snare also lifts every column, whichever is larger); lead, brightness
// and the dominant layer never do (they are heuristics, not a primary pulse).
export function stepCubesFocused(
    levels: Float32Array,
    layers: Pick<HubLayers, 'bassline' | 'kick' | 'snare' | 'hats'>,
    { sensitivity, smoothing }: FocusedResponse,
): void {
    const bassline = clamp01(layers.bassline);
    const kick = clamp01(layers.kick);
    const snare = clamp01(layers.snare);
    const hats = clamp01(layers.hats);
    const count = levels.length;
    const gain = sensitivity / SENSITIVITY_REFERENCE;
    const fall = smoothing * FOCUSED_SMOOTHING_SCALE;
    const spread = Math.max(kick * DRUM_SPREAD, snare * DRUM_SPREAD, bassline * BASS_SPREAD);
    for (let column = 0; column < count; column++) {
        const position = (column + 0.5) / count;
        let layer: number;
        let start: number;
        let end: number;
        if (position < BASSLINE_END) {
            layer = bassline;
            start = 0;
            end = BASSLINE_END;
        } else if (position < KICK_END) {
            layer = kick;
            start = BASSLINE_END;
            end = KICK_END;
        } else if (position < SNARE_END) {
            layer = snare;
            start = KICK_END;
            end = SNARE_END;
        } else {
            layer = hats;
            start = SNARE_END;
            end = 1;
        }
        const along = (position - start) / (end - start);
        const shape = GROUP_EDGE + (1 - GROUP_EDGE) * Math.sin(Math.PI * along);
        const target = Math.min(1, Math.max(0, Math.max(layer * shape, spread) * gain));

        const level = levels[column];
        const next = target > level ? level + (target - level) * RISE : level * fall + target * (1 - fall);
        levels[column] = next < REST_EPSILON ? 0 : next;
    }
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
