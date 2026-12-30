import { BACKING_OFFSET, CAMERA_DISTANCE, CAMERA_FOV } from './pinWallConfig';
import type { WallExtent } from './pinWallTypes';

// The camera's own motion (contract C3 of docs/plans/pin-wall-energy/contracts.md): a slow drift around the center of
// the plates' rim plus a push in on big moments. The rim is the pivot, so it stays nearly still while the recessed
// apex slides behind it, which is the parallax that makes the funnel read as deep. Pure and allocation-free.

export interface PinWallPose {
    x: number;
    y: number;
    z: number;
    targetX: number;
    targetY: number;
    targetZ: number;
}

export const pinWallCameraConfig = {
    // How far the view may lean, as the product of the lean (radians) and the tangent of the view's half-angle on that
    // axis, which is about the zoom that hiding the far edge costs. Together they keep it under 8 percent.
    yawBudget: 0.052,
    pitchBudget: 0.021,
    // A narrow view costs little per degree, so the lean is also capped outright (about 6 degrees).
    maxLean: 0.105,
    // Sway cycles per unit of pace, in a ratio that takes long to repeat.
    yawPerPace: 0.37,
    pitchPerPace: 0.23,
    // The share of the distance a full moment's push covers.
    push: 0.14,
} as const;

const TWO_PI = Math.PI * 2;
const TAN_HALF_FOV = Math.tan((CAMERA_FOV * Math.PI) / 360);
const RIM_Z = -BACKING_OFFSET;
// From the resting camera to the plane of the plates' rim.
const REST_DISTANCE = CAMERA_DISTANCE + BACKING_OFFSET;

export function createPinWallPose(): PinWallPose {
    return { x: 0, y: 0, z: CAMERA_DISTANCE, targetX: 0, targetY: 0, targetZ: RIM_Z };
}

// The largest distance, at most REST_DISTANCE, from which a camera leaning by `yaw` and `pitch` around the rim's center
// sees nothing past the rim. A ray's hit on the rim plane grows in proportion to the distance, so one division per
// ray solves it exactly; the view's outline is a convex quadrilateral, so its four corners bound every other ray.
export function fitDistance(yaw: number, pitch: number, aspect: number, extent: Readonly<WallExtent>): number {
    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const tanX = TAN_HALF_FOV * aspect;
    let distance = REST_DISTANCE;
    for (let corner = 0; corner < 4; corner++) {
        const sx = (corner & 1 ? 1 : -1) * tanX;
        const sy = (corner & 2 ? 1 : -1) * TAN_HALF_FOV;
        // Per unit of distance: the camera is at the back axis b = (sinYaw cosPitch, sinPitch, cosYaw cosPitch), and the
        // ray runs along -b + sx * right + sy * up, with right = (cosYaw, 0, -sinYaw) and up = b x right.
        const rx = -sinYaw * cosPitch + sx * cosYaw - sy * sinYaw * sinPitch;
        const ry = -sinPitch + sy * cosPitch;
        const rz = -cosYaw * cosPitch - sx * sinYaw - sy * cosYaw * sinPitch;
        const t = (cosYaw * cosPitch) / -rz;
        const hitX = Math.abs(sinYaw * cosPitch + rx * t);
        const hitY = Math.abs(sinPitch + ry * t);
        distance = Math.min(distance, extent.halfWidth / hitX, extent.halfHeight / hitY);
    }
    return distance;
}

// Writes the camera for this frame. `pace` is the drive's pace in cycles, `push` its 0..1 moment push and `motion` the
// Camera motion control; 0 (also what reduced motion passes) is exactly the resting camera straight ahead.
export function cameraPose(
    pace: number,
    push: number,
    motion: number,
    aspect: number,
    extent: Readonly<WallExtent>,
    out: PinWallPose,
): PinWallPose {
    out.x = 0;
    out.y = 0;
    out.z = CAMERA_DISTANCE;
    out.targetX = 0;
    out.targetY = 0;
    out.targetZ = RIM_Z;
    const amount = motion > 0 ? Math.min(1, motion) : 0;
    if (amount === 0) return out;
    const c = pinWallCameraConfig;
    const yawMax = Math.min(c.maxLean, c.yawBudget / (TAN_HALF_FOV * aspect));
    const pitchMax = Math.min(c.maxLean, c.pitchBudget / TAN_HALF_FOV);
    const yaw = amount * yawMax * Math.sin(TWO_PI * c.yawPerPace * pace);
    const pitch = amount * pitchMax * Math.sin(TWO_PI * c.pitchPerPace * pace);
    const distance = fitDistance(yaw, pitch, aspect, extent) * (1 - c.push * amount * push);
    out.x = distance * Math.sin(yaw) * Math.cos(pitch);
    out.y = distance * Math.sin(pitch);
    out.z = RIM_Z + distance * Math.cos(yaw) * Math.cos(pitch);
    return out;
}
