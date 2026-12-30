import { BufferAttribute, BufferGeometry } from 'three';

// The thread as a flat strip: two vertices per step, holding (position along the thread, side -1 or 1, 0). The vertex
// shader puts them in the world, so the buffers never change.
export function createYarnRibbon(segments: number): BufferGeometry {
    const positions = new Float32Array((segments + 1) * 6);
    for (let i = 0; i <= segments; i++) {
        // Samples crowd toward the middle, where the loops and the ball are on screen and a coarse strip would show
        // its corners.
        const even = i / segments;
        const u = i === segments ? 1 : even + (0.5 * Math.sin(2 * Math.PI * even)) / (2 * Math.PI);
        positions.set([u, -1, 0, u, 1, 0], i * 6);
    }
    const index = new Uint16Array(segments * 6);
    for (let i = 0; i < segments; i++) {
        const a = i * 2;
        index.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], i * 6);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setIndex(new BufferAttribute(index, 1));
    return geometry;
}
