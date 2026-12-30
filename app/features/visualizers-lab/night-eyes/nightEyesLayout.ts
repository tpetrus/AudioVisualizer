import { hash01 } from '~/features/visualizers/shared/reactions/hash01';

// Where the cats sit, on the plane the camera looks at. Positions and sizes are as they appear from the camera; the
// prototype pushes each cat back along its view ray to its depth.
export interface NightEyesCat {
    x: number;
    y: number;
    // Half the head's width, in world units on the view plane.
    size: number;
    // World z: the larger the cat, the nearer.
    depth: number;
    // 0..1, picks the eye color and the coat shade.
    tint: number;
    // 0..3: green, amber, blue, or one blue and one amber eye.
    eyes: number;
    seed: number;
}

// The composition's area in square world units, 16 x 9 on a 16:9 canvas.
const AREA = 144;
const MIN_ASPECT = 0.45;
const MAX_ASPECT = 2.4;
const CANDIDATES = 160;
// The cat that always blinks and turns late: the first and largest, so every count shows it.
export const NIGHT_EYES_LATE_CAT = 0;

// Hand placed near cats, as fractions of the half-width and half-height, so the composition has a clear foreground.
const HEROES = [
    [-0.34, -0.42, 1.55],
    [0.46, -0.3, 1.3],
    [-0.74, 0.22, 1.0],
    [0.76, 0.34, 0.9],
    [0.06, 0.22, 0.86],
] as const;

export function nightEyesFrame(aspect: number): { width: number; height: number } {
    const ratio = Number.isFinite(aspect) && aspect > 0 ? Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, aspect)) : 1;
    const width = Math.sqrt(AREA * ratio);
    return { width, height: width / ratio };
}

// Whether the nearer cat's head hides any of the farther cat's eyes.
export function nightEyesCovers(near: NightEyesCat, far: NightEyesCat): boolean {
    const dx = Math.max(0, Math.abs(far.x - near.x) - 0.74 * far.size);
    const dy = Math.max(0, Math.abs(far.y + 0.03 * far.size - near.y) - 0.24 * far.size);
    return (dx / (1.02 * near.size)) ** 2 + (dy / (1.04 * near.size)) ** 2 < 1;
}

// Sizes follow the pick order, so that any first n cats are a few medium ones among many small ones.
function sizeFor(index: number): number {
    const spread = hash01(index, 11, 1);
    if (index % 4 === 1) return 0.66 + 0.16 * spread;
    return 0.36 + 0.18 * spread;
}

function depthFor(size: number, index: number): number {
    // Sizes 0.25..1.55 spread from far to near; the tiny term keeps equal sizes in a stable order.
    return -11 + 10.5 * Math.min(1, Math.max(0, (size - 0.3) / 1.25)) + index * 1e-4;
}

function makeCat(index: number, x: number, y: number, size: number): NightEyesCat {
    const pick = hash01(index, 11, 2);
    // Greens and ambers lead, a few blue, and exactly one odd-eyed cat.
    const eyes = index === 1 ? 3 : index === NIGHT_EYES_LATE_CAT || pick < 0.42 ? 1 : pick < 0.85 ? 0 : 2;
    return { x, y, size, depth: depthFor(size, index), tint: hash01(index, 11, 3), eyes, seed: index + 1 };
}

function fits(cat: NightEyesCat, placed: readonly NightEyesCat[]): number {
    // The smallest head distance, relative to the two sizes; -1 when one of the two hides the other's eyes.
    let room = Infinity;
    for (const other of placed) {
        const near = cat.depth > other.depth ? cat : other;
        const far = near === cat ? other : cat;
        if (nightEyesCovers(near, far)) return -1;
        room = Math.min(room, Math.hypot(cat.x - other.x, cat.y - other.y) / (cat.size + other.size));
    }
    return room;
}

// The same aspect ratio always gives the same crowd. Cats are listed in pick order: showing n of them means the first n,
// each placed where it had the most room among those before it, so every prefix is spread over the frame.
export function layoutNightEyes(aspect: number, count: number): NightEyesCat[] {
    const { width, height } = nightEyesFrame(aspect);
    const cats: NightEyesCat[] = [];
    // On a narrow canvas the hand placed cats shrink so that two still fit side by side.
    const heroScale = Math.min(1, Math.max(0.68, width / 13));
    for (let index = 0; index < count; index++) {
        if (index < HEROES.length) {
            const [fx, fy, size] = HEROES[index];
            const hero = makeCat(index, (fx * width) / 2, (fy * height) / 2, size * heroScale);
            if (fits(hero, cats) >= 0) {
                cats.push(hero);
                continue;
            }
        }
        let size = sizeFor(index);
        let best: NightEyesCat | undefined;
        for (let round = 0; !best; round++) {
            let bestRoom = -1;
            for (let c = 0; c < CANDIDATES; c++) {
                const salt = round * CANDIDATES + c;
                // Heads stay inside the frame, eyes above the grass along the bottom.
                const x = (hash01(index, 17, salt * 2) - 0.5) * (width - 2.1 * size);
                const low = -height / 2 + 0.55 + 0.75 * size;
                const high = height / 2 - 1.15 * size;
                const y = low + hash01(index, 17, salt * 2 + 1) * (high - low);
                const candidate = makeCat(index, x, y, size);
                const room = fits(candidate, cats);
                if (room > bestRoom) {
                    best = candidate;
                    bestRoom = room;
                }
            }
            // No free spot at this size: try a smaller cat.
            size *= 0.86;
        }
        cats.push(best);
    }
    return cats;
}
