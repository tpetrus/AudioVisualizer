// Frozen contracts shared by the Bass Ink modules (plan C2-C4; the director's cue, C1, is in
// shared/reactions/reactionTypes.ts). The pure set logic (kicks, brightness, motion clock, palette, formations) and the
// scene (InkCloud, scene hook) are written against these shapes, so change them only together with every implementation.
//
// Every `nowSeconds` / `timeSeconds` in Bass Ink is the scene clock: seconds since the scene was built, summed from frame
// deltas. It is never AudioContext time, so the values stay small enough for float32 shader uniforms over a whole set.

// The kick ring is the shared rig's; the cloud and its specs read it under these names.
export { KICK_SLOTS, type KickRingView } from '~/features/visualizers/shared/reactions/rig/kickRing';

// Two colors the cloud is tinted with, in linear RGB 0..1, written in place: the dense core and the outer edge.
export interface PalettePair {
    readonly core: Float32Array;
    readonly edge: Float32Array;
}
