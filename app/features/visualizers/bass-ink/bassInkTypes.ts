// Frozen contracts shared by the Bass Ink modules (plan C2-C4; the director's cue, C1, is in
// shared/reactions/reactionTypes.ts). The pure set logic (kicks, brightness, motion clock, palette, formations) and the
// scene (InkCloud, scene hook) are written against these shapes, so change them only together with every implementation.
//
// Every `nowSeconds` / `timeSeconds` in Bass Ink is the scene clock: seconds since the scene was built, summed from frame
// deltas. It is never AudioContext time, so the values stay small enough for float32 shader uniforms over a whole set.

// How many recent kicks the shader sums as shockwaves.
export const KICK_SLOTS = 8;

// The kick ring as the scene and the cloud read it. Slots are written round-robin; an empty slot has a start time of
// -1e6 (so its wave is long gone) and strength 0.
export interface KickRingView {
    // KICK_SLOTS start times (scene seconds) and 0..1 strengths.
    readonly times: Float32Array;
    readonly strengths: Float32Array;
    // Monotonic count of recorded kicks.
    readonly count: number;
}

// Two colors the cloud is tinted with, in linear RGB 0..1, written in place: the dense core and the outer edge.
export interface PalettePair {
    readonly core: Float32Array;
    readonly edge: Float32Array;
}
