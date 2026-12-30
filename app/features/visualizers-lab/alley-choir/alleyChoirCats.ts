// What makes each singer look like itself. Sizes are in world units, with the fence's top at y = 0.

export interface AlleyChoirCatSpec {
    name: string;
    x: number;
    fur: number;
    // The lighter fur of the bib, muzzle and interior lines.
    patch: number;
    eye: number;
    bodyWidth: number;
    bodyHeight: number;
    shoulder: number;
    headX: number;
    headY: number;
    headRx: number;
    headRy: number;
    cheek: number;
    earWidth: number;
    earHeight: number;
    // Ear placement as an angle from straight up, in radians.
    earAngle: number;
    mouthWidth: number;
    mouthHeight: number;
    // The way this cat cocks its head when it sings.
    cock: number;
    tailSide: number;
    tailLength: number;
    tailWidth: number;
    scruffy: boolean;
}

// In signal order (see alleyChoirSignals): sub, bass, snare, lead, hats.
export const ALLEY_CHOIR_CATS: readonly AlleyChoirCatSpec[] = [
    {
        name: 'tom',
        x: 0,
        fur: 0x150f2e,
        patch: 0x33285a,
        eye: 0xffd35c,
        bodyWidth: 3.05,
        bodyHeight: 2.15,
        shoulder: 0.78,
        headX: 0,
        headY: 2.72,
        headRx: 1.04,
        headRy: 0.86,
        cheek: 1.17,
        earWidth: 0.6,
        earHeight: 0.54,
        earAngle: 0.68,
        mouthWidth: 0.92,
        mouthHeight: 0.62,
        cock: -0.04,
        tailSide: 1,
        tailLength: 2.3,
        tailWidth: 0.42,
        scruffy: false,
    },
    {
        name: 'beanpole',
        x: -2.45,
        fur: 0x100c28,
        patch: 0x2e2455,
        eye: 0xa8f08a,
        bodyWidth: 1.5,
        bodyHeight: 2.6,
        shoulder: 0.38,
        headX: 0.05,
        headY: 3.5,
        headRx: 0.66,
        headRy: 0.62,
        cheek: 1.08,
        earWidth: 0.54,
        earHeight: 0.82,
        earAngle: 0.56,
        mouthWidth: 0.6,
        mouthHeight: 0.52,
        cock: 0.12,
        tailSide: -1,
        tailLength: 2.5,
        tailWidth: 0.24,
        scruffy: false,
    },
    {
        name: 'scruff',
        x: 2.55,
        fur: 0x1b1231,
        patch: 0x3b2a58,
        eye: 0xffb04a,
        bodyWidth: 2.05,
        bodyHeight: 1.75,
        shoulder: 0.54,
        headX: -0.04,
        headY: 2.28,
        headRx: 0.8,
        headRy: 0.67,
        cheek: 1.24,
        earWidth: 0.55,
        earHeight: 0.62,
        earAngle: 0.7,
        mouthWidth: 0.7,
        mouthHeight: 0.5,
        cock: -0.14,
        tailSide: 1,
        tailLength: 1.9,
        tailWidth: 0.34,
        scruffy: true,
    },
    {
        name: 'diva',
        x: -4.6,
        fur: 0x120c2a,
        patch: 0x30255a,
        eye: 0x8fe3ff,
        bodyWidth: 1.75,
        bodyHeight: 1.8,
        shoulder: 0.43,
        headX: 0.08,
        headY: 2.34,
        headRx: 0.69,
        headRy: 0.61,
        cheek: 1.14,
        earWidth: 0.5,
        earHeight: 0.62,
        earAngle: 0.62,
        mouthWidth: 0.6,
        mouthHeight: 0.48,
        cock: 0.15,
        tailSide: -1,
        tailLength: 2.15,
        tailWidth: 0.27,
        scruffy: false,
    },
    {
        name: 'kitten',
        x: 4.55,
        fur: 0x191236,
        patch: 0x382c62,
        eye: 0xfff07a,
        bodyWidth: 1.06,
        bodyHeight: 0.9,
        shoulder: 0.29,
        headX: -0.03,
        headY: 1.34,
        headRx: 0.6,
        headRy: 0.52,
        cheek: 1.12,
        earWidth: 0.47,
        earHeight: 0.55,
        earAngle: 0.78,
        mouthWidth: 0.55,
        mouthHeight: 0.43,
        cock: -0.1,
        tailSide: 1,
        tailLength: 1.15,
        tailWidth: 0.19,
        scruffy: false,
    },
];
