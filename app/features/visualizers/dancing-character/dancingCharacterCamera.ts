import { DOLLY_CLAMP_FRACTION, DOLLY_MAX_FRACTION } from './dancingCharacterConfig';

// How far the bass pulls the camera in, in scene units. It is a fraction of the live fitted distance rather than a
// fixed length, so the push looks the same in portrait and landscape and can never carry the camera into the dancer.
// The bass value is the shared pulse straight from the frame: it already has its own attack and release, so no extra
// smoothing is added here. Anything that is not a positive finite number gives 0. Allocates nothing.
export function stepCameraDolly(bassValue: number, strength: number, distance: number): number {
    if (!(bassValue > 0 && strength > 0 && distance > 0)) return 0;
    if (!(Number.isFinite(bassValue) && Number.isFinite(strength) && Number.isFinite(distance))) return 0;
    return Math.min(bassValue * strength * DOLLY_MAX_FRACTION, DOLLY_CLAMP_FRACTION) * distance;
}

// How far the camera moves in for the bass and the show together, in scene units. The show's `push` (a fraction of the
// fitted distance) gets only what is left: both together stay under the bass's own clamp, and the show never brings the
// camera closer than the distance that frames the whole body (zoom 1), so a drop cannot cut the dancer's head off.
export function addShowPush(dolly: number, push: number, zoom: number, distance: number): number {
    if (!(push > 0 && distance > 0)) return dolly;
    const left = Math.min(DOLLY_CLAMP_FRACTION, 1 - zoom) - dolly / distance;
    return dolly + Math.max(0, Math.min(push, left)) * distance;
}
