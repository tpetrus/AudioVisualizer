import * as THREE from 'three';
import { auroraTunnelConfig as config } from './auroraTunnelConfig';

// Cone axis convention (shared with AuroraTunnel's geometry): the mesh runs along local -Z. Local z = 0 is the wide
// camera end and local z = -1 the narrow ink end, so the object's -Z points from the camera toward the ink, like a
// camera looking down its own -Z. The pose puts the origin a little in front of the camera, turns -Z onto the camera-to-ink
// line and stretches only the z scale to the length, so the radii stay as configured while the length follows the zoom.
const FORWARD = new THREE.Vector3(0, 0, -1);
const axis = new THREE.Vector3();
const farEnd = new THREE.Vector3();
const reach = new THREE.Vector3();

// Below this distance the camera is at the ink and has no direction to look along (also catches NaN through the negated
// comparison), so the last pose stays.
const MIN_AXIS_LENGTH = 1e-6;

// Places and orients `out` so the cone's axis lies on the line from the camera to the ink, its wide end at the camera.
// The scene calls it every frame after placeCamera and the orbit view have moved the camera, so orbiting, tilting and
// zooming all hold the effect. The length scales with the camera distance (endShare of it, less the start offset): a
// fixed length would leave the cone ending far short of the ink when zoomed out and poking past it when zoomed in. Pure
// and allocation-free: it uses module-level scratch only.
export function poseTunnel(
    cameraPosition: Readonly<THREE.Vector3>,
    inkCenter: Readonly<THREE.Vector3>,
    out: THREE.Object3D,
): void {
    axis.subVectors(inkCenter, cameraPosition);
    const distance = axis.length();
    if (!(distance > MIN_AXIS_LENGTH)) return;
    axis.divideScalar(distance);
    out.position.copy(cameraPosition).addScaledVector(axis, config.startDistance);
    out.quaternion.setFromUnitVectors(FORWARD, axis);
    out.scale.set(1, 1, Math.max(config.minLength, distance * config.endShare - config.startDistance));
}

// Contract C9: banks a posed tunnel by a turn (radians) about its far, ink end, so the point the streaks rush out of
// stays behind the ink while the near end swings across the camera and the turn sweeps in from the screen edges. Pitch
// and yaw turn the cone about that far end; the roll turns it about its own axis, which does not move the far end. The
// swing at the camera end is the cone's length times the bend (about 0.6 of a unit at 0.1 rad), well inside its 1.8
// radius there, so the camera stays inside. Call it right after poseTunnel. Pure and allocation-free.
export function turnTunnel(out: THREE.Object3D, pitch: number, yaw: number, roll: number): void {
    reach.set(0, 0, -out.scale.z).applyQuaternion(out.quaternion);
    farEnd.copy(out.position).add(reach);
    out.rotateX(pitch).rotateY(yaw).rotateZ(roll);
    reach.set(0, 0, -out.scale.z).applyQuaternion(out.quaternion);
    out.position.copy(farEnd).sub(reach);
}
