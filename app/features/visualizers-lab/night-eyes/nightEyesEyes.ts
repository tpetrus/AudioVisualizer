// The shape of one eye, in head units (a head is about 2 units wide). The fragment shader is built from these same
// numbers, so the lit area computed here is the one that is drawn.
export const NIGHT_EYE = {
    // Center of each eye from the head's center.
    offsetX: 0.37,
    offsetY: 0.03,
    // The almond's half-width and half-height when open: |y| <= height * (1 - (x / width)^2).
    halfWidth: 0.265,
    halfHeight: 0.17,
    // How much wider the lids open at a fully round pupil.
    widen: 0.24,
    // The pupil's half-width and half-height as a vertical slit and when round.
    slitWidth: 0.026,
    slitHeight: 0.15,
    roundWidth: 0.135,
    roundHeight: 0.155,
} as const;

const STEPS = 40;

// The lit iris area of one eye: the almond minus the pupil, integrated in slices across the eye.
export function nightEyesLitArea(openness: number, pupil: number): number {
    const height = NIGHT_EYE.halfHeight * Math.max(0, openness) * (1 + NIGHT_EYE.widen * pupil);
    const pupilWidth = NIGHT_EYE.slitWidth + (NIGHT_EYE.roundWidth - NIGHT_EYE.slitWidth) * pupil;
    const pupilHeight = NIGHT_EYE.slitHeight + (NIGHT_EYE.roundHeight - NIGHT_EYE.slitHeight) * pupil;
    const step = (2 * NIGHT_EYE.halfWidth) / STEPS;
    let area = 0;
    for (let i = 0; i < STEPS; i++) {
        const x = -NIGHT_EYE.halfWidth + (i + 0.5) * step;
        const lid = height * (1 - (x / NIGHT_EYE.halfWidth) ** 2);
        const inPupil = 1 - (x / pupilWidth) ** 2;
        const dark = inPupil > 0 ? Math.min(lid, pupilHeight * Math.sqrt(inPupil)) : 0;
        area += 2 * (lid - dark) * step;
    }
    return area;
}

const SLIT_AREA = nightEyesLitArea(1, 0);

// How much brighter the iris is drawn so that a wider pupil leaves the eye as much light as a slit does.
export function nightEyesIrisGain(pupil: number): number {
    return SLIT_AREA / nightEyesLitArea(1, pupil);
}

// The light of the whole crowd, from the very arrays that are uploaded: per slot, `place` holds (x, y, z, size) and
// `eye` holds (openness, pupil, gain, ear). Screen size is what counts, so each cat weighs (size / depth)^2.
export function nightEyesCrowdLight(place: Float32Array, eye: Float32Array, count: number, cameraZ: number): number {
    let light = 0;
    for (let slot = 0; slot < count; slot++) {
        const at = slot * 4;
        const size = (place[at + 3] * cameraZ) / (cameraZ - place[at + 2]);
        light += 2 * size * size * eye[at + 2] * nightEyesLitArea(eye[at], eye[at + 1]);
    }
    return light;
}
