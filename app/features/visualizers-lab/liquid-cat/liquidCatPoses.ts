// The four shapes the cat pours itself into, as one flat list of numbers each, so moving from one to another is a plain
// blend of every number. World units: the ground is y = 0, a sitting cat is about 1.8 tall, and the cat faces right.

// Tapered capsules (a start point, an end point and a radius at each), in this order. The first ones are the torso; the
// limbs are shaded in front of it.
export const TORSO_CAPSULES = 3;
export const CAPSULES = 7;
const CAPSULE_NUMBERS = CAPSULES * 4;
const RADIUS_NUMBERS = CAPSULES * 2;

// Offsets into a pose's numbers.
const RADII_AT = CAPSULE_NUMBERS;
const HEAD_AT = RADII_AT + RADIUS_NUMBERS;
const TAIL_AT = HEAD_AT + 4;
const MOOD_AT = TAIL_AT + 8;
export const POSE_NUMBERS = MOOD_AT + 2;

// One pose, readable: every list below is flattened into the numbers above.
interface PoseTable {
    // [ax, ay, bx, by, radius at a, radius at b]: back, haunch, neck, near front leg, far front leg, hind foot, hind leg.
    capsules: readonly (readonly [number, number, number, number, number, number])[];
    // x, y, radius, and the tilt in radians (positive leans left).
    head: readonly [number, number, number, number];
    // Control points of the tail's cubic curve, root first.
    tail: readonly [number, number, number, number, number, number, number, number];
    // How far the eyes are open at rest, 0..1.
    eyes: number;
    // 1 when the tail wraps in front of the body, 0 when it stands behind it.
    tailInFront: number;
}

const LOAF: PoseTable = {
    capsules: [
        [-0.55, 0.45, 0.3, 0.44, 0.45, 0.42],
        [-0.62, 0.36, -0.5, 0.36, 0.37, 0.36],
        [0.32, 0.5, 0.48, 0.86, 0.38, 0.27],
        [0.3, 0.13, 0.58, 0.11, 0.13, 0.11],
        [0.5, 0.12, 0.72, 0.1, 0.11, 0.1],
        [-0.5, 0.1, -0.22, 0.09, 0.11, 0.09],
        [-0.55, 0.3, -0.45, 0.3, 0.3, 0.28],
    ],
    head: [0.56, 1.08, 0.36, -0.04],
    tail: [-0.94, 0.3, -1.3, 0.02, -0.75, 0.05, -0.12, 0.09],
    eyes: 0.42,
    tailInFront: 1,
};

const SIT: PoseTable = {
    capsules: [
        [-0.16, 0.42, 0.08, 0.92, 0.43, 0.3],
        [-0.3, 0.34, -0.22, 0.34, 0.34, 0.33],
        [0.08, 0.95, 0.14, 1.24, 0.28, 0.24],
        [0.12, 0.8, 0.14, 0.1, 0.14, 0.105],
        [0.28, 0.82, 0.38, 0.1, 0.13, 0.1],
        [-0.26, 0.1, 0.0, 0.09, 0.12, 0.1],
        [-0.3, 0.36, -0.18, 0.28, 0.28, 0.24],
    ],
    head: [0.18, 1.5, 0.37, 0.06],
    tail: [-0.5, 0.18, -1.25, -0.02, -1.42, 0.72, -0.96, 0.86],
    eyes: 1,
    tailInFront: 0,
};

const STRETCH: PoseTable = {
    capsules: [
        [-0.72, 0.9, 0.3, 0.4, 0.31, 0.27],
        [-0.78, 0.82, -0.68, 0.78, 0.34, 0.32],
        [0.24, 0.44, 0.5, 0.6, 0.27, 0.22],
        [0.3, 0.32, 1.16, 0.09, 0.16, 0.095],
        [0.2, 0.3, 0.98, 0.09, 0.16, 0.09],
        [-0.88, 0.1, -0.7, 0.09, 0.1, 0.09],
        [-0.82, 0.72, -0.86, 0.12, 0.25, 0.11],
    ],
    head: [0.62, 0.78, 0.34, -0.14],
    tail: [-0.98, 1.06, -1.42, 1.3, -1.42, 1.86, -0.98, 1.8],
    eyes: 0,
    tailInFront: 0,
};

const CURL: PoseTable = {
    capsules: [
        [-0.42, 0.44, 0.24, 0.42, 0.44, 0.42],
        [-0.46, 0.4, -0.36, 0.42, 0.4, 0.42],
        [-0.08, 0.56, 0.2, 0.5, 0.42, 0.38],
        [0.36, 0.13, 0.62, 0.1, 0.13, 0.1],
        [0.3, 0.14, 0.5, 0.11, 0.13, 0.1],
        [-0.3, 0.12, -0.05, 0.1, 0.12, 0.1],
        [-0.45, 0.32, -0.36, 0.3, 0.3, 0.28],
    ],
    head: [0.52, 0.4, 0.35, -0.3],
    tail: [-0.84, 0.3, -1.05, 0.0, -0.4, 0.02, 0.2, 0.12],
    eyes: 0,
    tailInFront: 1,
};

function flatten({ capsules, head, tail, eyes, tailInFront }: PoseTable): Float32Array {
    const pose = new Float32Array(POSE_NUMBERS);
    capsules.forEach(([ax, ay, bx, by, ra, rb], index) => {
        pose.set([ax, ay, bx, by], index * 4);
        pose.set([ra, rb], RADII_AT + index * 2);
    });
    pose.set(head, HEAD_AT);
    pose.set(tail, TAIL_AT);
    pose.set([eyes, tailInFront], MOOD_AT);
    return pose;
}

// In the set director's formation order (FORMATION_COUNT of them).
export const LIQUID_CAT_POSES: readonly Float32Array[] = [LOAF, SIT, STRETCH, CURL].map(flatten);

// The pose being drawn: one buffer, with a view on each part, so blending writes the shader's uniforms directly.
export class PoseBlend {
    readonly current = new Float32Array(POSE_NUMBERS);
    readonly capsules = this.current.subarray(0, RADII_AT);
    readonly radii = this.current.subarray(RADII_AT, HEAD_AT);
    readonly head = this.current.subarray(HEAD_AT, TAIL_AT);
    readonly tail = this.current.subarray(TAIL_AT, MOOD_AT);
    private readonly from = new Float32Array(POSE_NUMBERS);
    private target: Float32Array;

    constructor(index: number) {
        this.target = LIQUID_CAT_POSES[index];
        this.from.set(this.target);
        this.current.set(this.target);
    }

    get eyes(): number {
        return this.current[MOOD_AT];
    }

    get tailInFront(): number {
        return this.current[MOOD_AT + 1];
    }

    // Heads for another pose from whatever shows now, so a change in the middle of a change does not jump.
    headFor(index: number): void {
        this.from.set(this.current);
        this.target = LIQUID_CAT_POSES[index];
    }

    // Shows the point `amount` (0..1) of the way to the pose it heads for.
    show(amount: number): void {
        const { current, from, target } = this;
        for (let i = 0; i < POSE_NUMBERS; i++) {
            current[i] = from[i] + (target[i] - from[i]) * amount;
        }
    }
}
