// The focused look of bass ink (contract C3 of docs/plans/audio-hub-layers): instead of every partial of the analyser
// spectrum, the cloud reacts to the hub's salience-gated musical layers. What the layers say is read by the shared
// rig (shared/reactions/rig/focusedLayers.ts); this is only how the cloud draws it. The step is pure and allocation-free;
// the scene owns the buffer and passes it in.

// The shell and the core move as one body: both grow and shrink with the same bass swell and breathing, and
// a kick's shockwave reaches both rims at the same moment (InkCloud.setResponse). The shell's outline used to follow
// the layers on its own (a hill per layer, lifts from the kick, the bassline and the swell); the core rose while the
// shell fell and the other way round, so the user asked for the two to act on the same data in the same way. All the
// outline keeps is a small ripple that tells the shell from the core: lobes that travel around the rim, as tall as the
// swell, so it ripples only while the core swells and is flat when the core is at rest. The music's detail shows in the
// stars instead (the rig's detail levels).

// Peak height of the ripple at a full swell, as a share of the field's full level (the spectrum amplitude, 0.65 world
// units): about 7% of the cloud's radius, enough to see and small beside the swell itself.
export const FOCUSED_RIPPLE_GAIN = 0.35;
// Lobes across the field's columns (the shader mirrors them left and right, so the rim shows twice as many) and how many
// times a second they travel the length of a lobe.
export const FOCUSED_RIPPLE_LOBES = 3;
export const FOCUSED_RIPPLE_SPEED = 0.5;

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
