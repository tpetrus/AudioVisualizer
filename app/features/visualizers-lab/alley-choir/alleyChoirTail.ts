import * as THREE from 'three';
import { clamp01, smooth01 } from '../core/cat/catMotion';
import { ALLEY_CHOIR_FEATHER } from './alleyChoirPaint';

export interface AlleyChoirTailSpec {
    // Where the tail leaves the body, and toward which side it curls (-1 left, 1 right).
    x: number;
    y: number;
    side: number;
    length: number;
    width: number;
}

// Vertices across one section: soft edge, lit edge, fur, fur, lit edge, soft edge.
const ACROSS = 6;
const RIM_WIDTH = 0.045;

// A tail that hangs in front of the fence: one strip rewritten in place every frame.
export class AlleyChoirTail {
    readonly geometry = new THREE.BufferGeometry();
    private readonly positions: Float32Array;
    private readonly attribute: THREE.BufferAttribute;

    constructor(
        private readonly spec: AlleyChoirTailSpec,
        private readonly segments: number,
        fur: number,
        rim: number,
    ) {
        const sections = segments + 1;
        this.positions = new Float32Array(sections * ACROSS * 3);
        const colors = new Float32Array(sections * ACROSS * 4);
        const furColor = new THREE.Color(fur);
        const rimColor = new THREE.Color(fur).lerp(new THREE.Color(rim), 0.55);
        const color = new THREE.Color();
        const index: number[] = [];
        for (let i = 0; i < sections; i++) {
            for (let j = 0; j < ACROSS; j++) {
                // The light fades in along the root, so the tail grows out of the body instead of being stuck on it.
                if (j === 2 || j === 3) color.copy(furColor);
                else color.copy(furColor).lerp(rimColor, smooth01((i / segments - 0.08) / 0.2));
                const alpha = j === 0 || j === ACROSS - 1 ? 0 : 1;
                colors.set([color.r, color.g, color.b, alpha], (i * ACROSS + j) * 4);
                if (i < segments && j < ACROSS - 1) {
                    const a = i * ACROSS + j;
                    index.push(a, a + ACROSS, a + 1, a + 1, a + ACROSS, a + ACROSS + 1);
                }
            }
        }
        this.attribute = new THREE.BufferAttribute(this.positions, 3);
        this.attribute.setUsage(THREE.DynamicDrawUsage);
        this.geometry.setAttribute('position', this.attribute);
        this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
        this.geometry.setIndex(index);
        this.update(0);
    }

    // `swing` is -1..1 at the default sway.
    update(swing: number): void {
        const { side, length, width } = this.spec;
        const step = length / this.segments;
        let px = this.spec.x;
        let py = this.spec.y;
        for (let i = 0; i <= this.segments; i++) {
            const t = i / this.segments;
            // Out to the side at the root, straight down the fence, then a curl at the tip.
            const angle =
                -Math.PI / 2 +
                side * 1.35 * (1 - smooth01(t / 0.34)) +
                side * 2.4 * smooth01((t - 0.55) / 0.45) +
                swing * 0.55 * smooth01(t * 1.4);
            const nx = -Math.sin(angle);
            const ny = Math.cos(angle);
            // The last half width of the length narrows like a half circle, which rounds the tip.
            const cap = width / 2 / length;
            const end = clamp01((t - (1 - cap)) / cap);
            const half = (width / 2) * (1 - 0.18 * t) * Math.max(0.2, Math.sqrt(1 - end * end));
            const rim = Math.min(RIM_WIDTH, half * 0.6);
            for (let j = 0; j < ACROSS; j++) {
                const sign = j < 3 ? -1 : 1;
                const fromEdge = j < 3 ? j : ACROSS - 1 - j;
                const reach = fromEdge === 0 ? half + ALLEY_CHOIR_FEATHER : fromEdge === 1 ? half : half - rim;
                const at = (i * ACROSS + j) * 3;
                this.positions[at] = px + nx * sign * reach;
                this.positions[at + 1] = py + ny * sign * reach;
            }
            px += Math.cos(angle) * step;
            py += Math.sin(angle) * step;
        }
        this.attribute.needsUpdate = true;
    }
}
