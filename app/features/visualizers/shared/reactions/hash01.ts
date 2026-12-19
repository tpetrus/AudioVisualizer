// Deterministic hash of (point, seed, salt) to [0, 1). A per-point hash instead of a sequential random generator means
// any slice of the cloud can be filled on its own, so filling in chunks over several frames gives the same points as
// filling all at once.
export function hash01(i: number, seed: number, salt: number): number {
    let h = Math.imul(i | 0, 0x9e3779b1) ^ Math.imul(seed | 0, 0x85ebca6b) ^ Math.imul(salt | 0, 0xc2b2ae35);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}
