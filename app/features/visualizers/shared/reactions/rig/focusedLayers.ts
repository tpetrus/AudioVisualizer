import { DOMINANT_LAYERS, type HubLayers } from '~/features/audio/hub/layers/types';
import type { BandLevels } from '~/features/visualizers/shared/bandLevels';

// The focused mode's readings of the hub's salience-gated musical layers: the band levels, the texture and the detail.
// All steps are pure and allocation-free; the rig owns the buffers and passes them in.

// The lead only adds a little to the orbit's mid level, for the same reason it is small on the outline.
const LEAD_ORBIT_SHARE = 0.5;

// What the dominant layer changes: only how strongly the mid swirl and the high glints show, so the accent's character
// follows who leads (AC10). Indexed like DOMINANT_LAYERS (drums, bassline, lead). With no dominant layer both are 1.
// Every scale is at most 1, so an accent never makes the picture brighter than the layers alone.
const ACCENT_MID_SCALE: readonly number[] = [1, 1, 0.75];
const ACCENT_HIGH_SCALE: readonly number[] = [1, 0.7, 1];

// The mid and high texture levels the cloud's swirl and glints follow, 0..1.
export interface FocusedTexture {
    mid: number;
    high: number;
}

function clamp01(value: number): number {
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

// The orbit's band levels from the layers: bass from the bassline and the low band, mids from the mid band (and a
// little of the lead and snare), highs from the high band and the hats, each 0..1; combined is their mean, like
// readBandLevels'. A layer is 0 at rest, so a quiet bar lets the camera settle to its floor speed. The bassline is the
// bass source's `bassEnv` (the scene passes it; it defaults to the layer's own for callers with no source), the low band
// stays the layers' own.
export function stepFocusedBands(layers: HubLayers, out: BandLevels, bassline: number = layers.bassline): void {
    out.bass = Math.max(clamp01(bassline), clamp01(layers.low));
    out.mids = Math.max(clamp01(layers.mid), clamp01(layers.snare), clamp01(layers.lead) * LEAD_ORBIT_SHARE);
    out.highs = Math.max(clamp01(layers.high), clamp01(layers.hats));
    out.combined = (out.bass + out.mids + out.highs) / 3;
}

// The detail levels, in DETAIL order (hats, high, mid, lead): the texture layers behind the bass, so the detail of the
// music still shows without taking over the main body. Bass ink's stars follow them.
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
