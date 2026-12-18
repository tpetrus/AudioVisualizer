import type * as THREE from 'three';
import { CLUB_CONE_SWEEP_ANGLE } from './dancingCharacterConfig';
import type { ShowFrame } from './dancingCharacterShowFrame';

// How the beams move together. Every beam hangs on a ring above the floor and is aimed by two angles: `lean` (added to
// its resting lean toward the middle; negative opens outward) and `side` (a swing sideways along the ring).
export interface BeamPose {
    lean: number;
    side: number;
}

export const SHOW_FORMATION = { sweep: 0, fan: 1, cross: 2, chase: 3, spin: 4 } as const;
export const SHOW_FORMATION_COUNT = 5;

const TWO_PI = Math.PI * 2;
// How much of its swing a fully converged beam keeps: a tight tremble on the dancer.
const CONVERGED_SWING = 0.35;

// The pose of beam `index` of `count` in one formation. `phase` is the integrated sweep phase in radians and `angle` the
// swing. Every formation is a smooth function of the phase, so a beam never jumps.
function writeFormation(
    formation: number,
    index: number,
    count: number,
    phase: number,
    angle: number,
    out: BeamPose,
): void {
    const place = index / count;
    switch (formation) {
        case SHOW_FORMATION.fan: {
            // All beams breathe open and closed together, spread evenly to the sides.
            const open = 0.5 + 0.5 * Math.sin(phase);
            out.lean = -angle * 0.9 * open;
            out.side = angle * (place * 2 - 1 + 1 / count) * (0.4 + 0.6 * open);
            return;
        }
        case SHOW_FORMATION.cross: {
            // Neighbors swing against each other, so their beams scissor.
            const way = index % 2 === 0 ? 1 : -1;
            out.lean = -angle * 0.35 * (1 + Math.cos(phase));
            out.side = angle * 1.3 * way * Math.sin(phase);
            return;
        }
        case SHOW_FORMATION.chase: {
            // One wave of lean runs around the ring.
            const wave = Math.sin(phase - place * TWO_PI);
            out.lean = angle * (wave - 0.35);
            out.side = angle * 0.4 * Math.cos(phase - place * TWO_PI);
            return;
        }
        case SHOW_FORMATION.spin:
            // Every beam draws the same circle at the same moment.
            out.lean = angle * (Math.cos(phase) - 0.3);
            out.side = angle * Math.sin(phase);
            return;
        default:
            // The slow drift the club has always had: every beam on its own.
            out.lean = angle * Math.sin(phase + index * 1.7);
            out.side = angle * Math.cos(phase * 0.8 + index * 2.3);
    }
}

const scratch: BeamPose = { lean: 0, side: 0 };

// The pose of one beam for a show frame: the two formations blended, then drawn together by `converge`. At the rest
// frame it is exactly the club's own drift. Allocates nothing.
export function writeBeamPose(
    show: Readonly<ShowFrame>,
    index: number,
    count: number,
    phase: number,
    out: BeamPose,
): BeamPose {
    writeFormation(show.formationTo, index, count, phase, show.sweepAngle, out);
    if (show.formationBlend < 1) {
        writeFormation(show.formationFrom, index, count, phase, show.sweepAngle, scratch);
        out.lean = scratch.lean + (out.lean - scratch.lean) * show.formationBlend;
        out.side = scratch.side + (out.side - scratch.side) * show.formationBlend;
    }
    if (show.converge > 0) {
        const swing = 1 - (1 - CONVERGED_SWING) * show.converge;
        out.lean *= swing;
        out.side *= swing;
    }
    return out;
}

// How strongly a beam shows near the camera, 0..1: full from `full` meters away and gone at `none`.
export function nearCameraFade(distance: number, none: number, full: number): number {
    const t = Math.min(1, Math.max(0, (distance - none) / (full - none)));
    return t * t * (3 - 2 * t);
}

// How far the sweep has opened beyond the resting swing, 0..1: the beams only need the near-camera fade once they do.
export function sweepOpening(sweepAngle: number): number {
    return Math.min(1, Math.max(0, sweepAngle / CLUB_CONE_SWEEP_ANGLE - 1));
}

// The distance from `point` to the visible part of a beam: the segment of `length` from `origin` along the unit vector
// `direction`.
export function distanceToBeam(
    point: Readonly<THREE.Vector3>,
    origin: Readonly<THREE.Vector3>,
    direction: Readonly<THREE.Vector3>,
    length: number,
): number {
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    const dz = point.z - origin.z;
    const along = Math.min(length, Math.max(0, dx * direction.x + dy * direction.y + dz * direction.z));
    return Math.hypot(dx - along * direction.x, dy - along * direction.y, dz - along * direction.z);
}
