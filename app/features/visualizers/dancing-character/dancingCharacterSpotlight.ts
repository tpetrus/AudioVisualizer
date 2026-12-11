import * as THREE from 'three';
import {
    CLUB_FLOOR_LIFT,
    SPOT_ANGLE,
    SPOT_BEAM_BOTTOM,
    SPOT_BEAM_TOP,
    SPOT_COLOR,
    SPOT_INTENSITY,
    SPOT_PENUMBRA,
    SPOT_POOL_GAIN,
    SPOT_POOL_RADIUS,
    SPOT_SEGMENTS,
    SPOT_SOURCE,
    SPOT_SOURCE_RADIUS,
} from './dancingCharacterConfig';

// The pool's soft edge: rings at these fractions of SPOT_POOL_RADIUS and the brightness (times SPOT_POOL_GAIN) each
// adds. Full in the middle and nearly full out to the beam's edge, where the shaft meets the floor, then a short feather
// past it so the circle has no hard line.
const POOL_RINGS = [
    { at: 0.7, level: 0.95 },
    { at: 1, level: 0.7 },
    { at: 1.15, level: 0 },
] as const;
// The pool floats this far above the LED tiles so it never z-fights with them.
const POOL_LIFT = CLUB_FLOOR_LIFT * 2;

// One geometry for the visible beam and the pool it lands in, so the whole effect is one draw. The beam is an oblique
// cone from a small ring around the source (relative to the dancer's feet) down to the pool's circle on the floor, so the
// beam meets the pool exactly. Vertex colors are the additive brightness: the beam grows a little brighter toward the
// floor, the pool is brightest under the dancer and feathers out. Built once.
export function createSpotlightGeometry(
    source: readonly [number, number, number],
    sourceRadius: number,
    poolRadius: number,
    segments: number,
    color: THREE.Color,
): THREE.BufferGeometry {
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const vertex = (x: number, y: number, z: number, level: number): number => {
        positions.push(x, y, z);
        colors.push(color.r * level, color.g * level, color.b * level);
        return positions.length / 3 - 1;
    };
    const ring = (cx: number, cy: number, cz: number, radius: number, level: number): number => {
        const first = positions.length / 3;
        for (let i = 0; i < segments; i++) {
            const angle = (i / segments) * Math.PI * 2;
            vertex(cx + Math.cos(angle) * radius, cy, cz + Math.sin(angle) * radius, level);
        }
        return first;
    };
    // Joins two rings of `segments` vertices with a band of quads. The material draws one side only, so the order
    // matters: from ring a out to a wider ring b on the floor, the faces point down.
    const band = (a: number, b: number): void => {
        for (let i = 0; i < segments; i++) {
            const j = (i + 1) % segments;
            indices.push(a + i, b + i, b + j, a + i, b + j, a + j);
        }
    };

    const top = ring(source[0], source[1], source[2], sourceRadius, SPOT_BEAM_TOP);
    const bottom = ring(0, POOL_LIFT, 0, poolRadius, SPOT_BEAM_BOTTOM);
    band(top, bottom);

    const center = vertex(0, POOL_LIFT, 0, SPOT_POOL_GAIN);
    let inner = -1;
    for (const { at, level } of POOL_RINGS) {
        const outer = ring(0, POOL_LIFT, 0, poolRadius * at, SPOT_POOL_GAIN * level);
        if (inner < 0) {
            for (let i = 0; i < segments; i++) indices.push(center, outer + ((i + 1) % segments), outer + i);
        } else {
            // Outer ring first, so the faces point up at the camera like the middle fan.
            band(outer, inner);
        }
        inner = outer;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    return geometry;
}

// The one hard spotlight on the dancer: a narrow, steady warm-white SpotLight from high above, along the key light's
// direction so the enhanced shadow falls inside the pool, plus a faint visible beam and a bright pool on the floor
// (additive, one draw). It does not flash, so it adds nothing to the photosensitivity budget. The club owns it.
export class DancerSpotlight {
    readonly light: THREE.SpotLight;
    private readonly scene: THREE.Scene;
    private readonly geometry: THREE.BufferGeometry;
    private readonly material = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        // One side only: both would double the shaft wherever its far side shows through.
        side: THREE.FrontSide,
        fog: false,
    });
    readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    private disposed = false;

    constructor(scene: THREE.Scene) {
        this.scene = scene;
        const color = new THREE.Color(SPOT_COLOR);
        this.light = new THREE.SpotLight(color, SPOT_INTENSITY, 0, SPOT_ANGLE, SPOT_PENUMBRA, 2);
        this.geometry = createSpotlightGeometry(
            SPOT_SOURCE,
            SPOT_SOURCE_RADIUS,
            SPOT_POOL_RADIUS,
            SPOT_SEGMENTS,
            color,
        );
        this.beam = new THREE.Mesh(this.geometry, this.material);
        // Spans from the floor to high above the camera; a bounding-sphere cull is not worth a mistake.
        this.beam.frustumCulled = false;
        // After the floor and the dancer, so the additive light lands on top of them.
        this.beam.renderOrder = 1;
        scene.add(this.light, this.light.target, this.beam);
        this.setFloorY(0);
    }

    // The dancer's feet: the beam, the light and its aim move with them.
    setFloorY(y: number): void {
        this.beam.position.y = y;
        this.light.position.set(SPOT_SOURCE[0], y + SPOT_SOURCE[1], SPOT_SOURCE[2]);
        this.light.target.position.set(0, y, 0);
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.scene.remove(this.light, this.light.target, this.beam);
        this.light.dispose();
        this.geometry.dispose();
        this.material.dispose();
    }
}
