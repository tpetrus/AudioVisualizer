import type { BassFrame } from '~/features/audio/hub/bassTypes';
import type { HubLayers } from '~/features/audio/hub/layers/types';

// The focused trio: each sheet keeps the shape of its slice of the spectrum, but how tall it stands follows the hub's
// salience-gated layer for that band, so a sustained pad or a reverb tail that is not an event lets the bars fall.
// Everything here is pure and allocation-free.

// The default of the Focused control (on); flipping it to false is the rollback to the full-spectrum trio.
export const TRIO_FOCUSED_DEFAULT = true;

// The lead is a guess at a voice, so it only adds a little to the mids sheet.
const LEAD_SHARE = 0.5;

// The tips' tint at no brightness (the mesh's own default) and how much a bright sound adds, and how fast the tint
// follows it (per second): the color drifts with the sound's brightness over about a second, never per beat.
export const TRIO_TIP_TINT_BASE = 0.5;
const TIP_TINT_RANGE = 0.35;
const TIP_TINT_EASE_PER_SECOND = 1.5;

function clamp01(value: number): number {
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

// Writes each sheet's gate (0..1) in BANDS order (highs, mids, bass). The bass sheet follows the bassline, the kick or
// the low band, whichever stands out most (the bassline and the kick come from the bass frame, so they describe the
// render time; the low band still comes from the layers), so the bass of a DJ set always moves it; the mids follow the mid band, the
// snare and a little of the lead; the highs the high band and the hats. Every layer at 0 gives all 0.
export function stepTrioGates(
    layers: Pick<HubLayers, 'low' | 'mid' | 'snare' | 'lead' | 'high' | 'hats'>,
    bass: Readonly<Pick<BassFrame, 'bassEnv' | 'kickStrength'>>,
    out: Float32Array,
): void {
    out[0] = Math.max(clamp01(layers.high), clamp01(layers.hats));
    out[1] = Math.max(clamp01(layers.mid), clamp01(layers.snare), clamp01(layers.lead) * LEAD_SHARE);
    out[2] = Math.max(clamp01(bass.bassEnv), clamp01(bass.kickStrength), clamp01(layers.low));
}

// Eases the bars' tip tint toward the sound's brightness and returns it. The brightness is a descriptor, so it only
// tints the tips: it never changes a height. Only the standard look shows it: the enhanced look draws its own bars,
// whose tint is its own.
export function stepTrioTipTint(current: number, brightness: number, seconds: number): number {
    const target = TRIO_TIP_TINT_BASE + TIP_TINT_RANGE * clamp01(brightness);
    const step = Math.min(
        1,
        TIP_TINT_EASE_PER_SECOND * Math.min(Number.isFinite(seconds) ? Math.max(seconds, 0) : 0, 0.1),
    );
    return current + (target - current) * step;
}
