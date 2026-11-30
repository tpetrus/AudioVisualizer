import { DOMINANT_LAYERS, type HubLayers } from '~/features/audio/hub/layers/types';
import { blur, createKernel, type BandLevels } from '~/features/visualizers/shared/bandLevels';

// The focused look of bass ink (contract C3 of docs/plans/audio-hub-layers): instead of every partial of the analyser
// spectrum, the cloud reacts to the hub's salience-gated musical layers. All steps are pure and allocation-free; the
// scene owns the buffers (createInkFocusedState) and passes them in.

// The layers drawn on the outline, from the lowest column group to the highest. Each owns one group of the field's
// columns, so the outline reads like a spectrum (bass on one side, air on the other) but only where a layer stands out.
// The lead sits between the mids and the highs: it is a heuristic, so it only shapes the outline.
const GROUP_LAYERS = ['bassline', 'kick', 'low', 'mid', 'snare', 'lead', 'high', 'hats'] as const;
export const FOCUSED_GROUP_COUNT = GROUP_LAYERS.length;

// How tall each group's hill gets at a layer value of 1. Only the bassline, the kick and the snare shape the outline at
// full height. The broad bands, the lead and the hats are only texture: at 0.8 to 1 every hat and partial bent its own
// part of the outline, so the shell looked busy and muddy beside the core, which only swells with the bass (user
// feedback, measured with the probe's `detail` column).
export const FOCUSED_GROUP_SCALE: readonly number[] = [1, 1, 0.3, 0.3, 1, 0.2, 0.3, 0.3];

// A kick or a snare also lifts every column by this share of its value, on top of its own group: the drum hit is the
// most obvious rhythm in most music, and confined to an eighth of the outline it barely moved the cloud (debug:viz on
// imyourgirl reacted on 11 of 75 tapped beats). The hats stay in their group: they are too busy to move it all.
export const FOCUSED_DRUM_SPREAD = 0.5;

// The bassline lifts every column as well, by a larger share than the drums: DJ sets are bass-forward, and with the
// bassline confined to its eighth of the outline the bass showed almost only in the core's swell. Now a new or louder
// bass note pushes the whole outer shape out; its own group still rises highest.
export const FOCUSED_BASS_SPREAD = 0.6;

// The core's bass swell (swellFromBump) lifts every column by up to this share too, so the shell grows and shrinks with
// the core rather than on its own: with only the layers, the outline's size followed the swell on syncopationbass2 but
// not at all on drums-128 (correlation 0.06) or no-kick-124 (-0.43).
export const FOCUSED_SWELL_SPREAD = 0.45;

// The lead only adds a little to the orbit's mid level, for the same reason it is small on the outline.
const LEAD_ORBIT_SHARE = 0.5;

// What the dominant layer changes: only how strongly the mid swirl and the high glints show, so the accent's character
// follows who leads (AC10). Indexed like DOMINANT_LAYERS (drums, bassline, lead). With no dominant layer both are 1.
// Every scale is at most 1, so an accent never makes the picture brighter than the layers alone.
const ACCENT_MID_SCALE: readonly number[] = [1, 1, 0.75];
const ACCENT_HIGH_SCALE: readonly number[] = [1, 0.7, 1];

// Preallocated tables and buffers for the steps, so a frame allocates nothing.
export interface InkFocusedState {
    // Which group a column belongs to, and how high the group's hill is at that column (0..1).
    readonly groupOf: Uint8Array;
    readonly hill: Float32Array;
    readonly raw: Float32Array;
    readonly kernel: Float32Array;
}

// The mid and high texture levels the cloud's swirl and glints follow, 0..1.
export interface FocusedTexture {
    mid: number;
    high: number;
}

function clamp01(value: number): number {
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function layerValue(layers: HubLayers, group: number): number {
    switch (GROUP_LAYERS[group]) {
        case 'bassline':
            return layers.bassline;
        case 'kick':
            return layers.kick;
        case 'low':
            return layers.low;
        case 'mid':
            return layers.mid;
        case 'snare':
            return layers.snare;
        case 'lead':
            return layers.lead;
        case 'high':
            return layers.high;
        default:
            return layers.hats;
    }
}

// `columns` is the field's column count; `blurSigma` the same blur the spectrum uses, so the hills are as soft as it.
export function createInkFocusedState(columns: number, blurSigma: number): InkFocusedState {
    const groupOf = new Uint8Array(columns);
    const hill = new Float32Array(columns);
    const sizes = new Uint16Array(FOCUSED_GROUP_COUNT);
    for (let column = 0; column < columns; column++) {
        const group = Math.min(FOCUSED_GROUP_COUNT - 1, Math.floor((column * FOCUSED_GROUP_COUNT) / columns));
        groupOf[column] = group;
        sizes[group]++;
    }
    // Each group is a sine hill, so neighboring layers meet at the valleys instead of in a block of equal columns.
    const seen = new Uint16Array(FOCUSED_GROUP_COUNT);
    for (let column = 0; column < columns; column++) {
        const group = groupOf[column];
        hill[column] = Math.sin((Math.PI * (seen[group] + 0.5)) / sizes[group]);
        seen[group]++;
    }
    return { groupOf, hill, raw: new Float32Array(columns), kernel: createKernel(blurSigma) };
}

// Writes the field's per-column targets (0..1) from the layers and the core's swell (0..1): a hill per layer, blurred,
// with the swell, the bassline, a kick or a snare also lifting every column (whichever lifts most). Every layer and the
// swell at 0 give all 0.
export function stepFocusedTargets(layers: HubLayers, swell: number, state: InkFocusedState, out: Float32Array): void {
    const { groupOf, hill, raw } = state;
    for (let column = 0; column < raw.length; column++) {
        const group = groupOf[column];
        raw[column] = clamp01(layerValue(layers, group)) * FOCUSED_GROUP_SCALE[group] * hill[column];
    }
    blur(raw, state.kernel, out);
    const spread = Math.max(
        Math.max(clamp01(layers.kick), clamp01(layers.snare)) * FOCUSED_DRUM_SPREAD,
        clamp01(layers.bassline) * FOCUSED_BASS_SPREAD,
        clamp01(swell) * FOCUSED_SWELL_SPREAD,
    );
    for (let column = 0; column < out.length; column++) {
        out[column] = Math.min(1, Math.max(out[column], spread));
    }
}

// The orbit's band levels from the layers: bass from the bassline and the low band, mids from the mid band (and a
// little of the lead and snare), highs from the high band and the hats, each 0..1; combined is their mean, like
// readBandLevels'. A layer is 0 at rest, so a quiet bar lets the camera settle to its floor speed.
export function stepFocusedBands(layers: HubLayers, out: BandLevels): void {
    out.bass = Math.max(clamp01(layers.bassline), clamp01(layers.low));
    out.mids = Math.max(clamp01(layers.mid), clamp01(layers.snare), clamp01(layers.lead) * LEAD_ORBIT_SHARE);
    out.highs = Math.max(clamp01(layers.high), clamp01(layers.hats));
    out.combined = (out.bass + out.mids + out.highs) / 3;
}

// The focused look's star levels, in DustField's group order (hats, high, mid, lead): the texture layers that the shell
// only hints at, so the detail of the music still shows, in the background, without taking over the cloud.
export function stepFocusedStars(layers: HubLayers, out: Float32Array): void {
    out[0] = clamp01(layers.hats);
    out[1] = clamp01(layers.high);
    out[2] = clamp01(layers.mid);
    out[3] = clamp01(layers.lead);
}

// The mid and high texture levels from the layers (snare and mid for the swirl, hats and high for the glints), scaled by
// the dominant layer's accent. This is the only step that reads the dominant layer.
export function stepFocusedTexture(layers: HubLayers, out: FocusedTexture): void {
    const dominant = layers.dominant;
    const known = Number.isInteger(dominant) && dominant >= 0 && dominant < DOMINANT_LAYERS.length;
    const midScale = known ? ACCENT_MID_SCALE[dominant] : 1;
    const highScale = known ? ACCENT_HIGH_SCALE[dominant] : 1;
    out.mid = Math.max(clamp01(layers.mid), clamp01(layers.snare)) * midScale;
    out.high = Math.max(clamp01(layers.high), clamp01(layers.hats)) * highScale;
}
