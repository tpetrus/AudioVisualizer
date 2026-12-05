import { DOMINANT_LAYERS, type HubLayers } from '~/features/audio/hub/layers/types';
import type { BandLevels } from '~/features/visualizers/shared/bandLevels';

// The focused look of bass ink (contract C3 of docs/plans/audio-hub-layers): instead of every partial of the analyser
// spectrum, the cloud reacts to the hub's salience-gated musical layers. All steps are pure and allocation-free; the
// scene owns the buffers and passes them in.

// The shell and the core move as one body: both grow and shrink with the same bass swell and breathing, and
// a kick's shockwave reaches both rims at the same moment (InkCloud.setResponse). The shell's outline used to follow
// the layers on its own (a hill per layer, lifts from the kick, the bassline and the swell); the core rose while the
// shell fell and the other way round, so the user asked for the two to act on the same data in the same way. All the
// outline keeps is a small ripple that tells the shell from the core: lobes that travel around the rim, as tall as the
// swell, so it ripples only while the core swells and is flat when the core is at rest. The music's detail shows in the
// stars instead (stepFocusedStars).

// Peak height of the ripple at a full swell, as a share of the field's full level (the spectrum amplitude, 0.65 world
// units): about 7% of the cloud's radius, enough to see and small beside the swell itself.
export const FOCUSED_RIPPLE_GAIN = 0.35;
// Lobes across the field's columns (the shader mirrors them left and right, so the rim shows twice as many) and how many
// times a second they travel the length of a lobe.
export const FOCUSED_RIPPLE_LOBES = 3;
export const FOCUSED_RIPPLE_SPEED = 0.5;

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

// Writes the shell's outline (0..1 per column of the field) for this frame: the ripple at `seconds` (the scene's clock),
// as tall as the swell (0..1). A swell of 0, or one that is not finite, gives a flat outline.
export function stepFocusedRipple(swell: number, seconds: number, out: Float32Array): void {
    const height = clamp01(swell) * FOCUSED_RIPPLE_GAIN;
    // Only the fractional part matters, so the sine keeps its precision however long the page runs.
    const shift = Number.isFinite(seconds) ? (seconds * FOCUSED_RIPPLE_SPEED) % 1 : 0;
    for (let column = 0; column < out.length; column++) {
        const phase = (FOCUSED_RIPPLE_LOBES * column) / out.length - shift;
        out[column] = height * (0.5 + 0.5 * Math.sin(2 * Math.PI * phase));
    }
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
